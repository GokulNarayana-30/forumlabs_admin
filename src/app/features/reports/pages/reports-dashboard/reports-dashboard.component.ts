import {
  ToastService,
  UI_TABLE_STYLES,
  UiButtonComponent,
  UiCardComponent,
  UiPatientCellComponent,
  UiStatusBadgeComponent,
  UiTestNamesComponent,
} from '../../../../shared/ui';
import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  LabLinkProblem,
  LeftOutItem,
  LeftOutPatient,
  ReportsService,
  StaffReportQueueItem,
  StaffReportReleased,
  AddReportResult,
  reportNumberText,
} from '../../services/reports.service';
import { StaffStateService } from '../../../../core/state/staff-state.service';
import { LeftOutTestsComponent } from '../../components/left-out-tests/left-out-tests.component';
import { LabLinkProblemsComponent } from '../../components/lab-link-problems/lab-link-problems.component';
import { ReportUploadDialogComponent } from '../../components/report-upload-dialog/report-upload-dialog.component';
import { ReportPreviewModalComponent } from '../../components/report-preview-modal/report-preview-modal.component';
import { ReportWithdrawDialogComponent } from '../../components/report-withdraw-dialog/report-withdraw-dialog.component';

@Component({
  selector: 'app-reports-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    UiButtonComponent,
    UiCardComponent,
    UiPatientCellComponent,
    UiStatusBadgeComponent,
    UiTestNamesComponent,
    LabLinkProblemsComponent,
    LeftOutTestsComponent,
    ReportUploadDialogComponent,
    ReportPreviewModalComponent,
    ReportWithdrawDialogComponent,
  ],
  templateUrl: './reports-dashboard.component.html',
})
export class ReportsDashboardComponent implements OnInit {
  private readonly reportsService = inject(ReportsService);
  readonly staffState = inject(StaffStateService);
  private readonly messageService = inject(ToastService);
  readonly tableStyles = UI_TABLE_STYLES;
  readonly reportNumber = reportNumberText;

  /** Approvers start on what waits for them; whoever adds reports starts on what is missing. */
  readonly activeTab = signal<'intake' | 'approval' | 'left_out' | 'released' | 'withdrawn'>(
    this.staffState.roles().includes('report_approver') &&
      !this.staffState.roles().includes('lab_staff')
      ? 'approval'
      : 'intake',
  );
  readonly loading = signal<boolean>(false);
  readonly searchQuery = signal<string>('');
  readonly intakeQueue = signal<StaffReportQueueItem[]>([]);
  readonly approvalQueue = signal<StaffReportQueueItem[]>([]);
  readonly releasedQueue = signal<StaffReportQueueItem[]>([]);
  readonly withdrawnQueue = signal<StaffReportQueueItem[]>([]);

  /** Paid tests a released report left out; null while the server does not know this list yet. */
  readonly leftOut = signal<LeftOutItem[] | null>(null);

  readonly labLinkProblems = signal<LabLinkProblem[]>([]);

  // Dialog state
  readonly uploadDialogVisible = signal<boolean>(false);
  readonly selectedIntakeItem = signal<StaffReportQueueItem | null>(null);
  readonly missingTests = signal<string[]>([]);

  readonly previewModalVisible = signal<boolean>(false);
  readonly selectedApprovalItem = signal<StaffReportQueueItem | null>(null);

  readonly withdrawDialogVisible = signal<boolean>(false);
  readonly withdrawingItem = signal<StaffReportQueueItem | null>(null);

  async ngOnInit(): Promise<void> {
    await this.loadQueues();
  }

  async loadQueues(): Promise<void> {
    this.loading.set(true);
    // On its own, so that the queues still show when this fails (pathologist is read-only without lab-link).
    const labLink = this.canIntake() ? this.loadLabLink() : Promise.resolve();
    const leftOut = this.loadLeftOut();
    try {
      const [intake, approval, released, withdrawn] = await Promise.all([
        this.reportsService.getQueues('intake'),
        this.reportsService.getQueues('approval'),
        this.reportsService.getQueues('released'),
        this.reportsService.getQueues('withdrawn'),
      ]);
      this.intakeQueue.set(intake);
      this.approvalQueue.set(approval);
      this.releasedQueue.set(released);
      this.withdrawnQueue.set(withdrawn);
    } catch {
      this.messageService.add({
        severity: 'error',
        summary: 'Error',
        detail: 'Failed to load report queues',
      });
    } finally {
      await Promise.all([labLink, leftOut]);
      this.loading.set(false);
    }
  }

  private async loadLeftOut(): Promise<void> {
    try {
      this.leftOut.set(await this.reportsService.getLeftOut());
    } catch (err: unknown) {
      // An older server does not have this list: the tab stays hidden.
      if ((err as { status?: number } | null)?.status === 404) return;
      this.messageService.add({
        severity: 'error',
        summary: 'Error',
        detail: 'Failed to load the paid tests that have no report',
      });
    }
  }

  private async loadLabLink(): Promise<void> {
    try {
      this.labLinkProblems.set((await this.reportsService.getLabLink()).problems);
    } catch {
      this.messageService.add({
        severity: 'error',
        summary: 'Error',
        detail: 'Failed to check the link with OpenLIMS',
      });
    }
  }

  selectTab(tab: 'intake' | 'approval' | 'left_out' | 'released' | 'withdrawn'): void {
    this.activeTab.set(tab);
  }

  filterQueue(items: StaffReportQueueItem[]): StaffReportQueueItem[] {
    const q = this.searchQuery().trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.booking_ref.toLowerCase().includes(q) ||
        item.patient_name.toLowerCase().includes(q) ||
        item.patient_code.toLowerCase().includes(q) ||
        (item.reg_no ?? '').toLowerCase().includes(q) ||
        item.test_names.some((t) => t.toLowerCase().includes(q)),
    );
  }

  get canWithdrawReport(): boolean {
    return this.staffState.hasRole('report_approver') || this.staffState.hasRole('super_admin');
  }

  openAddReport(item: StaffReportQueueItem): void {
    this.missingTests.set([]);
    this.selectedIntakeItem.set(item);
    this.uploadDialogVisible.set(true);
  }

  /** Adds the report of the tests that the released one left out. */
  openAddMissingReport({ item, patient }: { item: LeftOutItem; patient: LeftOutPatient }): void {
    const tests = patient.tests.map((test) => test.name);
    this.missingTests.set(tests);
    this.selectedIntakeItem.set({
      order_id: item.order_id,
      booking_ref: item.booking_ref,
      status: item.status,
      patient_id: patient.patient_id,
      patient_name: patient.name,
      patient_code: patient.patient_code,
      test_names: tests,
    });
    this.uploadDialogVisible.set(true);
  }

  filterLeftOut(items: LeftOutItem[]): LeftOutItem[] {
    const q = this.searchQuery().trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.booking_ref.toLowerCase().includes(q) ||
        item.patients.some(
          (patient) =>
            patient.name.toLowerCase().includes(q) ||
            patient.patient_code.toLowerCase().includes(q) ||
            patient.tests.some((test) => test.name.toLowerCase().includes(q)),
        ),
    );
  }

  onFinishedWithoutTests(bookingRef: string): void {
    this.messageService.add({
      severity: 'success',
      summary: 'Booking finished',
      detail: `${bookingRef} is closed. The reason is kept in the audit log.`,
    });
    this.loadQueues();
  }

  openPreview(item: StaffReportQueueItem): void {
    this.selectedApprovalItem.set(item);
    this.previewModalVisible.set(true);
  }

  openWithdraw(item: StaffReportQueueItem): void {
    this.withdrawingItem.set(item);
    this.withdrawDialogVisible.set(true);
  }

  onReportIntakeSuccess(res?: AddReportResult): void {
    this.uploadDialogVisible.set(false);
    this.selectedIntakeItem.set(null);
    if (res?.kind === 'report_added') {
      this.messageService.add({
        severity: 'success',
        summary: 'Report Added',
        detail: `Report draft version ${res.version} created.`,
      });
    } else if (res?.kind === 'report_unchanged') {
      this.messageService.add({
        severity: 'info',
        summary: 'Report Unchanged',
        detail: `Identical report already on file (v${res.version}).`,
      });
    }
    this.loadQueues();
  }

  onReleaseSuccess(res?: StaffReportReleased): void {
    this.previewModalVisible.set(false);
    this.selectedApprovalItem.set(null);
    this.messageService.add({
      severity: 'success',
      summary: 'Report Released',
      detail: 'Diagnostic report released and customer notified.',
    });
    if (res?.tests_without_report?.length) {
      this.messageService.add({
        severity: 'warn',
        summary: 'A paid test has no report yet',
        detail: `${res.tests_without_report.join(', ')}. The booking stays open until it has one: see "Paid, no report".`,
      });
    }
    this.loadQueues();
  }

  onWithdrawSuccess(): void {
    this.withdrawDialogVisible.set(false);
    this.withdrawingItem.set(null);
    this.messageService.add({
      severity: 'success',
      summary: 'Report Withdrawn',
      detail: 'Diagnostic report version withdrawn.',
    });
    this.loadQueues();
  }

  isUploader(item: StaffReportQueueItem): boolean {
    const curUserId = this.staffState.currentUser()?.user_id;
    return !!(curUserId && item.uploaded_by_user_id && curUserId === item.uploaded_by_user_id);
  }

  isSigner(item: StaffReportQueueItem): boolean {
    const curUserId = this.staffState.currentUser()?.user_id;
    return !!(curUserId && item.source === 'lab' && item.signed_by_user_ids?.includes(curUserId));
  }

  canIntake(): boolean {
    return this.staffState.hasRole('lab_staff', 'report_approver', 'super_admin');
  }

  canRelease(): boolean {
    return this.staffState.hasRole('report_approver', 'super_admin');
  }

  canWithdraw(): boolean {
    return this.staffState.hasRole('report_approver', 'super_admin');
  }
}
