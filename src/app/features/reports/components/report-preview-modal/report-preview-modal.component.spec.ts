import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ReportPreviewModalComponent } from './report-preview-modal.component';
import { ReportsService, StaffReportQueueItem } from '../../services/reports.service';
import { StaffStateService } from '../../../../core/state/staff-state.service';
import { ApiClientError } from '../../../../core/api/api-client.service';
import { PdfDisplayError, PdfRendererService } from '../../../../shared/pdf/pdf-renderer.service';

describe('ReportPreviewModalComponent', () => {
  let fixture: ComponentFixture<ReportPreviewModalComponent>;
  let component: ReportPreviewModalComponent;
  let mockReportsService: any;
  let mockStaffStateService: any;
  /** Draws one page at once, unless a test says otherwise. */
  const drawPdf = vi.fn<PdfRendererService['draw']>();
  /** Preview answered, pages drawn, window up to date. */
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
  };

  const mockItem: StaffReportQueueItem = {
    order_id: 'ord-101',
    booking_ref: 'BK-101',
    status: 'processing',
    patient_id: 'pat-101',
    patient_name: 'Rahul Varma',
    patient_code: 'P101',
    test_names: ['Lipid Profile'],
    report_id: 'rep-101',
    version: 1,
    reg_no: 'REG-101',
    uploaded_by_user_id: 'usr-uploader-1',
    uploaded_at: '2026-10-19T10:00:00Z',
  };

  beforeEach(async () => {
    drawPdf.mockReset();
    drawPdf.mockImplementation(async (_url, _signal, onPage) =>
      onPage(document.createElement('canvas'), 1, 1),
    );
    mockReportsService = {
      getPreviewLink: vi.fn().mockResolvedValue({
        source: 'https://storage.example.com/sample.pdf',
        expires_at: '2026-10-19T10:05:00Z',
        version: 1,
      }),
      releaseReport: vi.fn(),
    };

    mockStaffStateService = {
      currentUser: signal({
        user_id: 'usr-approver-2',
        display_name: 'Dr. Reviewer',
        email: 'reviewer@forumlabs.in',
        roles: ['report_approver'],
      }),
      hasRole: vi.fn().mockReturnValue(true),
    };

    await TestBed.configureTestingModule({
      imports: [ReportPreviewModalComponent],
      providers: [
        { provide: ReportsService, useValue: mockReportsService },
        { provide: StaffStateService, useValue: mockStaffStateService },
        { provide: PdfRendererService, useValue: { draw: drawPdf } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ReportPreviewModalComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('item', mockItem);
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();
    await settle();
  });

  it('fetches signed preview link when opened with an item', async () => {
    await component.loadPreview();
    expect(mockReportsService.getPreviewLink).toHaveBeenCalledWith('rep-101', 1);
    expect(component.previewUrl()).toBe('https://storage.example.com/sample.pdf');
  });

  // The letterhead shows only the patient ID when the PDF cannot print the name (261220-tzq).
  it('shows the patient ID beside the name, to compare with the letterhead', () => {
    const text = (document.body.textContent ?? '').replace(/\s+/g, ' ');
    expect(text).toMatch(/Patient: ?Rahul Varma ?\(P101\)/);
  });

  it('enforces two-person rule: disables release button if current user is uploader', () => {
    mockStaffStateService.currentUser.set({
      user_id: 'usr-uploader-1',
      display_name: 'Lab Tech',
      email: 'tech@forumlabs.in',
      roles: ['report_approver', 'lab_staff'],
    });

    expect(component.isUploader()).toBe(true);
    expect(component.canRelease()).toBe(false);
    expect(component.releaseTooltip()).toContain('different approver');
  });

  it('enforces two-person rule: enables release button if current user is different approver', () => {
    mockStaffStateService.currentUser.set({
      user_id: 'usr-approver-2',
      display_name: 'Dr. Reviewer',
      email: 'reviewer@forumlabs.in',
      roles: ['report_approver'],
    });

    expect(component.isUploader()).toBe(false);
    expect(component.canRelease()).toBe(true);
    expect(component.releaseTooltip()).toBe('');
  });

  it('calls releaseReport and emits releaseSuccess on successful release', async () => {
    mockReportsService.releaseReport.mockResolvedValue({
      kind: 'report_released',
      report_id: 'rep-101',
      version: 1,
      order_status: 'report_ready',
    });

    const successSpy = vi.fn();
    component.releaseSuccess.subscribe(successSpy);

    component.confirmingRelease.set(true); // the Confirm Release click (WR-22)
    await component.release();

    expect(mockReportsService.releaseReport).toHaveBeenCalledWith('rep-101', 1);
    expect(successSpy).toHaveBeenCalled();
    expect(component.visible).toBe(false);
  });

  it('handles release_refused by showing error message', async () => {
    mockReportsService.releaseReport.mockResolvedValue({
      kind: 'release_refused',
      reason: 'own_upload',
    });

    const successSpy = vi.fn();
    component.releaseSuccess.subscribe(successSpy);

    component.confirmingRelease.set(true); // the Confirm Release click (WR-22)
    await component.release();

    expect(successSpy).not.toHaveBeenCalled();
    expect(component.errorMessage()).toContain('own_upload');
  });

  describe('release needs a confirmation (WR-22)', () => {
    beforeEach(() => {
      mockReportsService.releaseReport.mockResolvedValue({ kind: 'report_released' });
    });

    it('the first release() only asks; cancelling releases nothing', async () => {
      await component.release();
      expect(component.confirmingRelease()).toBe(true);
      expect(mockReportsService.releaseReport).not.toHaveBeenCalled();

      component.confirmingRelease.set(false); // the Cancel button
      expect(mockReportsService.releaseReport).not.toHaveBeenCalled();
    });

    it('the confirming second call releases once', async () => {
      await component.release();
      await component.release();

      expect(mockReportsService.releaseReport).toHaveBeenCalledTimes(1);
      expect(mockReportsService.releaseReport).toHaveBeenCalledWith('rep-101', 1);
      expect(component.confirmingRelease()).toBe(false);
    });
  });

  // Owner, 2026-12-21: the pathologist who signs a lab report may release it.
  it('lets the signer release a lab report that they made, and says that nobody checks after them', () => {
    fixture.componentRef.setInput('item', {
      ...mockItem,
      source: 'lab',
      uploaded_by_user_id: 'usr-signer-a',
      signed_by_user_ids: ['usr-signer-a'],
    });
    mockStaffStateService.currentUser.set({
      user_id: 'usr-signer-a',
      display_name: 'Dr. Signer A',
      email: 'signera@forumlabs.in',
      roles: ['pathologist', 'report_approver'],
    });
    fixture.detectChanges();

    const text = () => (fixture.nativeElement as HTMLElement).textContent;
    expect(component.isSigner()).toBe(true);
    expect(component.canRelease()).toBe(true);
    expect(text()).toContain('Nobody checks it after you');
    expect(text()).not.toContain('Two-Person Segregation Policy');

    // The Report approver role is still needed.
    mockStaffStateService.hasRole.mockReturnValue(false);
    mockStaffStateService.currentUser.update((user: object) => ({
      ...user,
      roles: ['pathologist'],
    }));
    fixture.detectChanges();
    expect(component.canRelease()).toBe(false);
    expect(text()).not.toContain('Nobody checks it after you');
  });

  it('shows the message of the server when it refuses a release', async () => {
    mockReportsService.releaseReport.mockRejectedValueOnce(
      new ApiClientError(
        409,
        'lab_report_not_releasable',
        'Only the newest lab report version can be released.',
      ),
    );
    component.confirmingRelease.set(true);
    await component.release();
    expect(component.errorMessage()).toBe('Only the newest lab report version can be released.');
  });

  it('shows Not included in this report warning to release approver when lab draft excludes tests (F7)', () => {
    fixture.componentRef.setInput('item', {
      ...mockItem,
      source: 'lab',
      not_included_test_names: ['Special Assay', 'Unlinked Panel'],
    });
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Not included in this report: Special Assay, Unlinked Panel');
    expect(text).toContain("ALL of the patient's tests");
  });

  it('shows side-by-side comparison, scale warning, and requires match confirmation for uploads on Forum letterhead', async () => {
    mockReportsService.getPreviewLink.mockResolvedValueOnce({
      source: 'https://storage.example.com/letterhead.pdf',
      original_source: 'https://storage.example.com/original.pdf',
      letterhead_min_scale_pct: 68,
      requires_match_confirmation: true,
      expires_at: '2026-10-19T10:05:00Z',
      version: 1,
    });
    mockReportsService.releaseReport.mockResolvedValueOnce({
      kind: 'report_released',
      report_id: 'rep-101',
      version: 1,
      order_status: 'report_ready',
    });

    await component.loadPreview();
    await settle();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Original PDF');
    expect(el.textContent).not.toContain('Partner');
    expect(el.querySelectorAll('app-pdf-pages canvas')).toHaveLength(2);
    expect(drawPdf.mock.calls.slice(-2).map(([url]) => url)).toEqual([
      'https://storage.example.com/letterhead.pdf',
      'https://storage.example.com/original.pdf',
    ]);
    expect(el.textContent).toContain('Forum Letterhead PDF (Customer Copy)');
    expect(el.textContent).toContain('Page Scaling Warning (68%)');
    expect(el.textContent).toContain('Patient name, tests and signature match');
    expect(component.hasUnconfirmedPartnerMatch()).toBe(true);

    // Cannot release before ticking match confirmation
    await component.release();
    expect(mockReportsService.releaseReport).not.toHaveBeenCalled();

    component.matchConfirmed.set(true);
    fixture.detectChanges();
    expect(component.hasUnconfirmedPartnerMatch()).toBe(false);

    await component.release(); // step 1: confirm prompt
    await component.release(); // step 2: release call
    expect(mockReportsService.releaseReport).toHaveBeenCalledWith('rep-101', 1, {
      match_confirmed: true,
    });
  });

  // Audit R1 (2026-12-20): the approver could release one report while looking at another one.
  describe('releases only the report whose PDF is on the screen', () => {
    const itemB: StaffReportQueueItem = {
      ...mockItem,
      booking_ref: 'BK-202',
      patient_name: 'Priya Patel',
      report_id: 'rep-202',
      version: 3,
    };
    const linkFor = (name: string, version: number) => ({
      source: `https://storage.example.com/${name}.pdf`,
      expires_at: '2026-10-19T10:05:00Z',
      version,
    });
    /** A preview answer that the test finishes by hand. */
    const held = () => {
      let resolve!: (value: unknown) => void;
      let reject!: (reason: unknown) => void;
      mockReportsService.getPreviewLink.mockImplementationOnce(
        () =>
          new Promise((ok, fail) => {
            resolve = ok;
            reject = fail;
          }),
      );
      return { resolve: (v: unknown) => resolve(v), reject: (e: unknown) => reject(e) };
    };
    const show = (item: StaffReportQueueItem, visible = true) => {
      fixture.componentRef.setInput('item', item);
      fixture.componentRef.setInput('visible', visible);
      fixture.detectChanges();
    };
    const button = (cls: string) =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(`button.${cls}`);

    it('ignores the late link of a report that was closed', async () => {
      component.close();
      show(mockItem, false);
      const a = held();
      show(mockItem);
      component.close();
      show(mockItem, false);
      const b = held();
      show(itemB);

      b.resolve(linkFor('b', 3));
      await settle();
      a.resolve(linkFor('a', 1));
      await settle();

      expect(component.previewUrl()).toBe('https://storage.example.com/b.pdf');
      mockReportsService.releaseReport.mockResolvedValue({
        kind: 'report_released',
        report_id: 'rep-202',
        version: 3,
      });
      await component.release();
      await component.release();
      expect(mockReportsService.releaseReport).toHaveBeenCalledExactlyOnceWith('rep-202', 3);
    });

    it('a late failure or a late answer of the first report does not end the loading of the second', async () => {
      const a = held();
      await Promise.race([component.loadPreview(), Promise.resolve()]);
      held();
      show(itemB);
      a.reject(new Error('gone'));
      await Promise.resolve();
      await Promise.resolve();
      expect(component.errorMessage()).toBe('');
      expect(component.loading()).toBe(true);
      expect(component.previewReady()).toBe(false);
    });

    it('cannot release while the PDF loads, or when it did not load; loading again makes it possible', async () => {
      const first = held();
      show(itemB);
      expect(button('btn-release')?.disabled).toBe(true);
      await component.release();
      expect(component.confirmingRelease()).toBe(false);

      first.reject(new Error('storage down'));
      await settle();
      component.confirmingRelease.set(true);
      await component.release();
      expect(mockReportsService.releaseReport).not.toHaveBeenCalled();
      component.confirmingRelease.set(false);
      fixture.detectChanges();
      expect(button('btn-release')?.disabled).toBe(true);

      mockReportsService.getPreviewLink.mockResolvedValueOnce(linkFor('b', 3));
      (fixture.nativeElement as HTMLElement)
        .querySelector<HTMLButtonElement>('[data-testid="reload-preview"]')!
        .click();
      await settle();
      expect(component.previewReady()).toBe(true);
      expect(button('btn-release')?.disabled).toBe(false);
    });

    it('cannot release when the server answers with another version', async () => {
      mockReportsService.getPreviewLink.mockResolvedValueOnce(linkFor('b-old', 2));
      show(itemB);
      await settle();
      expect(component.previewUrl()).toBeNull();
      expect(component.previewReady()).toBe(false);
      expect(component.errorMessage()).toContain('another version');
    });

    it('another report in the open window loads its own PDF and drops the question and the tick', async () => {
      await component.release();
      component.matchConfirmed.set(true);
      expect(component.confirmingRelease()).toBe(true);

      mockReportsService.getPreviewLink.mockResolvedValueOnce(linkFor('b', 3));
      show(itemB);
      expect(component.confirmingRelease()).toBe(false);
      expect(component.matchConfirmed()).toBe(false);
      expect(component.previewReady()).toBe(false);
      await settle();
      expect(mockReportsService.getPreviewLink).toHaveBeenLastCalledWith('rep-202', 3);
      expect(component.previewReady()).toBe(true);
    });

    it('a slow release answer leaves the window of the next report alone', async () => {
      let finish!: (value: unknown) => void;
      mockReportsService.releaseReport.mockImplementationOnce(
        () => new Promise((ok) => (finish = ok)),
      );
      const released = vi.fn();
      const closed = vi.fn();
      component.releaseSuccess.subscribe(released);
      await component.release();
      const running = component.release();

      mockReportsService.getPreviewLink.mockResolvedValueOnce(linkFor('b', 3));
      show(itemB);
      await settle();
      component.visibleChange.subscribe(closed);
      finish({ kind: 'report_released', report_id: 'rep-101', version: 1 });
      await running;

      expect(released).toHaveBeenCalledTimes(1);
      expect(closed).not.toHaveBeenCalled();
      expect(component.visible).toBe(true);
      expect(component.previewUrl()).toBe('https://storage.example.com/b.pdf');
    });

    it('a slow release failure is reported by name, not as an error of the next report', async () => {
      let fail!: (reason: unknown) => void;
      mockReportsService.releaseReport.mockImplementationOnce(
        () => new Promise((_ok, no) => (fail = no)),
      );
      const failed = vi.fn();
      component.releaseFailed.subscribe(failed);
      await component.release();
      const running = component.release();
      mockReportsService.getPreviewLink.mockResolvedValueOnce(linkFor('b', 3));
      show(itemB);
      await settle();
      fail(new Error('down'));
      await running;
      expect(component.errorMessage()).toBe('');
      expect(failed).toHaveBeenCalledExactlyOnceWith({
        item: mockItem,
        message: expect.any(String),
      });
    });

    // Audit recheck R1 (2026-12-20): a link is not a report on the screen.
    describe('and only when every page is on the screen', () => {
      /** Draws that the test ends by hand, by address. */
      const heldDraws = () => {
        const runs = new Map<string, { finish: () => void; fail: (error: unknown) => void }>();
        drawPdf.mockImplementation(
          (url) => new Promise<void>((finish, fail) => runs.set(url, { finish, fail })),
        );
        return (name: string) => runs.get(`https://storage.example.com/${name}.pdf`)!;
      };
      const tryToRelease = async () => {
        await component.release();
        await component.release();
        component.confirmingRelease.set(true);
        await component.release();
        component.confirmingRelease.set(false);
        fixture.detectChanges();
      };
      const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';

      it('a link that had expired before anything was drawn releases nothing', async () => {
        drawPdf.mockRejectedValue(new PdfDisplayError('link'));
        mockReportsService.getPreviewLink.mockResolvedValueOnce({
          source: 'https://files.example.invalid/expired.pdf',
          expires_at: '2000-01-01T00:00:00Z',
          version: 1,
        });
        await component.loadPreview();
        await settle();

        expect(component.previewReady()).toBe(false);
        expect(text()).toContain('The link to this PDF does not work any more');
        await tryToRelease();
        expect(mockReportsService.releaseReport).not.toHaveBeenCalled();
        expect(button('btn-release')?.disabled).toBe(true);
      });

      it.each(['network', 'file', 'viewer'] as const)(
        'a PDF that fails (%s) releases nothing; loading again makes it possible',
        async (problem) => {
          drawPdf.mockRejectedValueOnce(new PdfDisplayError(problem));
          mockReportsService.getPreviewLink.mockResolvedValueOnce(linkFor('b', 3));
          show(itemB);
          await settle();
          expect(component.errorMessage()).not.toBe('');
          await tryToRelease();
          expect(mockReportsService.releaseReport).not.toHaveBeenCalled();

          mockReportsService.getPreviewLink.mockResolvedValueOnce(linkFor('b', 3));
          (fixture.nativeElement as HTMLElement)
            .querySelector<HTMLButtonElement>('[data-testid="reload-preview"]')!
            .click();
          await settle();
          expect(component.errorMessage()).toBe('');
          expect(component.previewReady()).toBe(true);
          expect(button('btn-release')?.disabled).toBe(false);
        },
      );

      it('waits for the last page', async () => {
        const draw = heldDraws();
        mockReportsService.getPreviewLink.mockResolvedValueOnce(linkFor('b', 3));
        show(itemB);
        await settle();
        expect(component.previewUrl()).toContain('b.pdf');
        expect(component.previewReady()).toBe(false);
        await tryToRelease();
        expect(mockReportsService.releaseReport).not.toHaveBeenCalled();

        draw('b').finish();
        await settle();
        expect(component.previewReady()).toBe(true);
      });

      it('a letterhead copy waits for the original too, and so does the tick', async () => {
        const draw = heldDraws();
        mockReportsService.getPreviewLink.mockResolvedValueOnce({
          ...linkFor('b', 3),
          original_source: 'https://storage.example.com/original.pdf',
          requires_match_confirmation: true,
        });
        show(itemB);
        await settle();
        const tick = () =>
          (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
            '[data-testid="partner-match-confirm-checkbox"]',
          )!;
        draw('b').finish();
        await settle();
        expect(component.previewReady()).toBe(false);
        expect(tick().disabled).toBe(true);
        component.matchConfirmed.set(true);
        await tryToRelease();
        expect(mockReportsService.releaseReport).not.toHaveBeenCalled();

        draw('original').finish();
        await settle();
        expect(component.previewReady()).toBe(true);
        expect(tick().disabled).toBe(false);
      });

      it('an original that cannot be read keeps Release off', async () => {
        const draw = heldDraws();
        mockReportsService.getPreviewLink.mockResolvedValueOnce({
          ...linkFor('b', 3),
          original_source: 'https://storage.example.com/original.pdf',
          requires_match_confirmation: true,
        });
        show(itemB);
        await settle();
        draw('original').fail(new PdfDisplayError('file'));
        draw('b').finish();
        await settle();
        component.matchConfirmed.set(true);
        await tryToRelease();
        expect(mockReportsService.releaseReport).not.toHaveBeenCalled();
        expect(text()).toContain('could not be shown completely');
      });

      it('the last page of report A, or its failure, says nothing about report B', async () => {
        const draw = heldDraws();
        mockReportsService.getPreviewLink.mockResolvedValueOnce(linkFor('a', 1));
        await component.loadPreview();
        await settle();
        mockReportsService.getPreviewLink.mockResolvedValueOnce(linkFor('b', 3));
        show(itemB);
        await settle();

        const old = component.customerPdf()!;
        draw('a').finish();
        component.onPdfShown({ url: 'https://storage.example.com/a.pdf' });
        component.onPdfFailed({ source: { url: old.url }, message: 'late' });
        await settle();
        expect(component.previewReady()).toBe(false);
        expect(component.errorMessage()).toBe('');

        draw('b').finish();
        await settle();
        expect(component.previewReady()).toBe(true);
      });

      it('loading again with the same address starts from nothing', async () => {
        const draw = heldDraws();
        await component.loadPreview();
        expect(component.previewReady()).toBe(false);
        await settle();
        expect(component.previewReady()).toBe(false);
        draw('sample').finish();
        await settle();
        expect(component.previewReady()).toBe(true);
      });
    });

    it('asks with the name and the version of the report', async () => {
      await component.release();
      fixture.detectChanges();
      expect((fixture.nativeElement as HTMLElement).textContent?.replace(/\s+/g, ' ')).toContain(
        'Release version 1 for Rahul Varma?',
      );
    });
  });
});
