import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { errorText } from '../../../core/api/error-text';
import { StaffStateService } from '../../../core/state/staff-state.service';
import { UiStatCardComponent } from '../../../shared/ui';
import { todayIstDayKey } from '../../../shared/utils/ist-date';
import { formatPaise } from '../../../shared/utils/money';
import {
  type LabMonthlySummaryResult,
  type LabSummaryOptionDto,
  LabSummaryService,
} from '../services/lab-summary.service';

@Component({
  selector: 'app-lab-monthly-summary',
  standalone: true,
  imports: [CommonModule, FormsModule, UiStatCardComponent],
  template: `
    <div class="admin-page space-y-6">
      <div class="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 class="text-xl font-bold text-surface-900">
            {{ isPartnerScope() ? 'This month' : 'Lab counts & summary' }}
          </h2>
          <p class="text-xs text-surface-500">
            @if (summary()?.can_view_money === false) {
              Monthly sample receipt, pending tests, and completed test counts in IST.
            } @else {
              Monthly sample counts, pending tests, and completed test totals in IST.
            }
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2.5">
          @if (!isPartnerScope() && labs().length > 0) {
            <label class="inline-flex items-center gap-2 text-xs text-surface-700">
              <span>Lab:</span>
              <select
                aria-label="Select lab"
                data-testid="lab-summary-lab-select"
                [ngModel]="selectedLabId()"
                (ngModelChange)="onLabChange($event)"
                class="rounded-lg border border-surface-300 bg-surface-0 px-2.5 py-1.5 text-xs text-surface-900"
              >
                @for (l of labs(); track l.id) {
                  <option [value]="l.id">
                    {{ l.name }} ({{ l.kind === 'own' ? 'Forum' : 'Partner' }})
                  </option>
                }
              </select>
            </label>
          }

          <label class="inline-flex items-center gap-2 text-xs text-surface-700">
            <span>Month (IST):</span>
            <input
              type="month"
              aria-label="Select month in IST"
              data-testid="lab-summary-month-input"
              [ngModel]="month()"
              (ngModelChange)="onMonthChange($event)"
              class="rounded-lg border border-surface-300 bg-surface-0 px-2.5 py-1.5 text-xs text-surface-900"
            />
          </label>

          <button
            type="button"
            data-testid="lab-summary-refresh-btn"
            [disabled]="loading()"
            (click)="loadSummary()"
            class="rounded-full border border-surface-300 bg-surface-0 px-3.5 py-1.5 text-xs font-medium text-surface-700 hover:bg-surface-50 disabled:opacity-50"
          >
            Refresh
          </button>

          @if (summary()?.can_view_money) {
            <button
              type="button"
              data-testid="lab-summary-export-btn"
              [disabled]="downloading() || loading()"
              (click)="downloadExcel()"
              class="inline-flex items-center gap-1.5 rounded-full bg-primary-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-primary-700 disabled:opacity-50"
            >
              <i class="pi pi-download text-[11px]" aria-hidden="true"></i>
              <span>{{ downloading() ? 'Exporting...' : 'Download Excel' }}</span>
            </button>
          }
        </div>
      </div>

      @if (errorMessage()) {
        <div
          role="alert"
          data-testid="lab-summary-error"
          class="rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-medium text-red-700 flex items-center justify-between gap-3"
        >
          <span>{{ errorMessage() }}</span>
          <button
            type="button"
            (click)="retry()"
            class="rounded-full border border-red-300 bg-surface-0 px-3 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-100"
          >
            Retry
          </button>
        </div>
      }

      @if (loading()) {
        <div
          data-testid="lab-summary-loading"
          class="rounded-2xl border border-surface-200 bg-surface-0 p-8 text-center text-xs text-surface-500"
        >
          Loading monthly lab summary...
        </div>
      } @else if (summary(); as s) {
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-4">
          <ui-stat-card
            label="Samples received"
            [value]="s.counts.samples_received"
            hint="Unique patients with sample received in month"
            icon="pi pi-inbox"
            tone="neutral"
          />
          <ui-stat-card
            label="Tests completed"
            [value]="s.counts.tests_completed"
            hint="First Forum report release in month"
            icon="pi pi-check-circle"
            tone="emerald"
          />
          <ui-stat-card
            label="Tests pending"
            [value]="s.counts.tests_pending"
            hint="Current received tests awaiting release"
            icon="pi pi-clock"
            tone="amber"
          />
          <ui-stat-card
            label="Rejected samples"
            [value]="s.counts.rejected_samples"
            hint="Samples rejected during month"
            icon="pi pi-times-circle"
            tone="red"
          />
          @if (s.can_view_money) {
            <ui-stat-card
              label="Total amount"
              [value]="'₹' + formatAmount(s.total_amount_paise ?? 0)"
              [hint]="s.lab.name + ' • ' + s.month"
              icon="pi pi-indian-rupee"
              tone="purple"
            />
          }
        </div>

        @if (s.can_view_money && (s.missing_price_count ?? 0) > 0) {
          <div
            data-testid="lab-summary-missing-price-alert"
            class="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900"
          >
            {{ s.missing_price_count }} completed test(s) are marked
            <strong>Price missing</strong> because no active lab price was frozen on receipt.
            Finance will need to set those prices before statement approval.
          </div>
        }

        <div class="rounded-2xl border border-surface-200 bg-surface-0 shadow-sm overflow-hidden">
          <div
            class="flex flex-wrap items-center justify-between gap-2 border-b border-surface-200 px-4 py-3 bg-surface-50"
          >
            <div class="text-xs font-semibold text-surface-800">
              Completed tests ({{ s.lab.name }} — {{ s.month }})
            </div>
            <div class="text-[11px] text-surface-500">
              Counted once in the IST month of first report release
            </div>
          </div>

          @if (s.items.length === 0) {
            <div data-testid="lab-summary-empty" class="p-8 text-center text-xs text-surface-500">
              No completed tests for {{ s.month }}.
            </div>
          } @else {
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse text-xs">
                <thead>
                  <tr
                    class="border-b border-surface-200 bg-surface-50 text-[11px] font-semibold uppercase tracking-wider text-surface-500"
                  >
                    <th class="px-4 py-3">Test</th>
                    <th class="px-4 py-3 text-right">Completed count</th>
                    @if (s.can_view_money) {
                      <th class="px-4 py-3 text-right">Unit price</th>
                      <th class="px-4 py-3 text-right">Amount</th>
                    }
                  </tr>
                </thead>
                <tbody class="divide-y divide-surface-200">
                  @for (
                    row of s.items;
                    track row.catalog_item_id + ':' + (row.unit_price_paise ?? 'missing')
                  ) {
                    <tr class="hover:bg-surface-50">
                      <td class="px-4 py-3 font-medium text-surface-900">
                        {{ row.test_name }}
                        @if (row.test_code) {
                          <span class="ml-1.5 text-[11px] font-normal text-surface-500">
                            ({{ row.test_code }})
                          </span>
                        }
                      </td>
                      <td class="px-4 py-3 text-right tabular-nums text-surface-800">
                        {{ row.count }}
                      </td>
                      @if (s.can_view_money) {
                        <td class="px-4 py-3 text-right tabular-nums text-surface-800">
                          @if (
                            row.price_missing ||
                            row.unit_price_paise === null ||
                            row.unit_price_paise === undefined
                          ) {
                            <span
                              class="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800"
                            >
                              Price missing
                            </span>
                          } @else {
                            ₹{{ formatAmount(row.unit_price_paise) }}
                          }
                        </td>
                        <td
                          class="px-4 py-3 text-right tabular-nums font-semibold text-surface-900"
                        >
                          ₹{{ formatAmount(row.amount_paise ?? 0) }}
                        </td>
                      }
                    </tr>
                  }
                </tbody>
                @if (s.can_view_money) {
                  <tfoot>
                    <tr
                      class="border-t border-surface-300 bg-surface-50 font-semibold text-surface-900"
                    >
                      <td class="px-4 py-3">Total</td>
                      <td class="px-4 py-3 text-right tabular-nums">
                        {{ s.counts.tests_completed }}
                      </td>
                      <td class="px-4 py-3"></td>
                      <td class="px-4 py-3 text-right tabular-nums">
                        ₹{{ formatAmount(s.total_amount_paise ?? 0) }}
                      </td>
                    </tr>
                  </tfoot>
                }
              </table>
            </div>
          }
        </div>
      }
    </div>
  `,
})
export class LabMonthlySummaryComponent implements OnInit, OnDestroy {
  private readonly summaryService = inject(LabSummaryService);
  private readonly staffState = inject(StaffStateService);
  private readonly route = inject(ActivatedRoute, { optional: true });

  readonly isPartnerScope = computed(() => this.staffState.isPartnerLab());
  readonly month = signal(todayIstDayKey().slice(0, 7));
  readonly labs = signal<LabSummaryOptionDto[]>([]);
  readonly selectedLabId = signal('');
  readonly summary = signal<LabMonthlySummaryResult | null>(null);
  readonly loading = signal(false);
  readonly downloading = signal(false);
  readonly errorMessage = signal('');

  private destroyed = false;

  ngOnInit(): void {
    void this.initLoad();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
  }

  formatAmount(paise: number): string {
    return formatPaise(paise);
  }

  onMonthChange(value: string): void {
    if (!/^\d{4}-\d{2}$/.test(value)) return;
    this.month.set(value);
    void this.loadSummary();
  }

  onLabChange(labId: string): void {
    this.selectedLabId.set(labId);
    void this.loadSummary();
  }

  retry(): void {
    if (!this.isPartnerScope() && this.labs().length === 0) {
      void this.initLoad();
      return;
    }
    void this.loadSummary();
  }

  private async initLoad(): Promise<void> {
    if (this.isPartnerScope()) {
      await this.loadSummary();
      return;
    }

    this.loading.set(true);
    this.errorMessage.set('');
    try {
      const options = await this.summaryService.listSummaryLabOptions();
      if (this.destroyed) return;
      this.labs.set(options);

      const queryLabId = this.route?.snapshot?.queryParamMap?.get('labId') ?? '';
      const validQuery = options.find((l) => l.id === queryLabId);
      const firstPartner = options.find((l) => l.kind === 'partner');
      const fallback = validQuery ?? firstPartner ?? options[0] ?? null;

      if (fallback) {
        this.selectedLabId.set(fallback.id);
        await this.loadSummary();
      } else {
        this.loading.set(false);
      }
    } catch (err: unknown) {
      if (!this.destroyed) {
        this.errorMessage.set(errorText(err, 'Failed to load labs list'));
        this.loading.set(false);
      }
    }
  }

  async loadSummary(): Promise<void> {
    const partner = this.isPartnerScope();
    const labId = this.selectedLabId();
    if (!partner && !labId) return;

    this.loading.set(true);
    this.errorMessage.set('');
    try {
      const res = partner
        ? await this.summaryService.getMyLabSummary(this.month())
        : await this.summaryService.getLabSummary(labId, this.month());
      if (!this.destroyed) {
        this.summary.set(res);
      }
    } catch (err: unknown) {
      if (!this.destroyed) {
        this.errorMessage.set(errorText(err, 'Failed to load monthly lab summary'));
      }
    } finally {
      if (!this.destroyed) {
        this.loading.set(false);
      }
    }
  }

  async downloadExcel(): Promise<void> {
    const s = this.summary();
    if (!s?.can_view_money) return;

    this.downloading.set(true);
    this.errorMessage.set('');
    try {
      const blob = this.isPartnerScope()
        ? await this.summaryService.downloadMyLabSummaryXlsx(this.month())
        : await this.summaryService.downloadLabSummaryXlsx(s.lab.id, this.month());
      if (this.destroyed) return;

      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `lab-summary-${s.lab.code}-${s.month}.xlsx`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      if (!this.destroyed) {
        this.errorMessage.set(errorText(err, 'Failed to download monthly Excel summary'));
      }
    } finally {
      if (!this.destroyed) {
        this.downloading.set(false);
      }
    }
  }
}
