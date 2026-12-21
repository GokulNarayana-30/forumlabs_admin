import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ReportsDashboardComponent } from './reports-dashboard.component';
import { ReportsService, StaffReportQueueItem } from '../../services/reports.service';
import { StaffStateService } from '../../../../core/state/staff-state.service';
import { signal } from '@angular/core';
import { ToastService } from '../../../../shared/ui';

describe('ReportsDashboardComponent', () => {
  let fixture: ComponentFixture<ReportsDashboardComponent>;
  let component: ReportsDashboardComponent;
  let mockReportsService: any;
  let mockStaffStateService: any;

  const mockIntakeItems: StaffReportQueueItem[] = [
    {
      order_id: 'ord-1',
      booking_ref: 'BK-1001',
      status: 'received_by_lab',
      patient_id: 'pat-1',
      patient_name: 'Aarav Sharma',
      patient_code: 'P01',
      test_names: ['Complete Blood Count', 'Lipid Profile'],
      bottle_barcodes: ['BOTTLE-0001', 'BOTTLE-0002'],
      slot_date: '2026-10-19',
    },
  ];

  const mockApprovalItems: StaffReportQueueItem[] = [
    {
      order_id: 'ord-2',
      booking_ref: 'BK-1002',
      status: 'processing',
      patient_id: 'pat-2',
      patient_name: 'Priya Patel',
      patient_code: 'P02',
      test_names: ['HbA1c'],
      bottle_barcodes: [],
      report_id: 'rep-2',
      version: 1,
      reg_no: 'REG-2026-001',
      uploaded_by_user_id: 'usr-lab-1',
      uploaded_at: '2026-10-19T10:00:00Z',
    },
  ];

  const onePage = (
    items: StaffReportQueueItem[],
    total = items.length,
    next_cursor: string | null = null,
  ) => ({ items, total, next_cursor });

  beforeEach(async () => {
    mockReportsService = {
      getQueuePage: vi.fn().mockImplementation((stage: string) => {
        if (stage === 'intake') {
          return Promise.resolve(onePage(mockIntakeItems));
        }
        if (stage === 'approval') {
          return Promise.resolve(onePage(mockApprovalItems));
        }
        return Promise.resolve(onePage([]));
      }),
      getLabLink: vi.fn().mockResolvedValue({ kind: 'lab_link', enabled: true, problems: [] }),
      getLeftOut: vi.fn().mockResolvedValue([]),
      finishWithoutTests: vi.fn(),
      getOrder: vi.fn(),
      uploadReport: vi.fn(),
      linkReport: vi.fn(),
      getPreviewLink: vi.fn(),
      releaseReport: vi.fn(),
      withdrawReport: vi.fn(),
    };

    mockStaffStateService = {
      currentUser: signal({
        user_id: 'usr-approver-99',
        display_name: 'Dr. Approver',
        email: 'approver@forumlabs.in',
        roles: ['report_approver'],
      }),
      roles: signal<string[]>(['lab_staff', 'report_approver']),
      hasRole: vi.fn().mockReturnValue(true),
    };

    await TestBed.configureTestingModule({
      imports: [ReportsDashboardComponent],
      providers: [
        provideRouter([]),
        { provide: ReportsService, useValue: mockReportsService },
        { provide: StaffStateService, useValue: mockStaffStateService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ReportsDashboardComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('shows bookings the lab system did not take', async () => {
    expect(fixture.nativeElement.textContent).not.toContain('Needs attention');
    mockReportsService.getLabLink.mockResolvedValue({
      kind: 'lab_link',
      enabled: true,
      problems: [
        {
          order_id: 'ord-9',
          booking_ref: 'BK-1009',
          patient_code: 'P09',
          failure: 'unknown_tests',
          unknown_tests: ['VITD'],
          failures: 1,
          last_tried_at: '2026-12-12T10:00:00Z',
        },
      ],
    });
    await component.loadQueues();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('BK-1009');
  });

  describe('what became of the notices (audit D1 and R5, 261220-c4h)', () => {
    const emailed = (status: string): StaffReportQueueItem => ({
      ...mockApprovalItems[0],
      deliveries: [
        {
          channel: 'email',
          status: status as 'sent',
          reason: status === 'sent' ? null : 'timeout',
          at: '2026-12-20T08:00:00Z',
          with_report: true,
        },
        {
          channel: 'push',
          status: 'skipped',
          reason: 'no_device',
          at: '2026-12-20T08:00:00Z',
          with_report: false,
        },
      ],
    });
    const serve = (stage: string, items: StaffReportQueueItem[]) =>
      mockReportsService.getQueuePage.mockImplementation((asked: string) =>
        Promise.resolve(onePage(asked === stage ? items : [])),
      );
    const told = () =>
      [...fixture.nativeElement.querySelectorAll('[data-testid="customer-told"]')].map((cell) =>
        ((cell as HTMLElement).textContent ?? '').replace(/\s+/g, ' ').trim(),
      );

    it('the Released list says it for each version', async () => {
      const { deliveries: _none, ...old } = emailed('sent');
      serve('released', [emailed('sent'), { ...old, version: 2 }]);
      component.selectTab('released');
      await component.loadQueues();
      fixture.detectChanges();
      expect(told()).toEqual([
        'Email sent with the report · App notice not sent (the customer has no phone with the app signed in)',
        'Not recorded',
      ]);
    });

    it('messages that need nothing share one line, a problem keeps its own full text', async () => {
      serve('released', [emailed('failed')]);
      component.selectTab('released');
      await component.loadQueues();
      fixture.detectChanges();
      const cell = (fixture.nativeElement as HTMLElement).querySelector(
        '[data-testid="customer-told"]',
      )!;
      const quiet = cell.querySelector<HTMLElement>('.admin-line-text')!;
      expect(quiet.title).toBe(
        'App notice not sent (the customer has no phone with the app signed in)',
      );
      const problem = cell.querySelector('.text-amber-900')!;
      expect(problem.textContent?.trim()).toBe('Email failed (no answer)');
      expect(problem.closest('.admin-line-text')).toBeNull();
    });

    it('the Withdrawn list also says whether the customer was told about the withdrawal', async () => {
      const [email, push] = emailed('sent').deliveries!;
      const withdrawal = [{ ...email, with_report: false }, push];
      serve('withdrawn', [
        { ...emailed('sent'), withdrawal_deliveries: withdrawal },
        // Withdrawn before customers were told, and a row of an older server.
        { ...emailed('sent'), version: 2, withdrawal_deliveries: [] },
        { ...emailed('sent'), version: 3 },
      ]);
      component.selectTab('withdrawn');
      await component.loadQueues();
      fixture.detectChanges();
      const before =
        'Email sent with the report · App notice not sent (the customer has no phone with the app signed in)';
      expect(told()).toEqual([
        `${before}About the withdrawalEmail sent · App notice not sent (the customer has no phone with the app signed in)`,
        before,
        before,
      ]);
    });

    it('releasing does not claim that the customer was told', () => {
      const add = vi.spyOn(TestBed.inject(ToastService), 'add');
      component.onReleaseSuccess();
      expect(JSON.stringify(add.mock.calls)).not.toContain('customer notified');
    });

    it.each([
      ['sent', 'was already emailed as a PDF'],
      ['unknown', 'may already have been emailed as a PDF'],
    ])(
      'withdrawn after the email (%s): staff are told to call the customer',
      async (status, text) => {
        const add = vi.spyOn(TestBed.inject(ToastService), 'add');
        // The page was loaded before the email left; the list read after the withdrawal knows about it.
        component.openWithdraw(mockApprovalItems[0]);
        serve('withdrawn', [emailed(status)]);
        await component.onWithdrawSuccess();
        const warning = add.mock.calls.map(([toast]) => toast).find((t) => t.severity === 'warn');
        expect(warning?.summary).toBe('Call the customer');
        expect(warning?.detail).toContain(text);
      },
    );

    it('withdrawn before any email: no warning', async () => {
      const add = vi.spyOn(TestBed.inject(ToastService), 'add');
      component.openWithdraw(mockApprovalItems[0]);
      serve('withdrawn', [{ ...mockApprovalItems[0], deliveries: [] }]);
      await component.onWithdrawSuccess();
      expect(add.mock.calls.map(([toast]) => toast.severity)).toEqual(['success']);
    });
  });

  it('still shows the queues when the lab link check fails', async () => {
    mockReportsService.getLabLink.mockRejectedValue(new Error('down'));
    component.intakeQueue.set([]);
    await component.loadQueues();
    expect(component.intakeQueue()).toEqual(mockIntakeItems);
    expect(component.loading()).toBe(false);
  });

  it('loads and displays intake queue and approval queue on init', () => {
    expect(mockReportsService.getQueuePage).toHaveBeenCalledWith('intake', { search: '' });
    expect(mockReportsService.getQueuePage).toHaveBeenCalledWith('approval', { search: '' });
    expect(component.intakeQueue().length).toBe(1);
    expect(component.approvalQueue().length).toBe(1);
  });

  it('shows the bottle barcodes of each person in both tabs, or says none was linked', () => {
    const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
    fixture.detectChanges();
    expect(text()).toContain('Bottle barcode');
    expect(text()).toContain('BOTTLE-0001');
    expect(text()).toContain('BOTTLE-0002');
    component.selectTab('approval');
    fixture.detectChanges();
    expect(text()).toContain('Bottle barcode');
    expect(text()).toContain('No bottle linked');
  });

  it('only the list scrolls: the search and the tabs are outside the part that scrolls', () => {
    const page = (fixture.nativeElement as HTMLElement).querySelector('.admin-page.admin-fixed')!;
    const list = page.querySelector(':scope > .admin-list section > .admin-list-scroll')!;
    expect(list.querySelector('table.admin-line-table thead')).not.toBeNull();
    expect(list.querySelector('input, .admin-tabs')).toBeNull();
    expect(page.querySelector(':scope > .admin-tabs')).not.toBeNull();
    const columns = list.querySelectorAll('th').length;
    expect(list.querySelectorAll('col').length).toBe(columns);
  });

  it('switches between intake and approval tabs', () => {
    expect(component.activeTab()).toBe('intake');

    component.selectTab('approval');
    expect(component.activeTab()).toBe('approval');

    component.selectTab('intake');
    expect(component.activeTab()).toBe('intake');
  });

  it('opens on the approval tab for someone who only approves', () => {
    mockStaffStateService.roles.set(['report_approver']);
    const approver = TestBed.createComponent(ReportsDashboardComponent).componentInstance;
    expect(approver.activeTab()).toBe('approval');
  });

  it('refresh reloads both queues', async () => {
    mockReportsService.getQueuePage.mockClear();
    await component.loadQueues();

    expect(mockReportsService.getQueuePage).toHaveBeenCalledWith('intake', { search: '' });
    expect(mockReportsService.getQueuePage).toHaveBeenCalledWith('approval', { search: '' });
  });

  describe('more rows than one page (audit R9, 261220-c4h)', () => {
    const rows = (from: number, count: number): StaffReportQueueItem[] =>
      Array.from({ length: count }, (_, i) => ({
        ...mockApprovalItems[0]!,
        booking_ref: `BK-${from + i}`,
        report_id: `rep-${from + i}`,
      }));
    const text = (selector = '') =>
      (
        (selector
          ? fixture.nativeElement.querySelector(selector)
          : (fixture.nativeElement as HTMLElement)
        )?.textContent ?? ''
      )
        .replace(/\s+/g, ' ')
        .trim();
    const button = () =>
      fixture.nativeElement.querySelector(
        '[data-testid="reports-more"] button',
      ) as HTMLButtonElement | null;
    const settle = async () => {
      await fixture.whenStable();
      fixture.detectChanges();
    };
    /** Three pages of approvals: 100, 100 and 4. */
    const serve = () =>
      mockReportsService.getQueuePage.mockImplementation(
        (stage: string, query: { cursor?: string }) => {
          if (stage !== 'approval') return Promise.resolve(onePage([]));
          if (!query.cursor) return Promise.resolve(onePage(rows(1, 100), 204, 'p2'));
          return Promise.resolve(
            query.cursor === 'p2'
              ? onePage(rows(101, 100), 204, 'p3')
              : onePage(rows(201, 4), 204, null),
          );
        },
      );
    beforeEach(async () => {
      serve();
      component.selectTab('approval');
      await component.loadQueues();
      fixture.detectChanges();
    });

    it('says how many there are and adds the next pages until all are shown', async () => {
      expect(text()).toContain('Pending Approval 204');
      expect(text('[data-testid="reports-more"]')).toContain('Showing 100 of 204');
      button()!.click();
      await settle();
      expect(text('[data-testid="reports-more"]')).toContain('Showing 200 of 204');
      button()!.click();
      await settle();
      expect(button()).toBeNull();
      expect(component.approvalQueue().map((r) => r.booking_ref)).toEqual(
        rows(1, 204).map((r) => r.booking_ref),
      );
    });

    it('a refresh keeps the rows that were loaded, another tab shows nothing more', async () => {
      await component.loadMore();
      await component.loadQueues();
      fixture.detectChanges();
      expect(component.approvalQueue().length).toBe(200);
      component.selectTab('released');
      fixture.detectChanges();
      expect(button()).toBeNull();
    });

    it('the search asks the server, once, and an answer to an earlier search is dropped', async () => {
      vi.useFakeTimers();
      try {
        const answers: Record<string, (page: unknown) => void> = {};
        mockReportsService.getQueuePage.mockClear();
        mockReportsService.getQueuePage.mockImplementation(
          (stage: string, query: { search: string }) =>
            stage === 'approval'
              ? new Promise((resolve) => (answers[query.search] = resolve))
              : Promise.resolve(onePage([])),
        );
        component.onSearch('as');
        component.onSearch('asha ');
        await vi.advanceTimersByTimeAsync(300);
        expect(Object.keys(answers)).toEqual(['asha']);
        component.onSearch('ravi');
        await vi.advanceTimersByTimeAsync(300);
        answers['ravi']!(onePage(rows(150, 1)));
        await vi.advanceTimersByTimeAsync(0);
        answers['asha']!(onePage(rows(7, 1)));
        await vi.advanceTimersByTimeAsync(0);
        expect(component.approvalQueue().map((r) => r.booking_ref)).toEqual(['BK-150']);
        expect(component.loading()).toBe(false);
      } finally {
        vi.useRealTimers();
      }
    });

    it('a page that arrives after the lists were read again is not added to them', async () => {
      let late: (page: unknown) => void = () => undefined;
      mockReportsService.getQueuePage.mockImplementationOnce(
        () => new Promise((resolve) => (late = resolve)),
      );
      const more = component.loadMore();
      await component.loadQueues();
      late(onePage(rows(101, 100), 204, 'p3'));
      await more;
      expect(component.approvalQueue().length).toBe(100);
      expect(component.loadingMore()).toBe(false);
    });

    it('a search without a result says so', async () => {
      mockReportsService.getQueuePage.mockResolvedValue(onePage([]));
      component.searchQuery.set('nobody');
      await component.loadQueues();
      fixture.detectChanges();
      expect(text()).toContain('No report matches your search.');
    });
  });

  it('opens upload dialog when addReport is called', () => {
    component.openAddReport(mockIntakeItems[0]);
    expect(component.uploadDialogVisible()).toBe(true);
    expect(component.selectedIntakeItem()).toEqual(mockIntakeItems[0]);
  });

  it('asks for another approver on an uploaded report only, not on a lab report that the user signed', () => {
    mockStaffStateService.currentUser.set({
      user_id: 'usr-signer-1',
      display_name: 'Dr. Signer',
      email: 'signer@forumlabs.in',
      roles: ['pathologist', 'report_approver'],
    });
    component.approvalQueue.set([
      {
        ...mockApprovalItems[0]!,
        source: 'lab',
        uploaded_by_user_id: 'usr-signer-1',
        signed_by_user_ids: ['usr-signer-1'],
      },
    ]);
    component.selectTab('approval');
    fixture.detectChanges();
    const text = () => (fixture.nativeElement as HTMLElement).textContent;
    expect(text()).not.toContain('another approver must release it');

    component.approvalQueue.update((items) => [{ ...items[0]!, source: 'upload' }]);
    fixture.detectChanges();
    expect(text()).toContain('another approver must release it');
  });

  it('shows Not included in this report warning in approval queue row for incomplete lab drafts (F7)', () => {
    component.approvalQueue.set([
      {
        ...component.approvalQueue()[0]!,
        order_id: 'ord-f7',
        booking_ref: 'FL-F7',
        status: 'processing',
        patient_id: 'pat-f7',
        patient_name: 'Partial Patient',
        patient_code: 'PAT-F7',
        test_names: ['CBC', 'External Scan'],
        report_id: 'rep-f7',
        version: 1,
        reg_no: 'KMC-F7',
        source: 'lab',
        not_included_test_names: ['External Scan'],
      },
    ]);
    component.selectTab('approval');
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Not included in this report: External Scan',
    );
  });

  // Audit R1 (2026-12-20)
  it('closes the window only for the report that was released, and names a late failure', () => {
    const add = vi.spyOn(fixture.debugElement.injector.get(ToastService), 'add');
    component.openPreview(mockApprovalItems[0]!);
    component.onReleaseSuccess({
      kind: 'report_released',
      report_id: 'rep-other',
      version: 1,
      order_status: 'report_ready',
    });
    expect(component.previewModalVisible()).toBe(true);
    expect(component.selectedApprovalItem()).toEqual(mockApprovalItems[0]);

    component.onReleaseFailed({
      item: mockApprovalItems[0]!,
      message: 'Release refused: not_draft',
    });
    expect(add.mock.calls.at(-1)?.[0]).toMatchObject({
      severity: 'error',
      summary: 'Not released: BK-1002, version 1',
      detail: 'Release refused: not_draft',
    });
    expect(component.previewModalVisible()).toBe(true);

    component.onReleaseSuccess({
      kind: 'report_released',
      report_id: 'rep-2',
      version: 1,
      order_status: 'report_ready',
    });
    expect(component.previewModalVisible()).toBe(false);
    expect(component.selectedApprovalItem()).toBeNull();
  });

  describe('paid tests that a released report left out', () => {
    const leftOut = {
      order_id: 'ord-7',
      booking_ref: 'BK-1007',
      status: 'processing',
      slot_date: '2026-12-18',
      can_finish: true,
      patients: [
        {
          patient_id: 'pat-7',
          name: 'Asha Rao',
          patient_code: 'P07',
          tests: [{ key: 't-1', name: 'TSH' }],
        },
      ],
    };
    const el = () => fixture.nativeElement as HTMLElement;
    const tab = () => el().querySelector<HTMLButtonElement>('[data-testid="tab-left-out"]');
    const load = async () => {
      await component.loadQueues();
      fixture.detectChanges();
    };

    it('lists them in their own tab, with the number on it', async () => {
      mockReportsService.getLeftOut.mockResolvedValue([leftOut]);
      await load();
      expect(tab()?.textContent?.replace(/\s+/g, ' ').trim()).toBe('Paid, no report 1');
      tab()!.click();
      fixture.detectChanges();
      expect(el().querySelector('[data-testid="left-out-row"]')?.textContent).toContain('TSH');

      component.searchQuery.set('nobody');
      fixture.detectChanges();
      expect(el().textContent).toContain('No booking matches your search.');
      component.searchQuery.set('tsh');
      fixture.detectChanges();
      expect(el().querySelectorAll('[data-testid="left-out-row"]').length).toBe(1);
    });

    it('hides the tab while the server does not have the list, and keeps the queues', async () => {
      component.leftOut.set(null);
      mockReportsService.getLeftOut.mockRejectedValue({ status: 404 });
      await load();
      expect(tab()).toBeNull();
      expect(component.intakeQueue().length).toBe(1);
    });

    it('opens the upload window for the missing tests only, and for all tests again later', () => {
      component.openAddMissingReport({ item: leftOut, patient: leftOut.patients[0]! });
      expect(component.missingTests()).toEqual(['TSH']);
      expect(component.selectedIntakeItem()?.order_id).toBe('ord-7');
      expect(component.uploadDialogVisible()).toBe(true);
      component.openAddReport(mockIntakeItems[0]!);
      expect(component.missingTests()).toEqual([]);
    });

    it('warns right after a release that leaves a paid test out', () => {
      const add = vi.spyOn(fixture.debugElement.injector.get(ToastService), 'add');
      const released = {
        kind: 'report_released' as const,
        report_id: 'rep-2',
        version: 1,
        order_status: 'processing',
      };
      component.onReleaseSuccess({ ...released, tests_without_report: [] });
      expect(add.mock.calls.some(([m]) => m.severity === 'warn')).toBe(false);
      component.onReleaseSuccess({ ...released, tests_without_report: ['TSH'] });
      expect(add.mock.calls.at(-1)?.[0]).toMatchObject({
        severity: 'warn',
        detail: expect.stringContaining('TSH'),
      });
    });
  });
});
