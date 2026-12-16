import { CommonModule } from '@angular/common';
import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { errorText } from '../../../../core/api/error-text';
import { formatIstDate } from '../../../../shared/utils/ist-date';
import { formatPaise } from '../../../../shared/utils/money';
import {
  BookingsService,
  type AssignedLabSummary,
  type OrderLabAssignmentOptionsResult,
  type OrderLabOptionDto,
} from '../../services/bookings.service';

@Component({
  selector: 'app-assign-lab-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    @if (visible) {
      <div
        class="fixed inset-0 z-50 flex items-center justify-center bg-surface-900/50 p-4"
        role="dialog"
        aria-modal="true"
        data-testid="assign-lab-modal"
      >
        <div
          class="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-surface-0 p-6 shadow-xl border border-surface-200 space-y-4"
        >
          <div class="flex items-center justify-between border-b border-surface-200 pb-3">
            <div>
              <h3 class="text-base font-semibold text-surface-900">
                Assign Lab {{ options()?.booking_ref ? '— ' + options()!.booking_ref : '' }}
              </h3>
              <p class="text-xs text-surface-500">
                Choose an active lab with active pricing for every test in this order.
              </p>
            </div>
            <button
              type="button"
              (click)="close()"
              class="rounded-lg p-1.5 text-surface-400 hover:bg-surface-100"
              aria-label="Close modal"
            >
              <i class="pi pi-times"></i>
            </button>
          </div>

          @if (loading()) {
            <div class="p-8 text-center text-xs text-surface-500">
              Loading eligible labs and test pricing...
            </div>
          } @else if (errorMessage()) {
            <div class="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {{ errorMessage() }}
            </div>
          } @else if (options(); as opts) {
            <div
              class="rounded-xl border border-surface-200 bg-surface-50 p-3 text-xs flex flex-wrap items-center justify-between gap-2"
            >
              @if (opts.collection?.pincode) {
                <div class="w-full" data-testid="assign-lab-customer-place">
                  <span class="text-surface-500">Customer:</span>
                  <strong class="ml-1 text-surface-900">{{
                    opts.collection!.area
                      ? opts.collection!.area + ', ' + opts.collection!.pincode
                      : opts.collection!.pincode
                  }}</strong>
                </div>
              }
              <div>
                <span class="text-surface-500">Current lab:</span>
                <strong class="ml-1 text-surface-900">{{ opts.current_lab.name }}</strong>
                <span class="ml-2 text-surface-500">· Attempt {{ opts.attempt }}</span>
              </div>
              <span class="font-mono text-[11px] text-surface-500">
                Pricing date (IST): {{ opts.pricing_ist_date }}
              </span>
            </div>

            @if (!opts.can_assign) {
              <div
                data-testid="lab-assignment-locked-banner"
                class="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"
              >
                @if (opts.lock_reason === 'tube_received') {
                  Sample tube already received for this attempt. Lab assignment cannot be changed
                  unless a recollection is booked.
                } @else if (opts.lock_reason === 'awaiting_recollection') {
                  Waiting for customer recollection to be booked before reassigning.
                } @else {
                  Lab assignment is locked in the order's current status.
                }
              </div>
            }

            <div class="space-y-2">
              <div class="text-xs font-semibold text-surface-700">Active Labs</div>
              @if (noLabLocations(opts)) {
                <p data-testid="assign-lab-no-locations" class="text-[11px] text-surface-500">
                  Add a pincode or map location to your labs (Labs → lab) to see the nearest lab.
                </p>
              }
              @for (option of opts.labs; track option.lab.id) {
                <label
                  class="block rounded-xl border p-3 text-xs transition-colors"
                  [class]="
                    !option.eligible || !opts.can_assign
                      ? 'border-surface-200 bg-surface-50 opacity-75 cursor-not-allowed'
                      : selectedLabId() === option.lab.id
                        ? 'border-primary-500 bg-primary-50/40 cursor-pointer'
                        : 'border-surface-200 bg-surface-0 hover:border-primary-300 cursor-pointer'
                  "
                >
                  <div class="flex items-start justify-between gap-2">
                    <div class="flex items-start gap-2.5">
                      <input
                        type="radio"
                        name="assignedLabOption"
                        [value]="option.lab.id"
                        [checked]="selectedLabId() === option.lab.id"
                        [disabled]="!option.eligible || !opts.can_assign"
                        (change)="selectedLabId.set(option.lab.id)"
                        class="mt-0.5"
                      />
                      <div>
                        <div
                          class="font-semibold text-surface-900 flex flex-wrap items-center gap-1.5"
                        >
                          <span>{{ option.lab.name }}</span>
                          <span
                            class="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-surface-100 text-surface-700 border border-surface-200"
                          >
                            {{ option.lab.kind === 'own' ? 'Forum Own' : 'Partner' }}
                          </span>
                          @if (option.recommended) {
                            <span
                              data-testid="lab-option-nearest"
                              class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-primary-600 text-surface-0"
                            >
                              Nearest
                            </span>
                          }
                          @if (option.is_current) {
                            <span
                              class="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200"
                            >
                              Current
                            </span>
                          }
                        </div>
                        <div class="font-mono text-[11px] text-surface-500">
                          {{ option.lab.code }}
                        </div>
                        <div data-testid="lab-option-place" class="text-[11px] text-surface-600">
                          {{ formatLabPlace(option) }}
                          @if (formatDistance(option); as distance) {
                            <span class="ml-1 font-medium text-surface-800">· {{ distance }}</span>
                          }
                        </div>

                        @if (option.missing_tests.length > 0) {
                          <div
                            data-testid="lab-option-missing-tests"
                            class="mt-1.5 text-[11px] text-red-700"
                          >
                            Missing prices: {{ formatMissingTests(option) }}
                          </div>
                        }
                      </div>
                    </div>

                    <div class="text-right font-mono text-surface-800">
                      @if (option.estimated_total_paise !== null) {
                        <span>₹{{ formatRupees(option.estimated_total_paise) }}</span>
                      } @else if (option.lab.kind === 'own') {
                        <span class="text-surface-500 text-[11px]">In-house</span>
                      }
                    </div>
                  </div>
                </label>
              }
            </div>

            @if (needsReason(opts)) {
              <div class="space-y-1 text-xs">
                <label for="labMoveReason" class="block font-medium text-surface-700">
                  Reason for moving order to another lab *
                </label>
                <input
                  id="labMoveReason"
                  data-testid="lab-move-reason-input"
                  type="text"
                  maxlength="300"
                  placeholder="e.g. Partner capacity full today (min 3 characters)"
                  [ngModel]="reasonInput()"
                  (ngModelChange)="reasonInput.set($event)"
                  class="block w-full rounded-lg border border-surface-300 bg-surface-0 p-2 text-surface-900"
                />
              </div>
            }

            @if (opts.history.length > 0) {
              <div class="pt-2 border-t border-surface-200 space-y-2">
                <div class="text-[11px] font-semibold uppercase tracking-wider text-surface-500">
                  Assignment History
                </div>
                <div class="space-y-1.5 text-xs">
                  @for (h of opts.history; track h.id) {
                    <div class="rounded-lg bg-surface-50 border border-surface-200 p-2.5">
                      <div class="flex items-center justify-between">
                        <span class="font-medium text-surface-900">
                          Attempt {{ h.attempt }} → {{ h.lab.name }}
                        </span>
                        <span class="font-mono text-[11px] text-surface-500">
                          {{ formatTime(h.assigned_at) }}
                        </span>
                      </div>
                      @if (h.reason) {
                        <div class="text-[11px] text-surface-600 mt-0.5">
                          Reason: {{ h.reason }}
                        </div>
                      }
                    </div>
                  }
                </div>
              </div>
            }

            @if (submitError()) {
              <div class="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {{ submitError() }}
              </div>
            }

            <div class="flex justify-end gap-2 pt-2 border-t border-surface-200">
              <button
                type="button"
                (click)="close()"
                class="rounded-full border border-surface-300 px-4 py-1.5 text-xs font-medium text-surface-700"
              >
                Close
              </button>
              @if (opts.can_assign) {
                <button
                  type="button"
                  data-testid="confirm-assign-lab-btn"
                  [disabled]="
                    saving() || !selectedLabId() || selectedLabId() === opts.current_lab.id
                  "
                  (click)="submit()"
                  class="rounded-full bg-primary-600 px-4 py-1.5 text-xs font-medium text-surface-0 hover:bg-primary-700 disabled:opacity-50"
                >
                  {{ saving() ? 'Saving...' : 'Save Lab Assignment' }}
                </button>
              }
            </div>
          }
        </div>
      </div>
    }
  `,
})
export class AssignLabModalComponent implements OnChanges {
  private readonly bookingsService = inject(BookingsService);

  @Input() visible = false;
  @Input() orderId: string | null = null;
  @Output() readonly visibleChange = new EventEmitter<boolean>();
  @Output() readonly assigned = new EventEmitter<AssignedLabSummary>();

  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly errorMessage = signal('');
  readonly submitError = signal('');
  readonly options = signal<OrderLabAssignmentOptionsResult | null>(null);
  readonly selectedLabId = signal('');
  readonly reasonInput = signal('');

  ngOnChanges(changes: SimpleChanges): void {
    if ((changes['visible'] || changes['orderId']) && this.visible && this.orderId) {
      void this.loadOptions();
    }
  }

  formatRupees(paise: number): string {
    return formatPaise(paise);
  }

  formatTime(iso: string): string {
    return formatIstDate(iso);
  }

  formatLabPlace(opt: OrderLabOptionDto): string {
    const parts = [opt.city, opt.pincode].filter((p): p is string => !!p && p.trim() !== '');
    return parts.length > 0 ? parts.join(', ') : 'Location not set';
  }

  formatDistance(opt: OrderLabOptionDto): string | null {
    switch (opt.distance_basis) {
      case 'exact':
        return opt.distance_km != null ? `≈ ${opt.distance_km.toFixed(1)} km` : null;
      case 'pincode':
        return opt.distance_km != null ? `≈ ${opt.distance_km.toFixed(1)} km (by pincode)` : null;
      case 'same_pincode':
        return 'Same pincode';
      default:
        return null;
    }
  }

  noLabLocations(opts: OrderLabAssignmentOptionsResult): boolean {
    return (
      opts.labs.length > 0 &&
      opts.labs.every((o) => !o.pincode && (o.distance_basis ?? 'unknown') === 'unknown')
    );
  }

  formatMissingTests(opt: OrderLabOptionDto): string {
    return opt.missing_tests
      .map((m) =>
        m.parent_package_name
          ? `${m.name} in ${m.parent_package_name} (${m.reason})`
          : `${m.name} (${m.reason})`,
      )
      .join(', ');
  }

  needsReason(opts: OrderLabAssignmentOptionsResult): boolean {
    return (
      opts.can_assign &&
      opts.history.length > 0 &&
      !!this.selectedLabId() &&
      this.selectedLabId() !== opts.current_lab.id
    );
  }

  async loadOptions(): Promise<void> {
    if (!this.orderId) return;
    this.loading.set(true);
    this.errorMessage.set('');
    this.submitError.set('');
    this.reasonInput.set('');
    try {
      const res = await this.bookingsService.getLabAssignmentOptions(this.orderId);
      this.options.set(res);
      this.selectedLabId.set(res.current_lab.id);
    } catch (err: unknown) {
      this.errorMessage.set(errorText(err, 'Failed to load lab assignment options'));
    } finally {
      this.loading.set(false);
    }
  }

  async submit(): Promise<void> {
    const opts = this.options();
    if (!this.orderId || !opts || !this.selectedLabId()) return;
    this.submitError.set('');

    const reason = this.reasonInput().trim();
    if (this.needsReason(opts) && reason.length < 3) {
      this.submitError.set('Enter a reason (at least 3 characters) when moving to another lab.');
      return;
    }

    this.saving.set(true);
    try {
      const res = await this.bookingsService.assignOrderLab(this.orderId, {
        lab_id: this.selectedLabId(),
        ...(reason ? { reason } : {}),
      });
      this.assigned.emit(res.assigned_lab);
      this.close();
    } catch (err: unknown) {
      this.submitError.set(errorText(err, 'Failed to assign lab'));
    } finally {
      this.saving.set(false);
    }
  }

  close(): void {
    this.visible = false;
    this.visibleChange.emit(false);
  }
}
