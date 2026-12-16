import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { errorText } from '../../../core/api/error-text';
import { formatIstDate } from '../../../shared/utils/ist-date';
import { formatPaise } from '../../../shared/utils/money';
import {
  LabsService,
  type MyLabPriceHistoryResult,
  type MyLabPriceItemDto,
  type MyLabResultModeHistoryResult,
} from '../services/labs.service';

@Component({
  selector: 'app-my-lab-prices',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="admin-page space-y-6">
      <div>
        <h2 class="text-xl font-bold text-surface-900">Your Lab Prices</h2>
        <p class="text-xs text-surface-500">
          Read-only schedule of tests and packages contracted for your lab. Contact Forum Super
          Admin to request a rate update.
        </p>
      </div>

      @if (errorMessage()) {
        <div
          class="rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-medium text-red-700 flex items-center justify-between"
        >
          <span>{{ errorMessage() }}</span>
          <button type="button" (click)="errorMessage.set('')" class="text-red-700">
            <i class="pi pi-times"></i>
          </button>
        </div>
      }

      <div class="rounded-2xl border border-surface-200 bg-surface-0 shadow-sm overflow-hidden">
        <div
          class="flex flex-wrap items-center justify-between gap-3 border-b border-surface-200 p-4 bg-surface-50"
        >
          <div class="flex flex-wrap items-center gap-2.5 text-xs">
            <input
              type="search"
              placeholder="Search code or name..."
              [ngModel]="search()"
              (ngModelChange)="search.set($event)"
              (keyup.enter)="loadPrices()"
              class="rounded-lg border border-surface-300 bg-surface-0 px-3 py-1.5 text-xs text-surface-900"
            />
            <select
              aria-label="Filter by catalog kind"
              [ngModel]="kindFilter()"
              (ngModelChange)="kindFilter.set($event); loadPrices()"
              class="rounded-lg border border-surface-300 bg-surface-0 px-2.5 py-1.5 text-xs text-surface-900"
            >
              <option value="">All Items</option>
              <option value="test">Tests</option>
              <option value="package">Packages</option>
            </select>
            <select
              aria-label="Filter by status"
              [ngModel]="statusFilter()"
              (ngModelChange)="statusFilter.set($event); loadPrices()"
              class="rounded-lg border border-surface-300 bg-surface-0 px-2.5 py-1.5 text-xs text-surface-900"
            >
              <option value="all">All Statuses</option>
              <option value="priced">Priced</option>
              <option value="missing">Not priced</option>
              <option value="paused">Paused</option>
            </select>
            <label class="inline-flex items-center gap-1.5 text-surface-700">
              <span>As of:</span>
              <input
                type="date"
                [ngModel]="asOfDate()"
                (ngModelChange)="asOfDate.set($event); loadPrices()"
                class="rounded-lg border border-surface-300 bg-surface-0 px-2 py-1 text-xs text-surface-900"
              />
            </label>
            <button
              type="button"
              (click)="loadPrices()"
              class="rounded-full border border-surface-300 bg-surface-0 px-3 py-1 text-xs font-medium text-surface-700"
            >
              Refresh
            </button>
          </div>
          @if (effectiveDateShown()) {
            <span class="text-[11px] text-surface-500">
              Showing {{ items().length }} items as of {{ effectiveDateShown() }} (IST)
            </span>
          }
        </div>

        @if (loading()) {
          <div class="p-8 text-center text-xs text-surface-500">Loading prices...</div>
        } @else if (items().length === 0) {
          <div class="p-8 text-center text-xs text-surface-500">No items match your filters.</div>
        } @else {
          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr
                  class="border-b border-surface-200 bg-surface-50 text-[11px] font-semibold uppercase tracking-wider text-surface-500"
                >
                  <th class="px-4 py-3">Test / Package</th>
                  <th class="px-4 py-3">Kind</th>
                  <th class="px-4 py-3">Status</th>
                  <th class="px-4 py-3">Contract Price</th>
                  <th class="px-4 py-3">Effective From</th>
                  <th class="px-4 py-3">Results</th>
                  <th class="px-4 py-3 text-right">History</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-surface-200 text-xs">
                @for (item of items(); track item.catalog_item_id) {
                  <tr>
                    <td class="px-4 py-3">
                      <div class="font-medium text-surface-900">{{ item.name }}</div>
                      <div class="font-mono text-[11px] text-surface-500">
                        {{ item.code || '—' }}
                      </div>
                    </td>
                    <td class="px-4 py-3 text-surface-700">{{ item.kind }}</td>
                    <td class="px-4 py-3">
                      <span
                        class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border"
                        [class]="
                          item.effective_status === 'priced'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : item.effective_status === 'paused'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-surface-100 text-surface-600 border-surface-200'
                        "
                      >
                        {{
                          item.effective_status === 'priced'
                            ? 'Active'
                            : item.effective_status === 'paused'
                              ? 'Paused'
                              : 'Not set'
                        }}
                      </span>
                    </td>
                    <td class="px-4 py-3 font-mono font-semibold text-surface-900">
                      {{
                        item.effective_status === 'priced' && item.price_paise !== null
                          ? '₹' + formatRupees(item.price_paise)
                          : '—'
                      }}
                    </td>
                    <td class="px-4 py-3 font-mono text-surface-600">
                      {{ item.starts_on || '—' }}
                      @if (item.upcoming_count > 0) {
                        <span class="block text-[10px] text-primary-700">
                          +{{ item.upcoming_count }} scheduled
                        </span>
                      }
                    </td>
                    <td class="px-4 py-3">
                      @if (item.kind === 'test') {
                        <span
                          [attr.data-testid]="'my-result-mode-badge-' + item.catalog_item_id"
                          class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border"
                          [class]="
                            item.result_mode === 'module'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-surface-100 text-surface-700 border-surface-200'
                          "
                        >
                          {{ item.result_mode === 'module' ? 'Forum module' : 'Lab PDF' }}
                        </span>
                        @if (item.result_mode_upcoming_count > 0) {
                          <span class="block text-[10px] text-primary-700">
                            +{{ item.result_mode_upcoming_count }} scheduled
                          </span>
                        }
                      } @else {
                        <span class="text-[11px] text-surface-400">From included tests</span>
                      }
                    </td>
                    <td class="px-4 py-3 text-right whitespace-nowrap">
                      <div class="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          (click)="openHistory(item)"
                          class="rounded-full border border-surface-300 bg-surface-0 px-2.5 py-1 text-[11px] font-medium text-surface-700 hover:bg-surface-50 whitespace-nowrap"
                        >
                          Price
                        </button>
                        @if (item.kind === 'test') {
                          <button
                            type="button"
                            [attr.data-testid]="
                              'my-result-mode-history-btn-' + item.catalog_item_id
                            "
                            (click)="openResultModeHistory(item)"
                            class="rounded-full border border-surface-300 bg-surface-0 px-2.5 py-1 text-[11px] font-medium text-surface-700 hover:bg-surface-50 whitespace-nowrap"
                          >
                            Results
                          </button>
                        }
                      </div>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </div>

      @if (historyOpen()) {
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-surface-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div
            class="w-full max-w-xl max-h-[85vh] overflow-y-auto rounded-2xl bg-surface-0 p-6 shadow-xl border border-surface-200 space-y-4"
          >
            <div class="flex items-center justify-between border-b border-surface-200 pb-3">
              <div>
                <h3 class="text-base font-semibold text-surface-900">
                  Price History — {{ historyData()?.name || 'Loading...' }}
                </h3>
              </div>
              <button
                type="button"
                (click)="historyOpen.set(false)"
                class="rounded-lg p-1.5 text-surface-400 hover:bg-surface-100"
              >
                <i class="pi pi-times"></i>
              </button>
            </div>

            @if (historyLoading()) {
              <div class="p-6 text-center text-xs text-surface-500">Loading history...</div>
            } @else if (historyData(); as h) {
              @if (h.entries.length === 0) {
                <div class="p-6 text-center text-xs text-surface-500">
                  No price entries recorded yet for this item.
                </div>
              } @else {
                <table class="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr
                      class="border-b border-surface-200 bg-surface-50 text-[11px] font-semibold uppercase text-surface-500"
                    >
                      <th class="px-3 py-2">Starts On (IST)</th>
                      <th class="px-3 py-2">Price / Status</th>
                      <th class="px-3 py-2">Recorded At</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-surface-200">
                    @for (entry of h.entries; track entry.id) {
                      <tr>
                        <td class="px-3 py-2 font-mono text-surface-900">{{ entry.starts_on }}</td>
                        <td class="px-3 py-2">
                          {{
                            entry.paused
                              ? 'Paused'
                              : entry.price_paise !== null
                                ? '₹' + formatRupees(entry.price_paise)
                                : '—'
                          }}
                        </td>
                        <td class="px-3 py-2 font-mono text-surface-500">
                          {{ formatRecordedAt(entry.created_at) }}
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              }
            }
          </div>
        </div>
      }

      @if (modeHistoryOpen()) {
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-surface-900/50 p-4"
          role="dialog"
          aria-modal="true"
          data-testid="my-result-mode-history-modal"
        >
          <div
            class="w-full max-w-xl max-h-[85vh] overflow-y-auto rounded-2xl bg-surface-0 p-6 shadow-xl border border-surface-200 space-y-4"
          >
            <div class="flex items-center justify-between border-b border-surface-200 pb-3">
              <div>
                <h3 class="text-base font-semibold text-surface-900">
                  Result Mode History — {{ modeHistoryData()?.name || 'Loading...' }}
                </h3>
                @if (modeHistoryData(); as mh) {
                  <p class="text-xs text-surface-500 font-mono">
                    {{ mh.code }} · Currently:
                    {{ mh.effective_mode === 'module' ? 'Forum module' : 'Lab PDF' }}
                  </p>
                }
              </div>
              <button
                type="button"
                (click)="modeHistoryOpen.set(false)"
                class="rounded-lg p-1.5 text-surface-400 hover:bg-surface-100"
              >
                <i class="pi pi-times"></i>
              </button>
            </div>

            @if (modeHistoryLoading()) {
              <div class="p-6 text-center text-xs text-surface-500">Loading mode history...</div>
            } @else if (modeHistoryData(); as mh) {
              @if (mh.entries.length === 0) {
                <div class="p-6 text-center text-xs text-surface-500">
                  No changes recorded yet. Uses default Lab PDF mode.
                </div>
              } @else {
                <table class="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr
                      class="border-b border-surface-200 bg-surface-50 text-[11px] font-semibold uppercase text-surface-500"
                    >
                      <th class="px-3 py-2">Starts At (IST)</th>
                      <th class="px-3 py-2">Mode</th>
                      <th class="px-3 py-2">Reason</th>
                      <th class="px-3 py-2">Recorded At</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-surface-200">
                    @for (entry of mh.entries; track entry.id) {
                      <tr>
                        <td class="px-3 py-2 font-mono text-surface-900">
                          {{ formatRecordedAt(entry.starts_at) }}
                        </td>
                        <td class="px-3 py-2 font-medium text-surface-900">
                          {{ entry.mode === 'module' ? 'Forum module' : 'Lab PDF' }}
                        </td>
                        <td class="px-3 py-2 text-surface-700">{{ entry.reason }}</td>
                        <td class="px-3 py-2 font-mono text-surface-500">
                          {{ formatRecordedAt(entry.set_at) }}
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              }
            }
          </div>
        </div>
      }
    </div>
  `,
})
export class MyLabPricesComponent implements OnInit, OnDestroy {
  private readonly labsService = inject(LabsService);
  private destroyed = false;

  readonly items = signal<MyLabPriceItemDto[]>([]);
  readonly effectiveDateShown = signal('');
  readonly loading = signal(false);
  readonly errorMessage = signal('');

  readonly search = signal('');
  readonly kindFilter = signal<'' | 'test' | 'package'>('');
  readonly statusFilter = signal<'all' | 'priced' | 'missing' | 'paused'>('all');
  readonly asOfDate = signal('');

  readonly historyOpen = signal(false);
  readonly historyLoading = signal(false);
  readonly historyData = signal<MyLabPriceHistoryResult | null>(null);

  readonly modeHistoryOpen = signal(false);
  readonly modeHistoryLoading = signal(false);
  readonly modeHistoryData = signal<MyLabResultModeHistoryResult | null>(null);

  async ngOnInit(): Promise<void> {
    await this.loadPrices();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
  }

  formatRupees(paise: number): string {
    return formatPaise(paise);
  }

  formatRecordedAt(iso: string): string {
    return formatIstDate(iso);
  }

  async loadPrices(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set('');
    try {
      const res = await this.labsService.listMyLabPrices({
        search: this.search().trim() || undefined,
        kind: this.kindFilter() || undefined,
        status: this.statusFilter(),
        as_of: this.asOfDate() || undefined,
      });
      if (this.destroyed) return;
      this.items.set(res.items);
      this.effectiveDateShown.set(res.as_of_date);
      if (!this.asOfDate()) this.asOfDate.set(res.as_of_date);
    } catch (err: unknown) {
      if (!this.destroyed) {
        this.errorMessage.set(errorText(err, 'Failed to load lab prices'));
      }
    } finally {
      if (!this.destroyed) this.loading.set(false);
    }
  }

  async openHistory(item: MyLabPriceItemDto): Promise<void> {
    this.historyOpen.set(true);
    this.historyLoading.set(true);
    this.historyData.set(null);
    try {
      const res = await this.labsService.getMyLabPriceHistory(
        item.catalog_item_id,
        this.asOfDate() || undefined,
      );
      if (!this.destroyed) this.historyData.set(res);
    } catch (err: unknown) {
      if (!this.destroyed) {
        this.historyOpen.set(false);
        this.errorMessage.set(errorText(err, 'Failed to load price history'));
      }
    } finally {
      if (!this.destroyed) this.historyLoading.set(false);
    }
  }

  async openResultModeHistory(item: MyLabPriceItemDto): Promise<void> {
    this.modeHistoryOpen.set(true);
    this.modeHistoryLoading.set(true);
    this.modeHistoryData.set(null);
    try {
      const res = await this.labsService.getMyLabResultModeHistory(
        item.catalog_item_id,
        this.asOfDate() || undefined,
      );
      if (!this.destroyed) this.modeHistoryData.set(res);
    } catch (err: unknown) {
      if (!this.destroyed) {
        this.modeHistoryOpen.set(false);
        this.errorMessage.set(errorText(err, 'Failed to load result mode history'));
      }
    } finally {
      if (!this.destroyed) this.modeHistoryLoading.set(false);
    }
  }
}
