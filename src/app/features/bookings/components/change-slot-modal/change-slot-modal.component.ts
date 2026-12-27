import { CommonModule } from '@angular/common';
import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { errorText } from '../../../../core/api/error-text';
import { formatIstDate } from '../../../../shared/utils/ist-date';
import {
  BookingsService,
  type CollectionSlot,
  type CollectionSlotDay,
  needsNewCollection,
} from '../../services/bookings.service';

/** The booking whose time changes, as both the Bookings and the Dispatch rows can give it. */
export interface ChangeSlotBooking {
  order_id: string;
  booking_ref: string;
  status: string;
  pincode: string;
  slot_starts_at: string;
}

/** The new time of a booking, as it was saved. */
export interface NewSlot {
  /** A sentence for the page to show: which booking, and its new time. */
  message: string;
  slot_starts_at: string;
  slot_ends_at: string;
}

/**
 * Gives a booking a new collection time (audit H5): moves a visit, or books the new collection after a failed visit
 * or a rejected sample. The server decides which from the booking's status and checks the slot again.
 *
 * The assign window opens it first for a visit whose day is over, with a `slotNote` that says why and one more
 * button, `slotAction`.
 */
@Component({
  selector: 'app-change-slot-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    @if (visible && booking) {
      <div
        class="fixed inset-0 z-50 flex items-center justify-center bg-surface-900/50 p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="change-slot-title"
        data-testid="change-slot-modal"
      >
        <div
          class="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-surface-0 p-6 shadow-xl border border-surface-200 space-y-4"
        >
          <div class="flex items-center justify-between border-b border-surface-200 pb-3">
            <div>
              <h3 id="change-slot-title" class="text-base font-semibold text-surface-900">
                {{ isNewCollection() ? 'Book a new collection' : 'Change collection time' }} —
                {{ booking.booking_ref }}
              </h3>
              <p class="text-xs text-surface-500">
                {{ isNewCollection() ? 'Last visit' : 'Current time' }}:
                {{ formatTime(booking.slot_starts_at) }} · Pincode {{ booking.pincode }}
              </p>
            </div>
            <button
              type="button"
              (click)="close()"
              [disabled]="saving()"
              class="rounded-lg p-1.5 text-surface-400 hover:bg-surface-100"
              aria-label="Close dialog"
            >
              <i class="pi pi-times"></i>
            </button>
          </div>

          <ng-content select="[slotNote]" />

          @if (loading()) {
            <div class="p-8 text-center text-xs text-surface-500">Loading open times...</div>
          } @else if (loadError()) {
            <div
              class="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700"
              role="alert"
            >
              {{ loadError() }}
              <button type="button" class="ml-2 font-semibold underline" (click)="loadSlots()">
                Try again
              </button>
            </div>
          } @else if (openDays().length === 0) {
            <div
              class="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"
              data-testid="change-slot-none"
            >
              No open collection times for this pincode in the next days.
            </div>
          } @else {
            <div>
              <label
                for="change-slot-day"
                class="block text-xs font-semibold text-surface-700 mb-1"
              >
                Day
              </label>
              <select
                id="change-slot-day"
                [ngModel]="activeDay()?.day_key"
                (ngModelChange)="pickDay($event)"
                [disabled]="saving()"
                class="w-full px-3 py-2 rounded-xl border border-surface-300 text-sm bg-white"
              >
                @for (day of openDays(); track day.day_key) {
                  <option [value]="day.day_key">
                    {{ day.slots[0].starts_at | date: 'EEE, d MMM' : '+0530' }}
                  </option>
                }
              </select>
            </div>
            <div class="flex flex-wrap gap-2" role="group" aria-label="Collection time">
              @for (slot of activeDay()?.slots ?? []; track slot.id) {
                <button
                  type="button"
                  data-testid="change-slot-time"
                  [attr.aria-pressed]="selectedId() === slot.id"
                  [disabled]="saving()"
                  (click)="selectedId.set(slot.id)"
                  class="rounded-full border px-3 py-1.5 text-xs font-medium transition-colors"
                  [class]="
                    selectedId() === slot.id
                      ? 'border-primary-600 bg-primary-600 text-surface-0'
                      : 'border-surface-300 bg-white text-surface-800 hover:bg-surface-50'
                  "
                >
                  {{ slot.starts_at | date: 'h:mm a' : '+0530' }} -
                  {{ slot.ends_at | date: 'h:mm a' : '+0530' }} ({{ slot.capacity_left }} left)
                </button>
              }
            </div>
            <p class="text-xs text-surface-500">
              The customer is told the new time. The booking then needs a phlebotomist again.
            </p>
          }

          @if (submitError()) {
            <div
              class="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700"
              role="alert"
              data-testid="change-slot-error"
            >
              {{ submitError() }}
            </div>
          }

          <div class="flex flex-wrap justify-end gap-2 pt-2 border-t border-surface-200">
            <button
              type="button"
              (click)="close()"
              [disabled]="saving()"
              class="rounded-full border border-surface-300 px-4 py-1.5 text-xs font-medium text-surface-700"
            >
              Close
            </button>
            <ng-content select="[slotAction]" />
            <button
              type="button"
              data-testid="confirm-change-slot"
              [disabled]="saving() || !selectedId()"
              (click)="submit()"
              class="rounded-full bg-primary-600 px-4 py-1.5 text-xs font-medium text-surface-0 hover:bg-primary-700 disabled:opacity-50"
            >
              {{ saving() ? 'Saving...' : 'Save new time' }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
})
export class ChangeSlotModalComponent implements OnChanges, OnDestroy {
  private readonly bookingsService = inject(BookingsService);

  @Input() visible = false;
  @Input() booking: ChangeSlotBooking | null = null;
  @Output() readonly visibleChange = new EventEmitter<boolean>();
  @Output() readonly changed = new EventEmitter<NewSlot>();

  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly loadError = signal('');
  readonly submitError = signal('');
  readonly days = signal<CollectionSlotDay[]>([]);
  readonly chosenDay = signal('');
  readonly selectedId = signal('');
  readonly formatTime = formatIstDate;

  /** Days with at least one open time other than the booking's own. */
  readonly openDays = computed(() =>
    this.days()
      .map((day) => ({ ...day, slots: day.slots.filter((slot) => this.isOpen(slot)) }))
      .filter((day) => day.slots.length > 0),
  );
  readonly activeDay = computed(
    () =>
      this.openDays().find((day) => day.day_key === this.chosenDay()) ?? this.openDays()[0] ?? null,
  );

  /** Closing or switching the booking drops answers that are still on their way. */
  private generation = 0;

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['visible'] && !changes['booking']) return;
    this.generation++;
    this.saving.set(false);
    this.submitError.set('');
    this.days.set([]);
    if (this.visible && this.booking) void this.loadSlots();
  }

  ngOnDestroy(): void {
    this.generation++;
  }

  isNewCollection(): boolean {
    return !!this.booking && needsNewCollection(this.booking.status);
  }

  private isOpen(slot: CollectionSlot): boolean {
    return (
      slot.capacity_left > 0 &&
      Date.parse(slot.starts_at) !== Date.parse(this.booking?.slot_starts_at ?? '')
    );
  }

  pickDay(dayKey: string): void {
    this.chosenDay.set(dayKey);
    this.selectedId.set('');
  }

  async loadSlots(): Promise<void> {
    if (!this.booking) return;
    const generation = this.generation;
    this.loading.set(true);
    this.loadError.set('');
    this.selectedId.set('');
    try {
      const days = await this.bookingsService.getOpenSlots(this.booking.pincode);
      if (generation === this.generation) this.days.set(days);
    } catch (err: unknown) {
      if (generation === this.generation) {
        this.loadError.set(errorText(err, 'Failed to load the open times'));
      }
    } finally {
      if (generation === this.generation) this.loading.set(false);
    }
  }

  async submit(): Promise<void> {
    const booking = this.booking;
    const slotId = this.selectedId();
    if (!booking || !slotId || this.saving()) return;
    const generation = this.generation;
    this.saving.set(true);
    this.submitError.set('');
    try {
      const res = await this.bookingsService.changeSlot(booking.order_id, slotId);
      if (generation !== this.generation) return;
      if (res.kind === 'slot_changed' && res.slot_starts_at && res.slot_ends_at) {
        this.changed.emit({
          message: `${booking.booking_ref} is now booked for ${formatIstDate(res.slot_starts_at)}. Assign a phlebotomist.`,
          slot_starts_at: res.slot_starts_at,
          slot_ends_at: res.slot_ends_at,
        });
        this.close();
        return;
      }
      if (res.kind === 'slot_unavailable') {
        this.submitError.set('That time was just taken. Pick another time.');
        await this.loadSlots();
        return;
      }
      this.submitError.set(
        'This booking changed and cannot be given a new time now. Close this and refresh the list.',
      );
    } catch (err: unknown) {
      if (generation === this.generation) {
        this.submitError.set(
          errorText(err, 'Could not save the new time. Refresh the list to check the booking.'),
        );
      }
    } finally {
      if (generation === this.generation) this.saving.set(false);
    }
  }

  close(): void {
    this.generation++;
    this.saving.set(false);
    this.visible = false;
    this.visibleChange.emit(false);
  }
}
