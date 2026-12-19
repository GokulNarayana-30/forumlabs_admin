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

  beforeEach(async () => {
    mockReportsService = {
      getQueues: vi.fn().mockImplementation((stage: string) => {
        if (stage === 'intake') {
          return Promise.resolve(mockIntakeItems);
        }
        if (stage === 'approval') {
          return Promise.resolve(mockApprovalItems);
        }
        return Promise.resolve([]);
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

  it('still shows the queues when the lab link check fails', async () => {
    mockReportsService.getLabLink.mockRejectedValue(new Error('down'));
    component.intakeQueue.set([]);
    await component.loadQueues();
    expect(component.intakeQueue()).toEqual(mockIntakeItems);
    expect(component.loading()).toBe(false);
  });

  it('loads and displays intake queue and approval queue on init', () => {
    expect(mockReportsService.getQueues).toHaveBeenCalledWith('intake');
    expect(mockReportsService.getQueues).toHaveBeenCalledWith('approval');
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
    mockReportsService.getQueues.mockClear();
    await component.loadQueues();

    expect(mockReportsService.getQueues).toHaveBeenCalledWith('intake');
    expect(mockReportsService.getQueues).toHaveBeenCalledWith('approval');
  });

  it('opens upload dialog when addReport is called', () => {
    component.openAddReport(mockIntakeItems[0]);
    expect(component.uploadDialogVisible()).toBe(true);
    expect(component.selectedIntakeItem()).toEqual(mockIntakeItems[0]);
  });

  it('shows two-person segregation note on approval row when current user signed a lab test (F1)', () => {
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
        uploaded_by_user_id: 'usr-other-2',
        signed_by_user_ids: ['usr-signer-1'],
      },
    ]);
    component.selectTab('approval');
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'You signed a test in this report — another approver must release it.',
    );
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
