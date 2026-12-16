import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { errorText } from '../../../core/api/error-text';
import { StaffStateService } from '../../../core/state/staff-state.service';
import { type LabMissingPriceItemDto, type LabRecord, LabsService } from '../services/labs.service';

@Component({
  selector: 'app-missing-prices',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  template: `
    <div class="admin-page space-y-6">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="text-xl font-bold text-surface-900">Price missing</h2>
          <p class="text-xs text-surface-500">
            Partner sample tubes received without an active price on the receipt date. No charge row
            was written until pricing is added.
          </p>
        </div>

        <button
          type="button"
          data-testid="refresh-missing-prices-btn"
          [disabled]="loading()"
          (click)="loadData()"
          class="rounded-full border border-surface-300 bg-surface-0 px-3.5 py-1.5 text-xs font-medium text-surface-700 hover:bg-surface-50 disabled:opacity-50"
        >
          Refresh
        </button>
      </div>

      @if (errorMessage()) {
        <div
          role="alert"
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
          <div class="flex flex-wrap items-center gap-3 text-xs">
            @if (isSuperAdmin()) {
              <label class="inline-flex items-center gap-2 text-surface-700">
                <span>Lab:</span>
                <select
                  aria-label="Filter by partner lab"
                  data-testid="missing-prices-lab-filter"
                  [ngModel]="selectedLabId()"
                  (ngModelChange)="selectedLabId.set($event); loadItems()"
                  class="rounded-lg border border-surface-300 bg-surface-0 px-2.5 py-1 text-xs text-surface-900"
                >
                  <option value="">All partner labs</option>
                  @for (l of labs(); track l.id) {
                    <option [value]="l.id">{{ l.name }}</option>
                  }
                </select>
              </label>
            }
          </div>

          <span class="text-[11px] text-surface-500">
            {{ items().length }} unpriced receipt item(s)
          </span>
        </div>

        @if (loading()) {
          <div class="p-8 text-center text-xs text-surface-500">Loading missing prices...</div>
        } @else if (items().length === 0) {
          <div data-testid="missing-prices-empty" class="p-8 text-center text-xs text-surface-500">
            No received samples are missing a lab price.
          </div>
        } @else {
          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse text-xs">
              <thead>
                <tr
                  class="border-b border-surface-200 bg-surface-50 text-[11px] font-semibold uppercase tracking-wider text-surface-500"
                >
                  <th class="px-4 py-3">Booking</th>
                  <th class="px-4 py-3">Lab</th>
                  <th class="px-4 py-3">Tube</th>
                  <th class="px-4 py-3">Test</th>
                  <th class="px-4 py-3">Receipt Date (IST)</th>
                  <th class="px-4 py-3">Status</th>
                  @if (isSuperAdmin()) {
                    <th class="px-4 py-3 text-right">Action</th>
                  }
                </tr>
              </thead>
              <tbody class="divide-y divide-surface-200">
                @for (row of items(); track row.id) {
                  <tr data-testid="missing-price-row">
                    <td class="px-4 py-3">
                      <div class="font-semibold text-surface-900">{{ row.booking_ref }}</div>
                      <div class="font-mono text-[11px] text-surface-500">
                        {{ row.patient_code }}
                        @if (row.attempt > 1) {
                          <span> · Attempt {{ row.attempt }}</span>
                        }
                      </div>
                    </td>
                    <td class="px-4 py-3 font-medium text-surface-800">{{ row.lab.name }}</td>
                    <td class="px-4 py-3 font-mono text-surface-700">{{ row.tube_code }}</td>
                    <td class="px-4 py-3">
                      <div class="font-medium text-surface-900">{{ row.test_name }}</div>
                      <div class="text-[11px] text-surface-500">
                        <span class="font-mono">{{ row.test_code || '(no code)' }}</span>
                        @if (row.parent_package_name) {
                          <span> · Package: {{ row.parent_package_name }}</span>
                        }
                      </div>
                    </td>
                    <td class="px-4 py-3 font-mono text-surface-600">{{ row.price_ist_date }}</td>
                    <td class="px-4 py-3">
                      <span
                        class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border"
                        [class]="
                          row.has_price_now
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        "
                      >
                        {{ row.has_price_now ? 'Catalog price added' : 'Price missing' }}
                      </span>
                    </td>
                    @if (isSuperAdmin()) {
                      <td class="px-4 py-3 text-right whitespace-nowrap">
                        <a
                          [routerLink]="['/labs', row.lab.id, 'prices']"
                          class="inline-flex items-center rounded-full border border-primary-300 bg-primary-50 px-3 py-1 text-[11px] font-medium text-primary-800 hover:bg-primary-100"
                        >
                          Set Price
                        </a>
                      </td>
                    }
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </div>
    </div>
  `,
})
export class MissingPricesComponent implements OnInit, OnDestroy {
  private readonly labsService = inject(LabsService);
  private readonly staffState = inject(StaffStateService);
  private destroyed = false;

  readonly isSuperAdmin = computed(() => this.staffState.roles().includes('super_admin'));
  readonly labs = signal<LabRecord[]>([]);
  readonly items = signal<LabMissingPriceItemDto[]>([]);
  readonly selectedLabId = signal('');
  readonly loading = signal(false);
  readonly errorMessage = signal('');

  async ngOnInit(): Promise<void> {
    await this.loadData();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
  }

  async loadData(): Promise<void> {
    if (this.isSuperAdmin()) {
      try {
        const res = await this.labsService.listLabs({ kind: 'partner' });
        if (!this.destroyed) {
          this.labs.set(res.labs);
        }
      } catch {
        // Non-blocking: items list still loads independently.
      }
    }
    await this.loadItems();
  }

  async loadItems(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set('');
    try {
      const res = await this.labsService.listMissingPrices({
        labId: this.selectedLabId() || undefined,
      });
      if (!this.destroyed) {
        this.items.set(res.items);
      }
    } catch (err: unknown) {
      if (!this.destroyed) {
        this.errorMessage.set(errorText(err, 'Failed to load missing prices'));
      }
    } finally {
      if (!this.destroyed) {
        this.loading.set(false);
      }
    }
  }
}
