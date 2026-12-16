import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ReportPreviewModalComponent } from './report-preview-modal.component';
import { ReportsService, StaffReportQueueItem } from '../../services/reports.service';
import { StaffStateService } from '../../../../core/state/staff-state.service';
import { ApiClientError } from '../../../../core/api/api-client.service';

describe('ReportPreviewModalComponent', () => {
  let fixture: ComponentFixture<ReportPreviewModalComponent>;
  let component: ReportPreviewModalComponent;
  let mockReportsService: any;
  let mockStaffStateService: any;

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
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(ReportPreviewModalComponent);
    component = fixture.componentInstance;
    component.item = mockItem;
    component.visible = true;
    fixture.detectChanges();
  });

  it('fetches signed preview link when opened with an item', async () => {
    await component.loadPreview();
    expect(mockReportsService.getPreviewLink).toHaveBeenCalledWith('rep-101', 1);
    expect(component.previewUrl()).toBe('https://storage.example.com/sample.pdf');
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

  it('disables release and explains reason when current user signed any test on a lab report (F1)', () => {
    component.item = {
      ...mockItem,
      source: 'lab',
      uploaded_by_user_id: 'usr-other-b',
      signed_by_user_ids: ['usr-signer-a', 'usr-other-b'],
    };
    mockStaffStateService.currentUser.set({
      user_id: 'usr-signer-a',
      display_name: 'Dr. Signer A',
      email: 'signera@forumlabs.in',
      roles: ['pathologist', 'report_approver', 'super_admin'],
    });
    fixture.detectChanges();

    expect(component.isUploader()).toBe(false);
    expect(component.isSigner()).toBe(true);
    expect(component.canRelease()).toBe(false);
    expect(component.releaseTooltip()).toContain('signed test results');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'You signed test results included in this lab report.',
    );
  });

  it('shows server 409 lab_report_own_signature message if release fails due to own signature', async () => {
    mockReportsService.releaseReport.mockRejectedValueOnce(
      new ApiClientError(
        409,
        'lab_report_own_signature',
        'A pathologist who signed any test on this patient cannot release this report.',
      ),
    );
    component.confirmingRelease.set(true);
    await component.release();
    expect(component.errorMessage()).toBe(
      'A pathologist who signed any test on this patient cannot release this report.',
    );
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

  it('shows side-by-side comparison, scale warning, and requires match confirmation for partner letterhead versions (Part D)', async () => {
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
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Partner Original PDF');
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
});
