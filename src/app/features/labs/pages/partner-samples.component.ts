import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { errorText } from '../../../core/api/error-text';
import { formatIstDate } from '../../../shared/utils/ist-date';
import { UiButtonComponent } from '../../../shared/ui/ui-button.component';
import { UiCardComponent } from '../../../shared/ui/ui-card.component';
import { UiDialogComponent } from '../../../shared/ui/ui-dialog.component';
import {
  REJECTION_OPTIONS,
  type RejectionReasonOption,
} from '../../samples/sample-reject-modal.component';
import type { SampleRejectionReasonCode } from '../../samples/samples.service';
import { SAMPLE_CHANGED_TEXT } from '../../reports/services/reports.service';
import {
  PartnerSamplesService,
  type PartnerSampleItem,
  type PartnerSampleStage,
} from '../services/partner-samples.service';

const MAX_REPORT_FILE_SIZE = 10_485_760;
const REG_NO_REGEX = /^[A-Za-z0-9/_ .-]{1,32}$/;

@Component({
  selector: 'app-partner-samples',
  standalone: true,
  imports: [CommonModule, FormsModule, UiCardComponent, UiButtonComponent, UiDialogComponent],
  template: `
    <div class="admin-page space-y-6">
      <div
        class="admin-page-header flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
      >
        <div>
          <h1 class="text-2xl font-bold tracking-tight text-surface-900">Samples & Reports</h1>
          <p class="text-xs text-surface-500 mt-1">
            Receive or reject assigned samples for your lab and upload diagnostic PDF drafts for
            Forum review.
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <input
            type="text"
            data-testid="partner-samples-search"
            [ngModel]="searchQuery()"
            (ngModelChange)="searchQuery.set($event)"
            (keydown.enter)="refreshList()"
            placeholder="Booking ref, patient, tube..."
            class="h-10 px-3 rounded-xl border border-surface-300 bg-surface-0 text-sm text-surface-900 w-60"
          />
          <ui-button
            label="Search"
            icon="pi pi-search"
            severity="secondary"
            [outlined]="true"
            (onClick)="refreshList()"
          />
          <ui-button
            label="Refresh"
            icon="pi pi-refresh"
            [loading]="loading()"
            [outlined]="true"
            severity="secondary"
            (onClick)="refreshList()"
          />
        </div>
      </div>

      <!-- Tabs -->
      <div class="flex border-b border-surface-200 gap-6">
        <button
          type="button"
          data-testid="partner-tab-expected"
          (click)="switchStage('expected')"
          class="pb-3 px-1 text-sm font-medium border-b-2 transition-colors cursor-pointer"
          [class.border-primary-600]="stage() === 'expected'"
          [class.text-primary-700]="stage() === 'expected'"
          [class.border-transparent]="stage() !== 'expected'"
          [class.text-surface-600]="stage() !== 'expected'"
        >
          Expected samples
        </button>
        <button
          type="button"
          data-testid="partner-tab-received"
          (click)="switchStage('received')"
          class="pb-3 px-1 text-sm font-medium border-b-2 transition-colors cursor-pointer"
          [class.border-primary-600]="stage() === 'received'"
          [class.text-primary-700]="stage() === 'received'"
          [class.border-transparent]="stage() !== 'received'"
          [class.text-surface-600]="stage() !== 'received'"
        >
          Received samples
        </button>
      </div>

      @if (bannerMessage()) {
        <div
          class="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900"
        >
          {{ bannerMessage() }}
        </div>
      }

      @if (errorMessage()) {
        <div
          class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
        >
          {{ errorMessage() }}
        </div>
      }

      <ui-card>
        @if (loading() && items().length === 0) {
          <div class="p-8 text-center text-sm text-surface-500">Loading samples...</div>
        } @else if (items().length === 0) {
          <div class="p-8 text-center text-sm text-surface-500" data-testid="partner-empty-state">
            @if (stage() === 'expected') {
              No expected samples assigned to your lab match your filter.
            } @else {
              No received samples found for your lab.
            }
          </div>
        } @else {
          <div class="overflow-x-auto">
            <table class="admin-phone-cards w-full border-collapse text-left text-xs">
              <thead>
                <tr
                  class="border-b border-surface-200 bg-surface-50 text-[11px] uppercase tracking-wider text-surface-500"
                >
                  <th class="py-3 px-4">Booking</th>
                  <th class="py-3 px-4">Patient</th>
                  <th class="py-3 px-4">Tube & Barcode</th>
                  <th class="py-3 px-4">Tests</th>
                  <th class="py-3 px-4">Status</th>
                  <th class="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-surface-200">
                @for (item of items(); track item.tube_id) {
                  <tr class="hover:bg-surface-50/60" data-testid="partner-sample-row">
                    <td data-label="Booking" class="py-3 px-4 align-top">
                      <div class="font-mono font-semibold text-surface-900">
                        {{ item.booking_ref }}
                      </div>
                      @if (item.attempt >= 2) {
                        <span
                          class="mt-1 inline-flex items-center px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-medium"
                        >
                          Attempt {{ item.attempt }}
                        </span>
                      }
                    </td>

                    <td data-label="Patient" class="py-3 px-4 align-top">
                      <div class="font-semibold text-surface-900">{{ item.patient_name }}</div>
                      <div class="text-surface-600 mt-0.5">
                        <span>{{ item.patient_age }}</span>
                        @if (item.patient_gender) {
                          <span> · {{ formatGender(item.patient_gender) }}</span>
                        }
                      </div>
                      <div class="font-mono text-[11px] text-surface-500 mt-0.5">
                        {{ item.patient_code }}
                      </div>
                    </td>

                    <td data-label="Tube &amp; barcode" class="py-3 px-4 align-top">
                      <div class="font-mono font-semibold text-surface-900">
                        {{ item.tube_code }}
                      </div>
                      @if (item.bottle_barcode) {
                        <div class="font-mono text-[11px] text-surface-600 mt-0.5">
                          Barcode: {{ item.bottle_barcode }}
                        </div>
                      }
                    </td>

                    <td data-label="Tests" class="py-3 px-4 align-top">
                      <div class="font-medium text-surface-900">{{ item.test_name || '—' }}</div>
                      @if (item.patient_tests.length > 1) {
                        <div class="text-[11px] text-surface-500 mt-0.5">
                          Patient tests: {{ item.patient_tests.join(', ') }}
                        </div>
                      }
                    </td>

                    <td data-label="Status" class="py-3 px-4 align-top">
                      @if (stage() === 'expected') {
                        <span
                          class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border"
                          [class]="
                            item.can_receive
                              ? 'bg-primary-50 text-primary-800 border-primary-200'
                              : 'bg-surface-100 text-surface-600 border-surface-200'
                          "
                        >
                          {{
                            item.tube_status === 'handed_over'
                              ? 'Handed over'
                              : item.tube_status === 'scanned_at_collection'
                                ? 'Collected (ready)'
                                : 'Awaiting collection'
                          }}
                        </span>
                      } @else {
                        <div class="space-y-1">
                          <span
                            class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border"
                            [class]="
                              item.report_status === 'released'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : item.report_status === 'draft'
                                  ? 'bg-primary-50 text-primary-800 border-primary-200'
                                  : 'bg-amber-50 text-amber-800 border-amber-200'
                            "
                          >
                            @if (item.report_status === 'released') {
                              Released v{{ item.report_version }}
                            } @else if (item.report_status === 'draft') {
                              Draft v{{ item.report_version }} (Pending approval)
                            } @else if (item.all_module_tests) {
                              Received · Enter results in Module
                            } @else {
                              Received · Awaiting PDF
                            }
                          </span>
                          @if (item.received_at) {
                            <div class="text-[11px] text-surface-500">
                              Received: {{ formatTime(item.received_at) }}
                            </div>
                          }
                          @if (item.report_status === 'draft') {
                            <div class="text-[11px] text-surface-500">
                              Released only by a Forum Report approver.
                            </div>
                          }
                        </div>
                      }
                    </td>

                    <td
                      data-label="Actions"
                      class="py-3 px-4 align-top text-right whitespace-nowrap space-x-2"
                    >
                      @if (stage() === 'expected') {
                        @if (item.can_receive) {
                          <ui-button
                            label="Receive"
                            icon="pi pi-check"
                            size="small"
                            data-testid="partner-receive-btn"
                            (onClick)="openReceiveModal(item)"
                          />
                        }
                        @if (item.can_reject) {
                          <ui-button
                            label="Reject"
                            icon="pi pi-times"
                            size="small"
                            severity="danger"
                            [outlined]="true"
                            data-testid="partner-reject-btn"
                            (onClick)="openRejectModal(item)"
                          />
                        }
                      } @else {
                        @if (item.can_upload_report) {
                          <ui-button
                            [label]="item.report_status === 'draft' ? 'Replace PDF' : 'Upload PDF'"
                            icon="pi pi-upload"
                            size="small"
                            data-testid="partner-upload-btn"
                            (onClick)="openUploadModal(item)"
                          />
                        }
                        @if (item.report_id && item.report_version) {
                          <ui-button
                            label="Preview PDF"
                            icon="pi pi-eye"
                            size="small"
                            severity="secondary"
                            [outlined]="true"
                            data-testid="partner-preview-btn"
                            (onClick)="previewPdf(item)"
                          />
                        }
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>

          @if (nextCursor()) {
            <div class="p-4 border-t border-surface-200 flex justify-center">
              <ui-button
                label="Load more"
                severity="secondary"
                [outlined]="true"
                [loading]="loadingMore()"
                (onClick)="loadMore()"
              />
            </div>
          }
        }
      </ui-card>
    </div>

    <!-- Receive Modal -->
    <ui-dialog
      header="Confirm Sample Receipt"
      [visible]="receiveModalVisible()"
      (visibleChange)="receiveModalVisible.set($event)"
    >
      @if (selectedSample(); as sample) {
        <div class="space-y-4 text-xs">
          <div class="rounded-xl bg-surface-50 border border-surface-200 p-3 space-y-1">
            <div>
              <span class="text-surface-500">Booking:</span>
              <strong class="ml-1 font-mono">{{ sample.booking_ref }}</strong>
              <span class="mx-2 text-surface-300">|</span>
              <span class="text-surface-500">Tube:</span>
              <strong class="ml-1 font-mono">{{ sample.tube_code }}</strong>
            </div>
            <div>
              <span class="text-surface-500">Patient:</span>
              <strong class="ml-1">{{ sample.patient_name }}</strong>
              <span class="ml-1 text-surface-600">({{ sample.patient_age }})</span>
            </div>
            <div>
              <span class="text-surface-500">Test:</span>
              <span class="ml-1 font-medium">{{ sample.test_name }}</span>
            </div>
          </div>

          <div class="space-y-1">
            <label for="partnerReceiveNote" class="block font-medium text-surface-700">
              Receipt condition / note *
            </label>
            <input
              id="partnerReceiveNote"
              data-testid="partner-receive-note"
              type="text"
              maxlength="300"
              [ngModel]="receiveReason()"
              (ngModelChange)="receiveReason.set($event)"
              class="w-full rounded-lg border border-surface-300 bg-surface-0 px-3 py-2 text-surface-900"
            />
          </div>

          @if (modalError()) {
            <div class="rounded-lg border border-red-200 bg-red-50 p-2.5 text-red-800">
              {{ modalError() }}
            </div>
          }

          <div class="flex justify-end gap-2 pt-2">
            <ui-button
              label="Cancel"
              severity="secondary"
              [outlined]="true"
              (onClick)="receiveModalVisible.set(false)"
            />
            <ui-button
              label="Confirm Receipt"
              data-testid="partner-confirm-receive"
              [loading]="submitting()"
              [disabled]="submitting() || !receiveReason().trim()"
              (onClick)="submitReceive()"
            />
          </div>
        </div>
      }
    </ui-dialog>

    <!-- Reject Modal -->
    <ui-dialog
      header="Reject Sample"
      [visible]="rejectModalVisible()"
      (visibleChange)="rejectModalVisible.set($event)"
    >
      @if (selectedSample(); as sample) {
        <div class="space-y-4 text-xs">
          <div class="rounded-xl bg-surface-50 border border-surface-200 p-3 space-y-1">
            <div>
              <span class="text-surface-500">Booking:</span>
              <strong class="ml-1 font-mono">{{ sample.booking_ref }}</strong>
              <span class="mx-2 text-surface-300">|</span>
              <span class="text-surface-500">Tube:</span>
              <strong class="ml-1 font-mono">{{ sample.tube_code }}</strong>
            </div>
            <div>
              <span class="text-surface-500">Patient:</span>
              <strong class="ml-1">{{ sample.patient_name }}</strong>
            </div>
          </div>

          <div class="space-y-2">
            <div class="font-medium text-surface-700">Rejection reason *</div>
            @for (opt of rejectionOptions; track opt.code) {
              <label
                class="flex items-center gap-2 rounded-lg border p-2.5 cursor-pointer"
                [class]="
                  rejectReasonCode() === opt.code
                    ? 'border-primary-500 bg-primary-50/40'
                    : 'border-surface-200 bg-surface-0'
                "
              >
                <input
                  type="radio"
                  name="partnerRejectReason"
                  [value]="opt.code"
                  [checked]="rejectReasonCode() === opt.code"
                  (change)="rejectReasonCode.set(opt.code)"
                />
                <span>{{ opt.label }}</span>
              </label>
            }
          </div>

          @if (modalError()) {
            <div class="rounded-lg border border-red-200 bg-red-50 p-2.5 text-red-800">
              {{ modalError() }}
            </div>
          }

          <div class="flex justify-end gap-2 pt-2">
            <ui-button
              label="Cancel"
              severity="secondary"
              [outlined]="true"
              (onClick)="rejectModalVisible.set(false)"
            />
            <ui-button
              label="Reject Sample"
              severity="danger"
              data-testid="partner-confirm-reject"
              [loading]="submitting()"
              [disabled]="submitting()"
              (onClick)="submitReject()"
            />
          </div>
        </div>
      }
    </ui-dialog>

    <!-- Upload Report PDF Modal -->
    <ui-dialog
      header="Upload Diagnostic Report PDF"
      [visible]="uploadModalVisible()"
      (visibleChange)="uploadModalVisible.set($event)"
    >
      @if (selectedSample(); as sample) {
        <div class="space-y-4 text-xs">
          <div class="rounded-xl bg-surface-50 border border-surface-200 p-3 space-y-1">
            <div>
              <span class="text-surface-500">Booking:</span>
              <strong class="ml-1 font-mono">{{ sample.booking_ref }}</strong>
              <span class="mx-2 text-surface-300">|</span>
              <span class="text-surface-500">Patient:</span>
              <strong class="ml-1">{{ sample.patient_name }} ({{ sample.patient_age }})</strong>
            </div>
            <div>
              <span class="text-surface-500">Tests:</span>
              <span class="ml-1">{{ sample.patient_tests.join(', ') || sample.test_name }}</span>
            </div>
          </div>

          <div class="space-y-1">
            <label for="partnerRegNo" class="block font-medium text-surface-700">
              Lab reference / registration no (optional)
            </label>
            <input
              id="partnerRegNo"
              data-testid="partner-reg-no-input"
              type="text"
              maxlength="32"
              placeholder="Defaults to patient code if left blank"
              [ngModel]="uploadRegNo()"
              (ngModelChange)="uploadRegNo.set($event)"
              class="w-full rounded-lg border border-surface-300 bg-surface-0 px-3 py-2 font-mono text-surface-900"
            />
          </div>

          <div class="space-y-1">
            <label for="partnerPdfInput" class="block font-medium text-surface-700">
              Report PDF file (max 10 MB) *
            </label>
            <input
              id="partnerPdfInput"
              data-testid="partner-pdf-input"
              type="file"
              accept="application/pdf,.pdf"
              (change)="onFileSelected($event)"
              class="block w-full text-xs text-surface-700 file:mr-3 file:rounded-lg file:border file:border-surface-300 file:bg-surface-50 file:px-3 file:py-1.5 file:text-xs file:font-medium"
            />
          </div>

          <div
            class="rounded-lg bg-surface-50 border border-surface-200 px-3 py-2 text-[11px] text-surface-600"
          >
            Uploaded reports stay in Draft and are reviewed and released only by a Forum Report
            approver.
          </div>

          @if (modalError()) {
            <div class="rounded-lg border border-red-200 bg-red-50 p-2.5 text-red-800">
              {{ modalError() }}
            </div>
          }

          <div class="flex justify-end gap-2 pt-2">
            <ui-button
              label="Cancel"
              severity="secondary"
              [outlined]="true"
              (onClick)="uploadModalVisible.set(false)"
            />
            <ui-button
              label="Upload Draft PDF"
              data-testid="partner-confirm-upload"
              [loading]="submitting()"
              [disabled]="submitting() || !uploadFile()"
              (onClick)="submitUpload()"
            />
          </div>
        </div>
      }
    </ui-dialog>

    <!-- Dual Preview Modal (Original + Forum Header) -->
    <ui-dialog
      header="Partner & Forum Report Preview"
      [visible]="previewModalVisible()"
      (visibleChange)="closePreviewModal()"
      [style]="{ width: '78rem', maxWidth: '98vw' }"
    >
      <div class="space-y-4 text-xs">
        @if (previewMinScalePct() !== null && previewMinScalePct()! < 75) {
          <div class="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
            Page scaling warning: this partner PDF was scaled to {{ previewMinScalePct() }}% to fit
            inside Forum's letterhead.
          </div>
        }
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div class="rounded-lg border border-surface-200 overflow-hidden bg-surface-50">
            <div
              class="flex items-center justify-between px-3 py-2 bg-surface-100 border-b border-surface-200"
            >
              <span class="font-semibold text-surface-800">Original Uploaded PDF</span>
              @if (previewOriginalUrl()) {
                <a
                  [href]="previewOriginalUrl()!"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="text-primary-700 hover:underline font-medium"
                >
                  Open
                </a>
              }
            </div>
            @if (safePreviewOriginalUrl()) {
              <iframe
                [src]="safePreviewOriginalUrl()!"
                class="w-full h-[26rem] border-0 bg-surface-100"
                title="Partner Original Uploaded PDF"
              ></iframe>
            }
          </div>

          <div class="rounded-lg border border-surface-200 overflow-hidden bg-surface-50">
            <div
              class="flex items-center justify-between px-3 py-2 bg-surface-100 border-b border-surface-200"
            >
              <span class="font-semibold text-surface-800">Forum Header PDF (Customer Copy)</span>
              @if (previewLetterheadUrl()) {
                <a
                  [href]="previewLetterheadUrl()!"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="text-primary-700 hover:underline font-medium"
                >
                  Open
                </a>
              }
            </div>
            @if (safePreviewLetterheadUrl()) {
              <iframe
                [src]="safePreviewLetterheadUrl()!"
                class="w-full h-[26rem] border-0 bg-surface-100"
                title="Forum Letterhead Customer Copy PDF"
              ></iframe>
            }
          </div>
        </div>
        <div class="flex justify-end pt-2">
          <ui-button
            label="Close"
            severity="secondary"
            [outlined]="true"
            (onClick)="closePreviewModal()"
          />
        </div>
      </div>
    </ui-dialog>
  `,
})
export class PartnerSamplesComponent implements OnInit {
  private readonly partnerSamples = inject(PartnerSamplesService);
  private readonly sanitizer = inject(DomSanitizer);

  readonly stage = signal<PartnerSampleStage>('expected');
  readonly searchQuery = signal('');
  readonly items = signal<PartnerSampleItem[]>([]);
  readonly nextCursor = signal<string | null>(null);
  readonly loading = signal(false);
  readonly loadingMore = signal(false);
  readonly errorMessage = signal('');
  readonly bannerMessage = signal('');

  readonly selectedSample = signal<PartnerSampleItem | null>(null);
  readonly receiveModalVisible = signal(false);
  readonly rejectModalVisible = signal(false);
  readonly uploadModalVisible = signal(false);
  readonly receiveReason = signal('Specimen received in lab intact');
  readonly rejectReasonCode = signal<SampleRejectionReasonCode>('not_enough_sample');
  readonly uploadRegNo = signal('');
  readonly uploadFile = signal<File | null>(null);
  readonly submitting = signal(false);
  readonly modalError = signal('');

  readonly previewModalVisible = signal(false);
  readonly previewLetterheadUrl = signal<string | null>(null);
  readonly previewOriginalUrl = signal<string | null>(null);
  readonly previewMinScalePct = signal<number | null>(null);
  readonly safePreviewLetterheadUrl = computed<SafeResourceUrl | null>(() => {
    const url = this.previewLetterheadUrl();
    return url ? this.sanitizer.bypassSecurityTrustResourceUrl(url) : null;
  });
  readonly safePreviewOriginalUrl = computed<SafeResourceUrl | null>(() => {
    const url = this.previewOriginalUrl();
    return url ? this.sanitizer.bypassSecurityTrustResourceUrl(url) : null;
  });

  readonly rejectionOptions: readonly RejectionReasonOption[] = REJECTION_OPTIONS;

  ngOnInit(): void {
    void this.refreshList();
  }

  formatTime(iso: string): string {
    return formatIstDate(iso);
  }

  formatGender(gender: string): string {
    const clean = gender.trim().toLowerCase();
    if (clean === 'male') return 'Male';
    if (clean === 'female') return 'Female';
    if (clean === 'other') return 'Other';
    return gender;
  }

  switchStage(next: PartnerSampleStage): void {
    if (this.stage() === next) return;
    this.stage.set(next);
    this.bannerMessage.set('');
    void this.refreshList();
  }

  async refreshList(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set('');
    try {
      const res = await this.partnerSamples.listSamples({
        stage: this.stage(),
        search: this.searchQuery().trim() || undefined,
      });
      this.items.set(res.items);
      this.nextCursor.set(res.next_cursor);
    } catch (err: unknown) {
      this.errorMessage.set(errorText(err, 'Failed to load partner samples'));
    } finally {
      this.loading.set(false);
    }
  }

  async loadMore(): Promise<void> {
    const cursor = this.nextCursor();
    if (!cursor || this.loadingMore()) return;
    this.loadingMore.set(true);
    this.errorMessage.set('');
    try {
      const res = await this.partnerSamples.listSamples({
        stage: this.stage(),
        search: this.searchQuery().trim() || undefined,
        cursor,
      });
      this.items.update((prev) => [...prev, ...res.items]);
      this.nextCursor.set(res.next_cursor);
    } catch (err: unknown) {
      this.errorMessage.set(errorText(err, 'Failed to load more samples'));
    } finally {
      this.loadingMore.set(false);
    }
  }

  openReceiveModal(item: PartnerSampleItem): void {
    this.selectedSample.set(item);
    this.receiveReason.set('Specimen received in lab intact');
    this.modalError.set('');
    this.receiveModalVisible.set(true);
  }

  openRejectModal(item: PartnerSampleItem): void {
    this.selectedSample.set(item);
    this.rejectReasonCode.set('not_enough_sample');
    this.modalError.set('');
    this.rejectModalVisible.set(true);
  }

  openUploadModal(item: PartnerSampleItem): void {
    this.selectedSample.set(item);
    this.uploadRegNo.set(item.patient_code);
    this.uploadFile.set(null);
    this.modalError.set('');
    this.uploadModalVisible.set(true);
  }

  onFileSelected(event: Event): void {
    this.modalError.set('');
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    if (!file) {
      this.uploadFile.set(null);
      return;
    }
    if (file.size > MAX_REPORT_FILE_SIZE) {
      this.modalError.set('PDF size exceeds the 10 MB limit.');
      this.uploadFile.set(null);
      return;
    }
    this.uploadFile.set(file);
  }

  async submitReceive(): Promise<void> {
    const sample = this.selectedSample();
    const reason = this.receiveReason().trim();
    if (!sample || !reason) return;
    this.submitting.set(true);
    this.modalError.set('');
    try {
      await this.partnerSamples.receiveSample(sample.tube_code, reason);
      this.receiveModalVisible.set(false);
      this.bannerMessage.set(`Tube ${sample.tube_code} marked as received.`);
      await this.refreshList();
    } catch (err: unknown) {
      this.modalError.set(errorText(err, 'Failed to receive sample'));
    } finally {
      this.submitting.set(false);
    }
  }

  async submitReject(): Promise<void> {
    const sample = this.selectedSample();
    if (!sample) return;
    this.submitting.set(true);
    this.modalError.set('');
    try {
      await this.partnerSamples.rejectSample(sample.tube_code, this.rejectReasonCode());
      this.rejectModalVisible.set(false);
      this.bannerMessage.set(`Tube ${sample.tube_code} rejected; customer recollection requested.`);
      await this.refreshList();
    } catch (err: unknown) {
      this.modalError.set(errorText(err, 'Failed to reject sample'));
    } finally {
      this.submitting.set(false);
    }
  }

  async submitUpload(): Promise<void> {
    const sample = this.selectedSample();
    const file = this.uploadFile();
    if (!sample || !file) return;
    const regNo = this.uploadRegNo().trim();
    if (regNo && !REG_NO_REGEX.test(regNo)) {
      this.modalError.set(
        'The lab reference may contain only letters, numbers, spaces, /, _, ., and - (max 32).',
      );
      return;
    }

    this.submitting.set(true);
    this.modalError.set('');
    try {
      const res = await this.partnerSamples.uploadReport({
        orderId: sample.order_id,
        patientId: sample.patient_row_id,
        regNo: regNo || undefined,
        file,
      });
      if (res.kind === 'report_added' || res.kind === 'report_unchanged') {
        this.uploadModalVisible.set(false);
        this.bannerMessage.set(
          res.kind === 'report_added'
            ? `Report PDF v${res.version} uploaded as Draft for Forum Report approver review.`
            : `Identical PDF already uploaded (v${res.version}).`,
        );
        await this.refreshList();
      } else {
        this.modalError.set(
          res.kind === 'report_file_rejected'
            ? `PDF rejected (${res.reason ?? 'invalid file'}). Please upload a valid non-encrypted PDF.`
            : res.reason === 'sample_changed'
              ? SAMPLE_CHANGED_TEXT
              : `Upload refused (${res.kind}).`,
        );
      }
    } catch (err: unknown) {
      this.modalError.set(errorText(err, 'Failed to upload report PDF'));
    } finally {
      this.submitting.set(false);
    }
  }

  async previewPdf(item: PartnerSampleItem): Promise<void> {
    if (!item.report_id || !item.report_version) return;
    this.errorMessage.set('');
    try {
      const link = await this.partnerSamples.previewReport(item.report_id, item.report_version);
      if (link.original_source) {
        this.previewLetterheadUrl.set(link.source);
        this.previewOriginalUrl.set(link.original_source);
        this.previewMinScalePct.set(link.letterhead_min_scale_pct ?? null);
        this.previewModalVisible.set(true);
      } else {
        window.open(link.source, '_blank', 'noopener,noreferrer');
      }
    } catch (err: unknown) {
      this.errorMessage.set(errorText(err, 'Failed to open report preview'));
    }
  }

  closePreviewModal(): void {
    this.previewModalVisible.set(false);
    this.previewLetterheadUrl.set(null);
    this.previewOriginalUrl.set(null);
    this.previewMinScalePct.set(null);
  }
}
