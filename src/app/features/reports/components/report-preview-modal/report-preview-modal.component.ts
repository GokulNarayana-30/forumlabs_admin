import { UiDialogComponent } from '../../../../shared/ui/ui-dialog.component';
import { UiButtonComponent } from '../../../../shared/ui/ui-button.component';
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
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import {
  ReportsService,
  StaffReportQueueItem,
  StaffReportReleased,
  reportNumberText,
} from '../../services/reports.service';
import { StaffStateService } from '../../../../core/state/staff-state.service';
import { errorText } from '../../../../core/api/error-text';

@Component({
  selector: 'app-report-preview-modal',
  standalone: true,
  imports: [CommonModule, FormsModule, UiDialogComponent, UiButtonComponent],
  templateUrl: './report-preview-modal.component.html',
})
export class ReportPreviewModalComponent implements OnChanges {
  private readonly reportsService = inject(ReportsService);
  readonly staffState = inject(StaffStateService);
  readonly reportNumber = reportNumberText;
  private readonly sanitizer = inject(DomSanitizer);

  @Input() visible = false;
  @Input() item: StaffReportQueueItem | null = null;

  @Output() visibleChange = new EventEmitter<boolean>();
  @Output() releaseSuccess = new EventEmitter<StaffReportReleased>();
  @Output() withdrawRequested = new EventEmitter<StaffReportQueueItem>();

  readonly loading = signal<boolean>(false);
  readonly releasing = signal<boolean>(false);
  /** Release waits for a second, explicit click (WR-22). */
  readonly confirmingRelease = signal<boolean>(false);
  readonly previewUrl = signal<string | null>(null);
  readonly originalPreviewUrl = signal<string | null>(null);
  readonly letterheadMinScalePct = signal<number | null>(null);
  readonly requiresMatchConfirmation = signal<boolean>(false);
  readonly matchConfirmed = signal<boolean>(false);
  readonly expiresAt = signal<string | null>(null);
  readonly errorMessage = signal<string>('');

  readonly safePreviewUrl = computed<SafeResourceUrl | null>(() => {
    const url = this.previewUrl();
    return url ? this.sanitizer.bypassSecurityTrustResourceUrl(url) : null;
  });

  readonly safeOriginalPreviewUrl = computed<SafeResourceUrl | null>(() => {
    const url = this.originalPreviewUrl();
    return url ? this.sanitizer.bypassSecurityTrustResourceUrl(url) : null;
  });

  readonly hasUnconfirmedPartnerMatch = computed(
    () => this.requiresMatchConfirmation() && !this.matchConfirmed(),
  );

  readonly canWithdraw = computed(
    () => this.staffState.hasRole('report_approver') || this.staffState.hasRole('super_admin'),
  );

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['visible'] || changes['item']) {
      this.confirmingRelease.set(false);
      this.matchConfirmed.set(false);
    }
    if (changes['visible']?.currentValue && this.item) {
      this.loadPreview();
    }
  }

  async loadPreview(): Promise<void> {
    if (!this.item?.report_id || this.item.version === undefined) {
      return;
    }

    this.loading.set(true);
    this.errorMessage.set('');
    this.previewUrl.set(null);
    this.originalPreviewUrl.set(null);
    this.letterheadMinScalePct.set(null);
    this.requiresMatchConfirmation.set(false);
    this.matchConfirmed.set(false);

    try {
      const link = await this.reportsService.getPreviewLink(this.item.report_id, this.item.version);
      this.previewUrl.set(link.source);
      this.originalPreviewUrl.set(link.original_source ?? null);
      this.letterheadMinScalePct.set(link.letterhead_min_scale_pct ?? null);
      this.requiresMatchConfirmation.set(
        Boolean(link.requires_match_confirmation || link.original_source),
      );
      this.expiresAt.set(link.expires_at);
    } catch (err: unknown) {
      this.errorMessage.set(errorText(err, 'Failed to load preview link'));
    } finally {
      this.loading.set(false);
    }
  }

  isUploader(): boolean {
    const curUserId = this.staffState.currentUser()?.user_id;
    return !!(
      curUserId &&
      this.item?.uploaded_by_user_id &&
      curUserId === this.item.uploaded_by_user_id
    );
  }

  isSigner(): boolean {
    const curUserId = this.staffState.currentUser()?.user_id;
    return !!(
      curUserId &&
      this.item?.source === 'lab' &&
      this.item.signed_by_user_ids?.includes(curUserId)
    );
  }

  canRelease(): boolean {
    if (this.isUploader() || this.isSigner()) {
      return false;
    }
    return this.staffState.hasRole('report_approver', 'super_admin');
  }

  releaseTooltip(): string {
    if (this.isUploader()) {
      return 'A different approver must release this report (two-person rule)';
    }
    if (this.isSigner()) {
      return 'You signed test results included in this report. A different approver must release it.';
    }
    if (this.hasUnconfirmedPartnerMatch()) {
      return 'Tick "Patient name, tests and signature match" after comparing both PDFs before releasing.';
    }
    return '';
  }

  async release(): Promise<void> {
    if (
      !this.canRelease() ||
      this.hasUnconfirmedPartnerMatch() ||
      !this.item?.report_id ||
      this.item.version === undefined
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

    try {
      const res = this.requiresMatchConfirmation()
        ? await this.reportsService.releaseReport(this.item.report_id, this.item.version, {
            match_confirmed: true,
          })
        : await this.reportsService.releaseReport(this.item.report_id, this.item.version);

      if (res.kind === 'report_released') {
        this.releaseSuccess.emit(res);
        this.close();
      } else {
        this.errorMessage.set(`Release refused: ${res.reason}`);
      }
    } catch (err: unknown) {
      this.errorMessage.set(errorText(err, 'Failed to release report'));
    } finally {
      this.releasing.set(false);
    }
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
    this.confirmingRelease.set(false);
    this.previewUrl.set(null);
    this.originalPreviewUrl.set(null);
    this.letterheadMinScalePct.set(null);
    this.requiresMatchConfirmation.set(false);
    this.matchConfirmed.set(false);
    this.expiresAt.set(null);
    this.errorMessage.set('');
    this.releasing.set(false);
    this.loading.set(false);
  }
}
