import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { errorText } from '../../../core/api/error-text';
import { formatIstDate } from '../../../shared/utils/ist-date';
import { formatPaise } from '../../../shared/utils/money';
import {
  LabsService,
  type AdminLabPriceItemDto,
  type LabPriceHistoryResult,
  type LabPriceImportPreviewResult,
  type LabPriceImportRowPreviewDto,
  type LabRecord,
  type LabResultMode,
  type LabResultModeHistoryResult,
} from '../services/labs.service';

const MAX_FILE_SIZE_BYTES = 2 * 1024 * 1024;
const VALID_RUPEES_INPUT = /^(0|[1-9]\d*)(?:\.(\d{1,2}))?$/;

const MESSAGE_LABELS: Readonly<Record<string, string>> = {
  code_required: 'Test code is required (matching by name is not allowed).',
  unknown_test_code: 'Unknown test or package code (matches by Code only).',
  duplicate_in_file: 'Duplicate code + start date in file.',
  invalid_price: 'Price must be a positive INR amount with at most 2 decimals.',
  price_required: 'Price is required when Starts on is set for an Active row.',
  price_not_allowed_when_paused: 'Leave Price blank when Status is Paused.',
  invalid_starts_on: 'Starts on must be a valid YYYY-MM-DD calendar date.',
  invalid_status: 'Status must be Active, Paused, or blank.',
  blank_skipped: 'Blank row skipped.',
};

function parseRupeesInputToPaise(raw: string): number | null {
  const trimmed = raw.trim();
  const match = VALID_RUPEES_INPUT.exec(trimmed);
  if (!match) return null;
  const rupees = Number.parseInt(match[1]!, 10);
  const fraction = (match[2] ?? '').padEnd(2, '0');
  const paise = rupees * 100 + Number.parseInt(fraction, 10);
  if (!Number.isSafeInteger(paise) || paise <= 0 || paise > 2_147_483_647) return null;
  return paise;
}

@Component({
  selector: 'app-lab-prices',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  template: `
    <div class="admin-page space-y-6">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div class="flex items-center gap-2 text-xs text-surface-500">
            <a routerLink="/labs" class="font-medium text-primary-700 hover:underline">Labs</a>
            <span>/</span>
            <a
              [routerLink]="['/labs', labId()]"
              class="font-medium text-primary-700 hover:underline"
            >
              {{ lab()?.name || 'Lab' }}
            </a>
            <span>/</span>
            <span class="text-surface-700 font-medium">Prices</span>
          </div>
          <h2 class="mt-1 text-xl font-bold text-surface-900">
            {{ lab()?.name ? lab()!.name + ' — Prices' : 'Lab Prices' }}
          </h2>
          @if (lab()) {
            <p class="text-xs text-surface-500 font-mono">
              {{ lab()!.code }} · Effective pricing schedule (IST) · Append-only history
            </p>
          }
        </div>

        <div class="flex items-center gap-2">
          <a
            [routerLink]="['/labs', labId()]"
            class="rounded-full border border-surface-300 bg-surface-0 px-3.5 py-1.5 text-xs font-medium text-surface-700 hover:bg-surface-50"
          >
            Profile & Staff
          </a>
          <span
            class="rounded-full bg-primary-600 px-3.5 py-1.5 text-xs font-medium text-surface-0"
          >
            Prices
          </span>
        </div>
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

      @if (successMessage()) {
        <div
          class="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-medium text-emerald-800 flex items-center justify-between"
        >
          <span>{{ successMessage() }}</span>
          <button type="button" (click)="successMessage.set('')" class="text-emerald-700">
            <i class="pi pi-times"></i>
          </button>
        </div>
      }

      <!-- Excel Import Card -->
      <div class="rounded-2xl border border-surface-200 bg-surface-0 p-5 shadow-sm space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 class="text-sm font-semibold text-surface-900">Excel Price Import</h3>
            <p class="text-[11px] text-surface-500">
              Download the template filled with Forum catalog codes and names, edit prices in INR,
              upload to preview new/changed/error rows, then apply. Rows match strictly by test
              Code.
            </p>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="download-prices-template-btn"
              [disabled]="downloadingTemplate()"
              (click)="downloadTemplate()"
              class="inline-flex items-center gap-1.5 rounded-full border border-surface-300 bg-surface-0 px-3.5 py-1.5 text-xs font-medium text-surface-700 hover:bg-surface-50 disabled:opacity-50"
            >
              <i class="pi pi-download"></i>
              <span>{{ downloadingTemplate() ? 'Preparing...' : 'Download Template' }}</span>
            </button>

            <label
              class="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-primary-600 px-3.5 py-1.5 text-xs font-medium text-surface-0 hover:bg-primary-700"
            >
              <i class="pi pi-upload"></i>
              <span>{{ uploadingImport() ? 'Uploading...' : 'Upload .xlsx' }}</span>
              <input
                type="file"
                accept=".xlsx"
                class="sr-only"
                data-testid="upload-prices-xlsx-input"
                [disabled]="uploadingImport()"
                (change)="onImportFileSelected($event)"
              />
            </label>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-3 text-xs text-surface-600">
          <label for="importStartsOn" class="font-medium text-surface-700"
            >Default start date (when Starts on cell is blank):</label
          >
          <input
            id="importStartsOn"
            type="date"
            [ngModel]="importDefaultStartsOn()"
            (ngModelChange)="importDefaultStartsOn.set($event)"
            class="rounded-lg border border-surface-300 bg-surface-0 px-2.5 py-1 text-xs text-surface-900"
          />
        </div>

        @if (preview(); as currentPreview) {
          @if (currentPreview.kind === 'import_file_unreadable') {
            <div
              data-testid="import-unreadable-error"
              class="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700"
            >
              Excel file could not be read: {{ currentPreview.reason }}
              @if (currentPreview.sheet) {
                <span> (sheet: {{ currentPreview.sheet }})</span>
              }
            </div>
          } @else {
            <div
              data-testid="import-preview-panel"
              class="rounded-xl border border-surface-200 bg-surface-50 p-4 space-y-3"
            >
              <div class="flex flex-wrap items-center justify-between gap-3">
                <div class="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    class="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-emerald-800 font-medium"
                  >
                    New: {{ currentPreview.counts.new_count }}
                  </span>
                  <span
                    class="rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-amber-800 font-medium"
                  >
                    Changed: {{ currentPreview.counts.changed_count }}
                  </span>
                  <span
                    class="rounded-full bg-surface-0 border border-surface-300 px-2.5 py-0.5 text-surface-600 font-medium"
                  >
                    Unchanged: {{ currentPreview.counts.unchanged_count }}
                  </span>
                  <span
                    class="rounded-full bg-red-50 border border-red-200 px-2.5 py-0.5 text-red-700 font-medium"
                  >
                    Errors: {{ currentPreview.counts.error_count }}
                  </span>
                </div>

                <div class="flex items-center gap-2">
                  <button
                    type="button"
                    (click)="preview.set(null)"
                    class="rounded-full border border-surface-300 bg-surface-0 px-3 py-1 text-xs font-medium text-surface-700"
                  >
                    Dismiss
                  </button>
                  <button
                    type="button"
                    data-testid="apply-price-import-btn"
                    [disabled]="
                      !currentPreview.can_apply ||
                      applyingImport() ||
                      currentPreview.counts.new_count + currentPreview.counts.changed_count === 0
                    "
                    (click)="applyImport(currentPreview.import_id)"
                    class="rounded-full bg-primary-600 px-4 py-1 text-xs font-medium text-surface-0 hover:bg-primary-700 disabled:opacity-50"
                  >
                    {{ applyingImport() ? 'Applying...' : 'Apply Changes' }}
                  </button>
                </div>
              </div>

              <div
                class="overflow-x-auto max-h-72 border border-surface-200 rounded-lg bg-surface-0"
              >
                <table class="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr
                      class="border-b border-surface-200 bg-surface-50 text-[11px] font-semibold uppercase tracking-wider text-surface-500"
                    >
                      <th class="px-3 py-2">Row</th>
                      <th class="px-3 py-2">Code</th>
                      <th class="px-3 py-2">Item</th>
                      <th class="px-3 py-2">Status</th>
                      <th class="px-3 py-2">Previous</th>
                      <th class="px-3 py-2">New</th>
                      <th class="px-3 py-2">Starts On</th>
                      <th class="px-3 py-2">Notes</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-surface-200">
                    @for (r of previewRowsToShow(currentPreview.rows); track r.row) {
                      <tr>
                        <td class="px-3 py-2 font-mono text-surface-500">{{ r.row }}</td>
                        <td class="px-3 py-2 font-mono text-surface-900">{{ r.code || '—' }}</td>
                        <td class="px-3 py-2 text-surface-800">{{ r.catalog_item_name || '—' }}</td>
                        <td class="px-3 py-2">
                          <span
                            class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border"
                            [class]="
                              r.status === 'new'
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                : r.status === 'changed'
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : r.status === 'error'
                                    ? 'bg-red-50 text-red-700 border-red-200'
                                    : 'bg-surface-100 text-surface-600 border-surface-200'
                            "
                          >
                            {{ r.status }}
                          </span>
                        </td>
                        <td class="px-3 py-2 text-surface-600">
                          {{
                            r.previous_status === 'priced' && r.previous_price_paise !== null
                              ? '₹' + formatRupees(r.previous_price_paise)
                              : r.previous_status === 'paused'
                                ? 'Paused'
                                : 'Not set'
                          }}
                        </td>
                        <td class="px-3 py-2 text-surface-900 font-medium">
                          {{
                            r.paused === true
                              ? 'Paused'
                              : r.price_paise !== null
                                ? '₹' + formatRupees(r.price_paise)
                                : '—'
                          }}
                        </td>
                        <td class="px-3 py-2 font-mono text-surface-600">
                          {{ r.starts_on || '—' }}
                        </td>
                        <td class="px-3 py-2 text-red-700">
                          @for (msg of r.messages; track $index) {
                            <div>{{ messageText(msg.code) }}</div>
                          }
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </div>
          }
        }
      </div>

      <!-- Filter Bar & Prices Table -->
      <div class="rounded-2xl border border-surface-200 bg-surface-0 shadow-sm overflow-hidden">
        <div
          class="flex flex-wrap items-center justify-between gap-3 border-b border-surface-200 p-4 bg-surface-50"
        >
          <div class="flex flex-wrap items-center gap-2.5 text-xs">
            <input
              type="search"
              placeholder="Search code or name..."
              data-testid="lab-prices-search"
              [ngModel]="search()"
              (ngModelChange)="search.set($event)"
              (keyup.enter)="loadPrices()"
              class="rounded-lg border border-surface-300 bg-surface-0 px-3 py-1.5 text-xs text-surface-900 focus:border-primary-500 focus:outline-none"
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
              aria-label="Filter by pricing status"
              [ngModel]="statusFilter()"
              (ngModelChange)="statusFilter.set($event); loadPrices()"
              class="rounded-lg border border-surface-300 bg-surface-0 px-2.5 py-1.5 text-xs text-surface-900"
            >
              <option value="all">All Statuses</option>
              <option value="priced">Priced</option>
              <option value="missing">Missing price</option>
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
            <label class="inline-flex items-center gap-1.5 text-surface-700 cursor-pointer">
              <input
                type="checkbox"
                [ngModel]="exceedsOnly()"
                (ngModelChange)="exceedsOnly.set($event); loadPrices()"
              />
              <span>Cost &gt; Customer price only</span>
            </label>
            <button
              type="button"
              (click)="loadPrices()"
              class="rounded-full border border-surface-300 bg-surface-0 px-3 py-1 text-xs font-medium text-surface-700 hover:bg-surface-100"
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
          <div class="p-8 text-center text-xs text-surface-500">Loading lab prices...</div>
        } @else if (items().length === 0) {
          <div class="p-8 text-center text-xs text-surface-500">No matching catalog items.</div>
        } @else {
          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr
                  class="border-b border-surface-200 bg-surface-50 text-[11px] font-semibold uppercase tracking-wider text-surface-500"
                >
                  <th class="px-4 py-3">Test / Package</th>
                  <th class="px-4 py-3">Kind</th>
                  <th class="px-4 py-3">Customer Price</th>
                  <th class="px-4 py-3">Lab Price</th>
                  <th class="px-4 py-3">Difference</th>
                  <th class="px-4 py-3">Effective From</th>
                  <th class="px-4 py-3">Results</th>
                  <th class="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-surface-200 text-xs">
                @for (item of items(); track item.catalog_item_id) {
                  <tr [class]="item.exceeds_customer_price ? 'bg-red-50/40' : ''">
                    <td class="px-4 py-3">
                      <div class="font-medium text-surface-900">{{ item.name }}</div>
                      <div
                        class="text-[11px]"
                        [class]="item.code ? 'font-mono text-surface-500' : 'text-amber-700'"
                      >
                        {{ item.code || 'No code: set the price here, not in Excel' }}
                      </div>
                    </td>
                    <td class="px-4 py-3">
                      <span
                        class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-surface-100 text-surface-700 border border-surface-200"
                      >
                        {{ item.kind }}
                      </span>
                    </td>
                    <td class="px-4 py-3 font-mono text-surface-800">
                      ₹{{ formatRupees(item.customer_price_paise) }}
                      @if (item.offer_price_paise !== null) {
                        <span class="block text-[10px] text-surface-500">
                          MRP ₹{{ formatRupees(item.mrp_paise) }}
                        </span>
                      }
                    </td>
                    <td class="px-4 py-3">
                      @if (item.effective_status === 'priced' && item.price_paise !== null) {
                        <span class="font-mono font-semibold text-surface-900">
                          ₹{{ formatRupees(item.price_paise) }}
                        </span>
                      } @else if (item.effective_status === 'paused') {
                        <span
                          class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200"
                        >
                          Paused
                        </span>
                      } @else {
                        <span class="text-surface-500">Not set</span>
                      }
                    </td>
                    <td class="px-4 py-3">
                      @if (item.difference_paise !== null) {
                        <span
                          class="font-mono font-medium"
                          [class]="
                            item.exceeds_customer_price ? 'text-red-700' : 'text-emerald-800'
                          "
                        >
                          {{ item.difference_paise >= 0 ? '+' : '-' }}₹{{
                            formatRupees(abs(item.difference_paise))
                          }}
                        </span>
                        @if (item.exceeds_customer_price) {
                          <div
                            data-testid="exceeds-customer-warning"
                            class="mt-0.5 inline-flex items-center gap-1 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-800"
                          >
                            <i class="pi pi-exclamation-triangle"></i>
                            <span>Lab costs more than customer pays</span>
                          </div>
                        }
                      } @else {
                        <span class="text-surface-400">—</span>
                      }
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
                      @if (lab()?.kind === 'partner' && item.kind === 'test') {
                        <div class="flex flex-col items-start gap-1">
                          <span
                            [attr.data-testid]="'result-mode-badge-' + item.catalog_item_id"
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
                            <span class="text-[10px] text-primary-700">
                              +{{ item.result_mode_upcoming_count }} scheduled
                            </span>
                          }
                          <div class="flex items-center gap-1.5">
                            <button
                              type="button"
                              [attr.data-testid]="'change-result-mode-btn-' + item.catalog_item_id"
                              (click)="openResultModeModal(item)"
                              class="text-[11px] font-medium text-primary-700 hover:underline whitespace-nowrap"
                            >
                              Change
                            </button>
                            <span class="text-surface-300">·</span>
                            <button
                              type="button"
                              [attr.data-testid]="'result-mode-history-btn-' + item.catalog_item_id"
                              (click)="openResultModeHistoryModal(item)"
                              class="text-[11px] font-medium text-surface-600 hover:underline whitespace-nowrap"
                            >
                              History
                            </button>
                          </div>
                        </div>
                      } @else if (lab()?.kind === 'own' && item.kind === 'test') {
                        <span class="text-[11px] text-surface-600">Forum module</span>
                      } @else {
                        <span class="text-[11px] text-surface-400">From included tests</span>
                      }
                    </td>
                    <td class="px-4 py-3 text-right whitespace-nowrap">
                      <div class="inline-flex flex-nowrap items-center justify-end gap-1.5">
                        <button
                          type="button"
                          [attr.data-testid]="'set-price-btn-' + item.catalog_item_id"
                          (click)="openSetPriceModal(item)"
                          class="rounded-full border border-primary-300 bg-primary-50 px-2.5 py-1 text-[11px] font-medium text-primary-800 hover:bg-primary-100 whitespace-nowrap"
                        >
                          Set Price
                        </button>
                        @if (item.effective_status !== 'paused') {
                          <button
                            type="button"
                            [attr.data-testid]="'pause-price-btn-' + item.catalog_item_id"
                            (click)="openPauseModal(item)"
                            class="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800 hover:bg-amber-100 whitespace-nowrap"
                          >
                            Pause
                          </button>
                        }
                        <button
                          type="button"
                          [attr.data-testid]="'history-btn-' + item.catalog_item_id"
                          (click)="openHistoryModal(item)"
                          class="rounded-full border border-surface-300 bg-surface-0 px-2.5 py-1 text-[11px] font-medium text-surface-700 hover:bg-surface-50 whitespace-nowrap"
                        >
                          History
                        </button>
                      </div>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </div>

      <!-- Set Price / Pause Modal -->
      @if (editingItem(); as target) {
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-surface-900/50 p-4"
          role="dialog"
          aria-modal="true"
          data-testid="edit-lab-price-modal"
        >
          <div
            class="w-full max-w-md rounded-2xl bg-surface-0 p-6 shadow-xl border border-surface-200"
          >
            <h3 class="text-base font-semibold text-surface-900">
              {{ editMode() === 'pause' ? 'Pause Test for Lab' : 'Set Lab Price' }}
            </h3>
            <p class="mt-1 text-xs text-surface-500">
              {{ target.name }} ({{ target.code || target.catalog_item_id }})
            </p>

            @if (modalError()) {
              <div class="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {{ modalError() }}
              </div>
            }

            <div class="mt-4 space-y-3 text-xs">
              @if (editMode() === 'set') {
                <div>
                  <label for="priceRupees" class="block font-medium text-surface-700"
                    >Lab Price (INR) *</label
                  >
                  <input
                    id="priceRupees"
                    type="text"
                    inputmode="decimal"
                    placeholder="e.g. 350 or 350.50"
                    [ngModel]="priceRupeesInput()"
                    (ngModelChange)="priceRupeesInput.set($event)"
                    class="mt-1 block w-full rounded-lg border border-surface-300 bg-surface-0 p-2 text-surface-900"
                  />
                  <p class="mt-1 text-[11px] text-surface-500">
                    Customer pays ₹{{ formatRupees(target.customer_price_paise) }}.
                  </p>
                  @if (draftExceedsCustomer(target)) {
                    <p
                      data-testid="modal-exceeds-warning"
                      class="mt-1 rounded bg-red-50 p-2 text-[11px] font-medium text-red-700 border border-red-200"
                    >
                      Warning: this lab price is higher than the customer price (₹{{
                        formatRupees(target.customer_price_paise)
                      }}).
                    </p>
                  }
                </div>
              } @else {
                <p class="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
                  Pausing prevents new orders from being assigned to {{ lab()?.name }} for this item
                  from the start date onward. Existing prices stay in history.
                </p>
              }

              <div>
                <label for="priceStartsOn" class="block font-medium text-surface-700"
                  >Starts On (IST date) *</label
                >
                <input
                  id="priceStartsOn"
                  type="date"
                  [ngModel]="editStartsOn()"
                  (ngModelChange)="editStartsOn.set($event)"
                  class="mt-1 block w-full rounded-lg border border-surface-300 bg-surface-0 p-2 text-surface-900"
                />
              </div>
            </div>

            <div class="mt-5 flex justify-end gap-2">
              <button
                type="button"
                (click)="editingItem.set(null)"
                class="rounded-full border border-surface-300 px-4 py-1.5 text-xs font-medium text-surface-700"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="save-lab-price-btn"
                [disabled]="savingPrice()"
                (click)="submitPriceChange()"
                class="rounded-full bg-primary-600 px-4 py-1.5 text-xs font-medium text-surface-0 hover:bg-primary-700 disabled:opacity-50"
              >
                {{
                  savingPrice()
                    ? 'Saving...'
                    : editMode() === 'pause'
                      ? 'Confirm Pause'
                      : 'Save Price'
                }}
              </button>
            </div>
          </div>
        </div>
      }

      <!-- Price History Modal -->
      @if (historyOpen()) {
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-surface-900/50 p-4"
          role="dialog"
          aria-modal="true"
          data-testid="lab-price-history-modal"
        >
          <div
            class="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl bg-surface-0 p-6 shadow-xl border border-surface-200 space-y-4"
          >
            <div class="flex items-center justify-between border-b border-surface-200 pb-3">
              <div>
                <h3 class="text-base font-semibold text-surface-900">
                  Price History — {{ historyData()?.name || 'Loading...' }}
                </h3>
                @if (historyData()) {
                  <p class="text-xs text-surface-500 font-mono">
                    {{ historyData()!.code }} · Append-only audit trail
                  </p>
                }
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
                      <th class="px-3 py-2">Value / Status</th>
                      <th class="px-3 py-2">Added By</th>
                      <th class="px-3 py-2">Recorded At</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-surface-200">
                    @for (entry of h.entries; track entry.id) {
                      <tr>
                        <td class="px-3 py-2 font-mono text-surface-900">{{ entry.starts_on }}</td>
                        <td class="px-3 py-2">
                          @if (entry.paused) {
                            <span
                              class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200"
                            >
                              Paused
                            </span>
                          } @else if (entry.price_paise !== null) {
                            <span class="font-mono font-semibold text-surface-900">
                              ₹{{ formatRupees(entry.price_paise) }}
                            </span>
                          }
                        </td>
                        <td class="px-3 py-2 text-surface-700">
                          {{ entry.created_by_name || entry.created_by }}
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

      <!-- Change Result Mode Modal -->
      @if (editingResultModeItem(); as target) {
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-surface-900/50 p-4"
          role="dialog"
          aria-modal="true"
          data-testid="edit-result-mode-modal"
        >
          <div
            class="w-full max-w-md rounded-2xl bg-surface-0 p-6 shadow-xl border border-surface-200"
          >
            <h3 class="text-base font-semibold text-surface-900">Change How Results Come In</h3>
            <p class="mt-1 text-xs text-surface-500">
              {{ target.name }} ({{ target.code || target.catalog_item_id }})
            </p>

            @if (modeModalError()) {
              <div
                data-testid="result-mode-modal-error"
                class="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700"
              >
                {{ modeModalError() }}
              </div>
            }

            <div class="mt-4 space-y-3 text-xs">
              <div>
                <span class="block font-medium text-surface-700 mb-1.5">Result Mode *</span>
                <div class="grid grid-cols-2 gap-2">
                  <label
                    class="flex items-center gap-2 rounded-lg border p-2.5 cursor-pointer"
                    [class]="
                      resultModeChoice() === 'module'
                        ? 'border-primary-500 bg-primary-50/40'
                        : 'border-surface-300 bg-surface-0'
                    "
                  >
                    <input
                      type="radio"
                      name="resultModeChoice"
                      value="module"
                      data-testid="result-mode-radio-module"
                      [checked]="resultModeChoice() === 'module'"
                      (change)="resultModeChoice.set('module')"
                    />
                    <span class="font-medium text-surface-900">Forum module</span>
                  </label>
                  <label
                    class="flex items-center gap-2 rounded-lg border p-2.5 cursor-pointer"
                    [class]="
                      resultModeChoice() === 'pdf'
                        ? 'border-primary-500 bg-primary-50/40'
                        : 'border-surface-300 bg-surface-0'
                    "
                  >
                    <input
                      type="radio"
                      name="resultModeChoice"
                      value="pdf"
                      data-testid="result-mode-radio-pdf"
                      [checked]="resultModeChoice() === 'pdf'"
                      (change)="resultModeChoice.set('pdf')"
                    />
                    <span class="font-medium text-surface-900">Lab PDF</span>
                  </label>
                </div>
                @if (resultModeChoice() === 'module' && !target.module_setup_ready) {
                  <p
                    class="mt-1.5 rounded bg-amber-50 p-2 text-[11px] text-amber-900 border border-amber-200"
                  >
                    Warning: this test is not active with approved parameters and ranges in Forum
                    Lab setup yet. Saving Forum module will be refused until approved.
                  </p>
                }
              </div>

              <div>
                <label for="resultModeStartsAt" class="block font-medium text-surface-700">
                  Effective From (IST, optional — blank applies immediately)
                </label>
                <input
                  id="resultModeStartsAt"
                  type="datetime-local"
                  data-testid="result-mode-starts-at-input"
                  [ngModel]="modeStartsAtInput()"
                  (ngModelChange)="modeStartsAtInput.set($event)"
                  class="mt-1 block w-full rounded-lg border border-surface-300 bg-surface-0 p-2 text-surface-900"
                />
              </div>

              <div>
                <label for="resultModeReason" class="block font-medium text-surface-700">
                  Reason *
                </label>
                <textarea
                  id="resultModeReason"
                  rows="3"
                  maxlength="500"
                  placeholder="Why are you changing how this partner submits results?"
                  data-testid="result-mode-reason-input"
                  [ngModel]="modeReasonInput()"
                  (ngModelChange)="modeReasonInput.set($event)"
                  class="mt-1 block w-full rounded-lg border border-surface-300 bg-surface-0 p-2 text-surface-900"
                ></textarea>
              </div>
            </div>

            <div class="mt-5 flex justify-end gap-2">
              <button
                type="button"
                (click)="editingResultModeItem.set(null)"
                class="rounded-full border border-surface-300 px-4 py-1.5 text-xs font-medium text-surface-700"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="save-result-mode-btn"
                [disabled]="savingResultMode()"
                (click)="submitResultModeChange()"
                class="rounded-full bg-primary-600 px-4 py-1.5 text-xs font-medium text-surface-0 hover:bg-primary-700 disabled:opacity-50"
              >
                {{ savingResultMode() ? 'Saving...' : 'Save Mode' }}
              </button>
            </div>
          </div>
        </div>
      }

      <!-- Result Mode History Modal -->
      @if (modeHistoryOpen()) {
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-surface-900/50 p-4"
          role="dialog"
          aria-modal="true"
          data-testid="result-mode-history-modal"
        >
          <div
            class="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl bg-surface-0 p-6 shadow-xl border border-surface-200 space-y-4"
          >
            <div class="flex items-center justify-between border-b border-surface-200 pb-3">
              <div>
                <h3 class="text-base font-semibold text-surface-900">
                  Result Mode History — {{ modeHistoryData()?.name || 'Loading...' }}
                </h3>
                @if (modeHistoryData(); as mh) {
                  <p class="text-xs text-surface-500 font-mono">
                    {{ mh.code }} · Currently:
                    {{ mh.effective_mode === 'module' ? 'Forum module' : 'Lab PDF' }} · Default Lab
                    PDF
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
                      <th class="px-3 py-2">Set By</th>
                      <th class="px-3 py-2">Set At</th>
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
                        <td class="px-3 py-2 text-surface-700">
                          {{ entry.set_by_name || entry.set_by }}
                        </td>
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
export class LabPricesComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly labsService = inject(LabsService);
  private destroyed = false;

  readonly labId = signal('');
  readonly lab = signal<LabRecord | null>(null);
  readonly items = signal<AdminLabPriceItemDto[]>([]);
  readonly effectiveDateShown = signal('');
  readonly loading = signal(false);
  readonly errorMessage = signal('');
  readonly successMessage = signal('');

  readonly search = signal('');
  readonly kindFilter = signal<'' | 'test' | 'package'>('');
  readonly statusFilter = signal<'all' | 'priced' | 'missing' | 'paused'>('all');
  readonly asOfDate = signal('');
  readonly exceedsOnly = signal(false);

  readonly downloadingTemplate = signal(false);
  readonly uploadingImport = signal(false);
  readonly applyingImport = signal(false);
  readonly importDefaultStartsOn = signal('');
  readonly preview = signal<LabPriceImportPreviewResult | null>(null);

  readonly editingItem = signal<AdminLabPriceItemDto | null>(null);
  readonly editMode = signal<'set' | 'pause'>('set');
  readonly priceRupeesInput = signal('');
  readonly editStartsOn = signal('');
  readonly savingPrice = signal(false);
  readonly modalError = signal('');

  readonly historyOpen = signal(false);
  readonly historyLoading = signal(false);
  readonly historyData = signal<LabPriceHistoryResult | null>(null);

  readonly editingResultModeItem = signal<AdminLabPriceItemDto | null>(null);
  readonly resultModeChoice = signal<LabResultMode>('module');
  readonly modeReasonInput = signal('');
  readonly modeStartsAtInput = signal('');
  readonly savingResultMode = signal(false);
  readonly modeModalError = signal('');

  readonly modeHistoryOpen = signal(false);
  readonly modeHistoryLoading = signal(false);
  readonly modeHistoryData = signal<LabResultModeHistoryResult | null>(null);

  async ngOnInit(): Promise<void> {
    this.labId.set(this.route.snapshot.paramMap.get('labId') ?? '');
    await this.loadPrices();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
  }

  formatRupees(paise: number): string {
    return formatPaise(paise);
  }

  abs(value: number): number {
    return Math.abs(value);
  }

  formatRecordedAt(iso: string): string {
    return formatIstDate(iso);
  }

  messageText(code: string): string {
    return MESSAGE_LABELS[code] ?? code;
  }

  previewRowsToShow(rows: LabPriceImportRowPreviewDto[]): LabPriceImportRowPreviewDto[] {
    const actionable = rows.filter((r) => r.status !== 'unchanged');
    return actionable.length > 0 ? actionable : rows.slice(0, 50);
  }

  draftExceedsCustomer(item: AdminLabPriceItemDto): boolean {
    const paise = parseRupeesInputToPaise(this.priceRupeesInput());
    return paise !== null && paise > item.customer_price_paise;
  }

  async loadPrices(): Promise<void> {
    if (!this.labId()) return;
    this.loading.set(true);
    this.errorMessage.set('');
    try {
      const res = await this.labsService.listLabPrices(this.labId(), {
        search: this.search().trim() || undefined,
        kind: this.kindFilter() || undefined,
        status: this.statusFilter(),
        as_of: this.asOfDate() || undefined,
        exceeds_customer: this.exceedsOnly() ? true : undefined,
      });
      if (this.destroyed) return;
      this.lab.set(res.lab);
      this.items.set(res.items);
      this.effectiveDateShown.set(res.as_of_date);
      if (!this.asOfDate()) this.asOfDate.set(res.as_of_date);
      if (!this.importDefaultStartsOn()) this.importDefaultStartsOn.set(res.as_of_date);
    } catch (err: unknown) {
      if (!this.destroyed) {
        this.errorMessage.set(errorText(err, 'Failed to load lab prices'));
      }
    } finally {
      if (!this.destroyed) this.loading.set(false);
    }
  }

  openSetPriceModal(item: AdminLabPriceItemDto): void {
    this.editingItem.set(item);
    this.editMode.set('set');
    this.priceRupeesInput.set(
      item.effective_status === 'priced' && item.price_paise !== null
        ? (item.price_paise / 100).toFixed(2).replace(/\.00$/, '')
        : '',
    );
    this.editStartsOn.set(this.asOfDate() || this.effectiveDateShown());
    this.modalError.set('');
  }

  openPauseModal(item: AdminLabPriceItemDto): void {
    this.editingItem.set(item);
    this.editMode.set('pause');
    this.priceRupeesInput.set('');
    this.editStartsOn.set(this.asOfDate() || this.effectiveDateShown());
    this.modalError.set('');
  }

  async submitPriceChange(): Promise<void> {
    const target = this.editingItem();
    if (!target) return;
    this.modalError.set('');

    const startsOn = this.editStartsOn().trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startsOn)) {
      this.modalError.set('Enter a valid start date (YYYY-MM-DD).');
      return;
    }

    const paused = this.editMode() === 'pause';
    let pricePaise: number | null = null;
    if (!paused) {
      pricePaise = parseRupeesInputToPaise(this.priceRupeesInput());
      if (pricePaise === null) {
        this.modalError.set('Enter a positive INR amount (e.g. 350 or 350.50).');
        return;
      }
    }

    this.savingPrice.set(true);
    try {
      const saved = await this.labsService.setLabPrice(this.labId(), {
        catalog_item_id: target.catalog_item_id,
        paused,
        price_paise: paused ? null : pricePaise,
        starts_on: startsOn,
      });
      if (this.destroyed) return;
      this.editingItem.set(null);
      this.successMessage.set(
        paused
          ? `Paused ${target.name} effective ${startsOn}.`
          : saved.warning_exceeds_customer_price
            ? `Saved ₹${this.formatRupees(pricePaise!)} effective ${startsOn} (note: lab cost exceeds customer price).`
            : `Saved ₹${this.formatRupees(pricePaise!)} effective ${startsOn}.`,
      );
      await this.loadPrices();
    } catch (err: unknown) {
      if (!this.destroyed) {
        this.modalError.set(errorText(err, 'Failed to save price'));
      }
    } finally {
      if (!this.destroyed) this.savingPrice.set(false);
    }
  }

  async openHistoryModal(item: AdminLabPriceItemDto): Promise<void> {
    this.historyOpen.set(true);
    this.historyLoading.set(true);
    this.historyData.set(null);
    try {
      const res = await this.labsService.getLabPriceHistory(
        this.labId(),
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

  openResultModeModal(item: AdminLabPriceItemDto): void {
    this.editingResultModeItem.set(item);
    this.resultModeChoice.set(item.result_mode === 'module' ? 'pdf' : 'module');
    this.modeReasonInput.set('');
    this.modeStartsAtInput.set('');
    this.modeModalError.set('');
  }

  async submitResultModeChange(): Promise<void> {
    const target = this.editingResultModeItem();
    if (!target) return;
    this.modeModalError.set('');

    const reason = this.modeReasonInput().trim();
    if (reason.length < 3 || reason.length > 500) {
      this.modeModalError.set('Enter a reason between 3 and 500 characters.');
      return;
    }

    const rawStarts = this.modeStartsAtInput().trim();
    let startsAtIso: string | undefined;
    if (rawStarts !== '') {
      if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(rawStarts)) {
        startsAtIso = `${rawStarts}:00+05:30`;
      } else {
        this.modeModalError.set('Enter a valid start date and time.');
        return;
      }
    }

    const choice = this.resultModeChoice();
    this.savingResultMode.set(true);
    try {
      await this.labsService.setLabResultMode(this.labId(), {
        catalog_item_id: target.catalog_item_id,
        mode: choice,
        reason,
        ...(startsAtIso ? { starts_at: startsAtIso } : {}),
      });
      if (this.destroyed) return;
      this.editingResultModeItem.set(null);
      this.successMessage.set(
        `${target.name}: set to ${choice === 'module' ? 'Forum module' : 'Lab PDF'}.`,
      );
      await this.loadPrices();
    } catch (err: unknown) {
      if (!this.destroyed) {
        this.modeModalError.set(errorText(err, 'Failed to update result mode'));
      }
    } finally {
      if (!this.destroyed) this.savingResultMode.set(false);
    }
  }

  async openResultModeHistoryModal(item: AdminLabPriceItemDto): Promise<void> {
    this.modeHistoryOpen.set(true);
    this.modeHistoryLoading.set(true);
    this.modeHistoryData.set(null);
    try {
      const res = await this.labsService.getLabResultModeHistory(
        this.labId(),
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

  async downloadTemplate(): Promise<void> {
    this.downloadingTemplate.set(true);
    this.errorMessage.set('');
    try {
      const blob = await this.labsService.downloadLabPricesTemplate(this.labId());
      if (this.destroyed) return;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `lab-prices-${this.lab()?.code || 'template'}.xlsx`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      if (!this.destroyed) {
        this.errorMessage.set(errorText(err, 'Failed to download Excel template'));
      }
    } finally {
      if (!this.destroyed) this.downloadingTemplate.set(false);
    }
  }

  async onImportFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;

    this.errorMessage.set('');
    this.successMessage.set('');
    this.preview.set(null);

    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      this.errorMessage.set('Select an Excel workbook (.xlsx).');
      return;
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      this.errorMessage.set('Selected file exceeds the 2 MB limit.');
      return;
    }

    this.uploadingImport.set(true);
    try {
      const res = await this.labsService.previewLabPricesImport(
        this.labId(),
        file,
        this.importDefaultStartsOn() || undefined,
      );
      if (!this.destroyed) this.preview.set(res);
    } catch (err: unknown) {
      if (!this.destroyed) {
        this.errorMessage.set(errorText(err, 'Failed to preview Excel upload'));
      }
    } finally {
      if (!this.destroyed) this.uploadingImport.set(false);
    }
  }

  async applyImport(importId: string): Promise<void> {
    this.applyingImport.set(true);
    this.errorMessage.set('');
    try {
      const res = await this.labsService.applyLabPricesImport(this.labId(), importId);
      if (this.destroyed) return;
      if (res.kind === 'import_applied') {
        this.preview.set(null);
        this.successMessage.set(
          `Applied ${res.counts.applied_count} price update(s) (${res.counts.new_count} new, ${res.counts.changed_count} changed).`,
        );
        await this.loadPrices();
      } else {
        this.errorMessage.set(`Import could not be applied: ${res.kind.replace(/_/g, ' ')}`);
      }
    } catch (err: unknown) {
      if (!this.destroyed) {
        this.errorMessage.set(errorText(err, 'Failed to apply price import'));
      }
    } finally {
      if (!this.destroyed) this.applyingImport.set(false);
    }
  }
}
