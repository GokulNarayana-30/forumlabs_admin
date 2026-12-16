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
  ReportsService,
  StaffReportQueueItem,
  AddReportResult,
} from '../../services/reports.service';
import { StaffStateService } from '../../../../core/state/staff-state.service';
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

  readonly activeTab = signal<'intake' | 'approval' | 'released' | 'withdrawn'>('intake');
  readonly loading = signal<boolean>(false);
  readonly searchQuery = signal<string>('');
  readonly intakeQueue = signal<StaffReportQueueItem[]>([]);
  readonly approvalQueue = signal<StaffReportQueueItem[]>([]);
  readonly releasedQueue = signal<StaffReportQueueItem[]>([]);
  readonly withdrawnQueue = signal<StaffReportQueueItem[]>([]);

  readonly labLinkProblems = signal<LabLinkProblem[]>([]);

  // Dialog state
  readonly uploadDialogVisible = signal<boolean>(false);
  readonly selectedIntakeItem = signal<StaffReportQueueItem | null>(null);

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
      await labLink;
      this.loading.set(false);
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

  selectTab(tab: 'intake' | 'approval' | 'released' | 'withdrawn'): void {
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
    this.selectedIntakeItem.set(item);
    this.uploadDialogVisible.set(true);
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

  onReleaseSuccess(): void {
    this.previewModalVisible.set(false);
    this.selectedApprovalItem.set(null);
    this.messageService.add({
      severity: 'success',
      summary: 'Report Released',
      detail: 'Diagnostic report released and customer notified.',
    });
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
