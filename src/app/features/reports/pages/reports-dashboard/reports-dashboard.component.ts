import {
  ToastService,
  UI_TABLE_STYLES,
  UiButtonComponent,
  UiCardComponent,
  UiPatientCellComponent,
  UiStatusBadgeComponent,
} from '../../../../shared/ui';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  LabLinkProblem,
  LeftOutItem,
  LeftOutPatient,
  ReportStage,
  ReportsService,
  StaffReportQueueItem,
  StaffReportReleased,
  AddReportResult,
  reportNumberText,
} from '../../services/reports.service';
import { DeliveryLine, deliveryLines, emailedCopy } from '../../services/message-delivery';
import { StaffStateService } from '../../../../core/state/staff-state.service';
import { LeftOutTestsComponent } from '../../components/left-out-tests/left-out-tests.component';
import { LabLinkProblemsComponent } from '../../components/lab-link-problems/lab-link-problems.component';
import { ReportUploadDialogComponent } from '../../components/report-upload-dialog/report-upload-dialog.component';
import { ReportPreviewModalComponent } from '../../components/report-preview-modal/report-preview-modal.component';
import { ReportWithdrawDialogComponent } from '../../components/report-withdraw-dialog/report-withdraw-dialog.component';

const STAGES: readonly ReportStage[] = ['intake', 'approval', 'released', 'withdrawn'];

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
    LabLinkProblemsComponent,
    LeftOutTestsComponent,
    ReportUploadDialogComponent,
    ReportPreviewModalComponent,
    ReportWithdrawDialogComponent,
  ],
  host: { class: 'block h-full' },
  templateUrl: './reports-dashboard.component.html',
})
export class ReportsDashboardComponent implements OnInit, OnDestroy {
  private readonly reportsService = inject(ReportsService);
  readonly staffState = inject(StaffStateService);
  private readonly messageService = inject(ToastService);
  readonly tableStyles = UI_TABLE_STYLES;
  readonly reportNumber = reportNumberText;
  readonly deliveryLines = deliveryLines;
  readonly noMatch = 'No report matches your search.';

  quietText(lines: readonly DeliveryLine[]): string {
    return lines
      .filter((line) => line.tone !== 'problem')
      .map((line) => line.text)
      .join(' · ');
  }

  problemLines(lines: readonly DeliveryLine[]): DeliveryLine[] {
    return lines.filter((line) => line.tone === 'problem');
  }

  testText(item: StaffReportQueueItem): string {
    return (
      item.test_names
        .map((name) => name.trim())
        .filter(Boolean)
        .join(', ') || '—'
    );
  }

  /** Approvers start on what waits for them; whoever adds reports starts on what is missing. */
  readonly activeTab = signal<ReportStage | 'left_out'>(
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
  private readonly queues = {
    intake: this.intakeQueue,
    approval: this.approvalQueue,
    released: this.releasedQueue,
    withdrawn: this.withdrawnQueue,
  };
  /** How many rows the whole list has on the server, and where its next page starts (null: all rows are here). */
  readonly totals = signal<Record<ReportStage, number>>({
    intake: 0,
    approval: 0,
    released: 0,
    withdrawn: 0,
  });
  private readonly nextPage = signal<Record<ReportStage, string | null>>({
    intake: null,
    approval: null,
    released: null,
    withdrawn: null,
  });
  /** The list on the screen has more rows on the server than are shown. */
  readonly more = computed(() => {
    const tab = this.activeTab();
    if (tab === 'left_out' || this.loading() || this.nextPage()[tab] === null) return null;
    return { shown: this.queues[tab]().length, total: this.totals()[tab] };
  });
  readonly loadingMore = signal(false);
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  /** Counts the loads, so that a slow answer to an earlier search is not shown. */
  private load = 0;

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

  ngOnDestroy(): void {
    if (this.searchTimer !== null) clearTimeout(this.searchTimer);
  }

  /** Reads everything again. The lists stay as long as the person had made them with "Load more". */
  async loadQueues(): Promise<void> {
    // On its own, so that the queues still show when this fails (pathologist is read-only without lab-link).
    const labLink = this.canIntake() ? this.loadLabLink() : Promise.resolve();
    await Promise.all([this.loadLists(true), labLink, this.loadLeftOut()]);
  }

  /** The server searches the whole list: a page here holds only its first rows. */
  onSearch(value: string): void {
    this.searchQuery.set(value);
    if (this.searchTimer !== null) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.searchTimer = null;
      void this.loadLists(false);
    }, 300);
  }

  private async loadLists(keepLength: boolean): Promise<void> {
    const load = ++this.load;
    this.loading.set(true);
    try {
      const search = this.searchQuery().trim();
      const lists = await Promise.all(
        STAGES.map(async (stage) => {
          const wanted = keepLength ? this.queues[stage]().length : 0;
          let page = await this.reportsService.getQueuePage(stage, { search });
          const items = [...page.items];
          while (page.next_cursor && items.length < wanted) {
            page = await this.reportsService.getQueuePage(stage, {
              search,
              cursor: page.next_cursor,
            });
            items.push(...page.items);
          }
          return { stage, items, total: page.total, next: page.next_cursor };
        }),
      );
      if (load !== this.load) return;
      for (const { stage, items, total, next } of lists) this.show(stage, items, total, next);
    } catch {
      if (load !== this.load) return;
      this.messageService.add({
        severity: 'error',
        summary: 'Error',
        detail: 'Failed to load report queues',
      });
    } finally {
      if (load === this.load) this.loading.set(false);
    }
  }

  private show(
    stage: ReportStage,
    items: StaffReportQueueItem[],
    total: number,
    next: string | null,
  ): void {
    this.queues[stage].set(items);
    this.totals.update((totals) => ({ ...totals, [stage]: total }));
    this.nextPage.update((pages) => ({ ...pages, [stage]: next }));
  }

  async loadMore(): Promise<void> {
    const stage = this.activeTab();
    if (stage === 'left_out' || this.loading() || this.loadingMore()) return;
    const cursor = this.nextPage()[stage];
    if (!cursor) return;
    const load = this.load;
    this.loadingMore.set(true);
    try {
      const search = this.searchQuery().trim();
      const page = await this.reportsService.getQueuePage(stage, { search, cursor });
      // The lists were read again in the meantime: this page belongs to the old ones.
      if (load !== this.load) return;
      this.show(stage, [...this.queues[stage](), ...page.items], page.total, page.next_cursor);
    } catch {
      this.messageService.add({
        severity: 'error',
        summary: 'Error',
        detail: 'Failed to load more reports',
      });
    } finally {
      this.loadingMore.set(false);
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

  selectTab(tab: ReportStage | 'left_out'): void {
    this.activeTab.set(tab);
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
    // A slow answer can arrive when the approver already reads the next report: that window stays open.
    const open = this.selectedApprovalItem();
    if (!res || (open?.report_id === res.report_id && open?.version === res.version)) {
      this.previewModalVisible.set(false);
      this.selectedApprovalItem.set(null);
    }
    this.messageService.add({
      severity: 'success',
      summary: 'Report Released',
      detail:
        'The customer can open it now. The Released list shows what became of the email, SMS and app notice.',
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

  /** The window of this report is gone, so the failure is shown on the page. */
  onReleaseFailed({ item, message }: { item: StaffReportQueueItem; message: string }): void {
    this.messageService.add({
      severity: 'error',
      summary: `Not released: ${item.booking_ref}, version ${item.version}`,
      detail: message,
    });
    this.loadQueues();
  }

  async onWithdrawSuccess(): Promise<void> {
    const item = this.withdrawingItem();
    this.withdrawDialogVisible.set(false);
    this.withdrawingItem.set(null);
    this.messageService.add({
      severity: 'success',
      summary: 'Report Withdrawn',
      detail: 'The Withdrawn list shows whether the customer was told.',
    });
    await this.loadQueues();
    // Asked after the withdrawal: the email can have left while the window was open, and now none can leave any more.
    const now = this.withdrawnQueue().find(
      (row) => row.report_id === item?.report_id && row.version === item?.version,
    );
    const copy = emailedCopy(now?.deliveries);
    if (!now || !copy) return;
    this.messageService.add({
      severity: 'warn',
      summary: 'Call the customer',
      detail: copy.certain
        ? `${now.booking_ref}, version ${now.version} was already emailed as a PDF. The customer keeps that copy.`
        : `${now.booking_ref}, version ${now.version} may already have been emailed as a PDF. The customer would keep that copy.`,
    });
  }

  isUploader(item: StaffReportQueueItem): boolean {
    const curUserId = this.staffState.currentUser()?.user_id;
    // The pathologist who signs a report of our lab module may release it.
    return !!(curUserId && item.source !== 'lab' && curUserId === item.uploaded_by_user_id);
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
