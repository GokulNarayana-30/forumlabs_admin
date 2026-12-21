import { UiDialogComponent } from '../../../../shared/ui/ui-dialog.component';
import { UiButtonComponent } from '../../../../shared/ui/ui-button.component';
import { PdfPagesComponent, PdfSource } from '../../../../shared/pdf/pdf-pages.component';
import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  ReportsService,
  StaffReportQueueItem,
  StaffReportReleased,
  reportNumberText,
} from '../../services/reports.service';
import { StaffStateService } from '../../../../core/state/staff-state.service';
import { errorText } from '../../../../core/api/error-text';

/** Which PDF this is: one version of one report. */
function reportKey(
  item: Pick<StaffReportQueueItem, 'report_id' | 'version'> | null,
): string | null {
  return item?.report_id && item.version !== undefined ? `${item.report_id}:${item.version}` : null;
}

@Component({
  selector: 'app-report-preview-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, UiDialogComponent, UiButtonComponent, PdfPagesComponent],
  templateUrl: './report-preview-modal.component.html',
})
export class ReportPreviewModalComponent implements OnChanges {
  private readonly reportsService = inject(ReportsService);
  readonly staffState = inject(StaffStateService);
  readonly reportNumber = reportNumberText;

  @Input() visible = false;
  @Input() item: StaffReportQueueItem | null = null;

  @Output() visibleChange = new EventEmitter<boolean>();
  @Output() releaseSuccess = new EventEmitter<StaffReportReleased>();
  /** A release that failed after its window was closed or moved on to another report. */
  @Output() releaseFailed = new EventEmitter<{ item: StaffReportQueueItem; message: string }>();
  @Output() withdrawRequested = new EventEmitter<StaffReportQueueItem>();

  /**
   * Goes up whenever the window closes, opens or shows another report. An answer that belongs to an
   * older number is ignored: the PDF on the screen must be the one that Release sends (audit R1).
   */
  private session = 0;
  /** The report and version that the links below belong to, or null while there are none. */
  private readonly linkKey = signal<string | null>(null);
  /** The PDFs of this session whose pages are all on the screen. A link alone proves nothing. */
  private readonly drawn = signal<readonly PdfSource[]>([]);

  readonly loading = signal<boolean>(false);
  readonly releasing = signal<boolean>(false);
  /** Release waits for a second, explicit click (WR-22). */
  readonly confirmingRelease = signal<boolean>(false);
  /** The PDF that the customer gets, and the uploaded original when that is another file. */
  readonly customerPdf = signal<PdfSource | null>(null);
  readonly originalPdf = signal<PdfSource | null>(null);
  readonly previewUrl = computed(() => this.customerPdf()?.url ?? null);
  readonly originalPreviewUrl = computed(() => this.originalPdf()?.url ?? null);
  readonly letterheadMinScalePct = signal<number | null>(null);
  readonly requiresMatchConfirmation = signal<boolean>(false);
  readonly matchConfirmed = signal<boolean>(false);
  readonly expiresAt = signal<string | null>(null);
  readonly errorMessage = signal<string>('');

  readonly hasUnconfirmedPartnerMatch = computed(
    () => this.requiresMatchConfirmation() && !this.matchConfirmed(),
  );

  readonly canWithdraw = computed(
    () => this.staffState.hasRole('report_approver') || this.staffState.hasRole('super_admin'),
  );

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['visible'] && !changes['item']) return;
    this.reset();
    if (this.visible && this.item) void this.loadPreview();
  }

  async loadPreview(): Promise<void> {
    const item = this.item;
    if (!item?.report_id || item.version === undefined) return;

    this.reset();
    const session = this.session;
    this.loading.set(true);

    try {
      const link = await this.reportsService.getPreviewLink(item.report_id, item.version);
      if (session !== this.session) return;
      if (link.version !== item.version) {
        this.errorMessage.set(
          'The server answered with another version of this report. Close this window and refresh the list.',
        );
        return;
      }
      this.customerPdf.set({ url: link.source });
      this.originalPdf.set(link.original_source ? { url: link.original_source } : null);
      this.letterheadMinScalePct.set(link.letterhead_min_scale_pct ?? null);
      this.requiresMatchConfirmation.set(
        Boolean(link.requires_match_confirmation || link.original_source),
      );
      this.expiresAt.set(link.expires_at);
      // A report on Forum letterhead needs both PDFs for comparison.
      if (link.requires_match_confirmation && !link.original_source) {
        this.errorMessage.set('The original PDF did not load. Load the preview again.');
        return;
      }
      this.linkKey.set(reportKey(item));
    } catch (err: unknown) {
      if (session !== this.session) return;
      this.errorMessage.set(errorText(err, 'Failed to load preview link'));
    } finally {
      if (session === this.session) this.loading.set(false);
    }
  }

  /** All pages of a PDF are on the screen. One that was replaced or closed meanwhile does not count. */
  onPdfShown(source: PdfSource): void {
    if (this.isCurrent(source)) this.drawn.update((drawn) => [...drawn, source]);
  }

  onPdfFailed(failure: { source: PdfSource; message: string }): void {
    if (this.isCurrent(failure.source)) this.errorMessage.set(failure.message);
  }

  private isCurrent(source: PdfSource): boolean {
    return source === this.customerPdf() || source === this.originalPdf();
  }

  /**
   * The report and version that Release would send is on the screen, every page of it, and so is the
   * uploaded original when the approver must compare the two.
   */
  previewReady(): boolean {
    const customer = this.customerPdf();
    const original = this.originalPdf();
    return (
      !this.loading() &&
      this.linkKey() !== null &&
      this.linkKey() === reportKey(this.item) &&
      customer !== null &&
      this.drawn().includes(customer) &&
      (original === null || this.drawn().includes(original))
    );
  }

  /** Added this file, so someone else must release it. Reports of our lab module follow isSigner(). */
  isUploader(): boolean {
    const curUserId = this.staffState.currentUser()?.user_id;
    return !!(
      curUserId &&
      this.item?.source !== 'lab' &&
      this.item?.uploaded_by_user_id &&
      curUserId === this.item.uploaded_by_user_id
    );
  }

  /** May release: nobody can sign results that they typed, so two people have seen the report. */
  isSigner(): boolean {
    const curUserId = this.staffState.currentUser()?.user_id;
    return !!(
      curUserId &&
      this.item?.source === 'lab' &&
      this.item.signed_by_user_ids?.includes(curUserId)
    );
  }

  canRelease(): boolean {
    if (this.isUploader()) {
      return false;
    }
    return this.staffState.hasRole('report_approver', 'super_admin');
  }

  releaseTooltip(): string {
    if (this.isUploader()) {
      return 'A different approver must release this report (two-person rule)';
    }
    if (!this.previewReady()) {
      return 'The PDF of this report must be on the screen before you can release it.';
    }
    if (this.hasUnconfirmedPartnerMatch()) {
      return 'Tick "Patient name, tests and signature match" after comparing both PDFs before releasing.';
    }
    return '';
  }

  async release(): Promise<void> {
    const item = this.item;
    if (
      !this.canRelease() ||
      !this.previewReady() ||
      this.hasUnconfirmedPartnerMatch() ||
      this.releasing() ||
      !item?.report_id ||
      item.version === undefined
    ) {
      return;
    }

    // The first call only asks; the Confirm Release button calls again to release (WR-22).
    if (!this.confirmingRelease()) {
      this.confirmingRelease.set(true);
      return;
    }
    this.confirmingRelease.set(false);
    this.releasing.set(true);
    this.errorMessage.set('');
    const session = this.session;

    try {
      const res = this.requiresMatchConfirmation()
        ? await this.reportsService.releaseReport(item.report_id, item.version, {
            match_confirmed: true,
          })
        : await this.reportsService.releaseReport(item.report_id, item.version);

      if (res.kind === 'report_released') {
        this.releaseSuccess.emit(res);
        // The window may show another report by now: that one stays open.
        if (session === this.session) this.close();
      } else {
        this.showReleaseError(session, item, `Release refused: ${res.reason}`);
      }
    } catch (err: unknown) {
      this.showReleaseError(session, item, errorText(err, 'Failed to release report'));
    } finally {
      if (session === this.session) this.releasing.set(false);
    }
  }

  private showReleaseError(session: number, item: StaffReportQueueItem, message: string): void {
    if (session === this.session) this.errorMessage.set(message);
    else this.releaseFailed.emit({ item, message });
  }

  requestWithdraw(): void {
    if (this.item) {
      this.withdrawRequested.emit(this.item);
      this.close();
    }
  }

  close(): void {
    this.visible = false;
    this.visibleChange.emit(false);
    this.reset();
  }

  /** Nothing on the screen, and nothing that is still running may write to it. */
  private reset(): void {
    this.session++;
    this.linkKey.set(null);
    this.drawn.set([]);
    this.confirmingRelease.set(false);
    this.customerPdf.set(null);
    this.originalPdf.set(null);
    this.letterheadMinScalePct.set(null);
    this.requiresMatchConfirmation.set(false);
    this.matchConfirmed.set(false);
    this.expiresAt.set(null);
    this.errorMessage.set('');
    this.releasing.set(false);
    this.loading.set(false);
  }
}
