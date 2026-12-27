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
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DispatchService, DispatchVisit, DispatchPhlebotomistRosterItem } from './dispatch.service';
import {
  ChangeSlotBooking,
  ChangeSlotModalComponent,
  NewSlot,
} from '../bookings/components/change-slot-modal/change-slot-modal.component';
import { canChangeSlot, eventRefusalText } from '../bookings/services/bookings.service';
import { errorText } from '../../core/api/error-text';
import { todayIstDayKey } from '../../shared/utils/ist-date';

/** What this window needs to know about a visit; Dispatch and Bookings both open it. */
export interface AssignableVisit {
  order_id: string;
  booking_ref: string;
  status: string;
  slot_starts_at: string;
  slot_ends_at: string;
  address: { area: string; pincode: string };
  patients: readonly { first_name: string }[];
  assignee: { member_id: string; display_name: string } | null;
}

/** A visit in one of these states still takes the phlebotomist's time. */
const BUSY_STATUSES: readonly string[] = ['phlebotomist_assigned', 'on_the_way', 'arrived'];

/** The day in India on which the visit is booked. */
function bookedDay(visit: AssignableVisit): string {
  return todayIstDayKey(new Date(visit.slot_starts_at));
}

/** Nobody can be there on time any more. */
function isDayOver(visit: AssignableVisit): boolean {
  return bookedDay(visit) < todayIstDayKey();
}

/** The day whose visits and days off count: a late visit is done today. */
function workDay(visit: AssignableVisit): string {
  return isDayOver(visit) ? todayIstDayKey() : bookedDay(visit);
}

/**
 * Chooses the phlebotomist of a visit. When the day of the visit is over, it asks for a new time first (owner,
 * 2026-12-26): the customer would else go on seeing the old one.
 */
@Component({
  selector: 'app-assign-phlebotomist-modal',
  standalone: true,
  imports: [ChangeSlotModalComponent, CommonModule, FormsModule],
  templateUrl: './assign-phlebotomist-modal.component.html',
})
export class AssignPhlebotomistModalComponent implements OnChanges, OnDestroy {
  private readonly dispatchService = inject(DispatchService);

  @Input() visit: AssignableVisit | null = null;
  @Input() visible = false;
  @Output() readonly visibleChange = new EventEmitter<boolean>();
  @Output() readonly assigned = new EventEmitter<void>();
  /** Closed with a new time but without a phlebotomist: a sentence for the page to show. */
  @Output() readonly slotChanged = new EventEmitter<string>();

  readonly isDayOver = isDayOver;
  /** The visit that needs a new time before the phlebotomist; null once that is settled. */
  readonly needsTime = signal<ChangeSlotBooking | null>(null);
  readonly newSlot = signal<NewSlot | null>(null);
  readonly phlebotomists = signal<DispatchPhlebotomistRosterItem[]>([]);
  readonly selectedPhleboMemberId = signal<string>('');
  readonly isSubmitting = signal<boolean>(false);
  readonly isLoading = signal<boolean>(false);
  readonly errorMessage = signal<string>('');
  /** Other open visits whose time overlaps this one. Null while unknown (loading, or it failed). */
  readonly sameTimeVisits = signal<DispatchVisit[] | null>(null);
  readonly sameTimeCheckFailed = signal<boolean>(false);
  readonly clashes = computed(() => this.clashesOf(this.selectedPhleboMemberId()));

  private generation = 0;
  ngOnDestroy(): void {
    this.generation++;
  }

  async ngOnChanges(changes: SimpleChanges): Promise<void> {
    if (changes['visible'] || changes['visit']) {
      this.generation++;
      this.phlebotomists.set([]);
      this.isSubmitting.set(false);
      this.isLoading.set(false);
      this.selectedPhleboMemberId.set('');
      this.sameTimeVisits.set(null);
      this.sameTimeCheckFailed.set(false);
      this.newSlot.set(null);
      this.needsTime.set(null);
      const visit = this.visit;
      if (!this.visible || !visit) return;
      this.errorMessage.set('');
      if (isDayOver(visit) && canChangeSlot(visit.status)) {
        this.needsTime.set({ ...visit, pincode: visit.address.pincode });
        return;
      }
      await this.loadPeople();
    }
  }

  onNewTime(slot: NewSlot): void {
    this.newSlot.set(slot);
    // The new time took the visit from whoever had it.
    this.visit = {
      ...this.visit!,
      status: 'confirmed',
      slot_starts_at: slot.slot_starts_at,
      slot_ends_at: slot.slot_ends_at,
      assignee: null,
    };
    this.choosePhlebotomist();
  }

  choosePhlebotomist(): void {
    this.needsTime.set(null);
    void this.loadPeople();
  }

  /** The window for the time also closes after it saved one; then the choice of the phlebotomist goes on. */
  onTimeWindowClosed(): void {
    if (this.needsTime()) this.close();
  }

  private async loadPeople(): Promise<void> {
    this.selectedPhleboMemberId.set(this.visit?.assignee?.member_id || '');
    await Promise.all([this.loadRoster(), this.loadSameTimeVisits()]);
  }

  async loadRoster(): Promise<void> {
    const generation = this.generation;
    const visit = this.visit;
    if (!visit) return;
    this.phlebotomists.set([]);
    this.isLoading.set(true);
    try {
      const res = await this.dispatchService.getPhlebotomistsRoster(workDay(visit));
      if (generation === this.generation) this.phlebotomists.set(res.phlebotomists);
    } catch (err: unknown) {
      if (generation === this.generation)
        this.errorMessage.set(errorText(err, 'Failed to load phlebotomist roster'));
    } finally {
      if (generation === this.generation) this.isLoading.set(false);
    }
  }

  /** Two people can be booked at one time on purpose (same building), so this only warns. */
  private async loadSameTimeVisits(): Promise<void> {
    const generation = this.generation;
    const visit = this.visit;
    // Nobody is busy at a time that is over.
    if (!visit || isDayOver(visit)) return;
    const starts = Date.parse(visit.slot_starts_at);
    const ends = Date.parse(visit.slot_ends_at);
    try {
      const date = bookedDay(visit);
      const found: DispatchVisit[] = [];
      let cursor: string | undefined;
      do {
        const res = await this.dispatchService.getVisits({ date, limit: 100, cursor });
        if (generation !== this.generation) return;
        found.push(
          ...res.visits.filter(
            (v) =>
              v.order_id !== visit.order_id &&
              BUSY_STATUSES.includes(v.status) &&
              Date.parse(v.slot_starts_at) < ends &&
              Date.parse(v.slot_ends_at) > starts,
          ),
        );
        cursor = res.next_cursor ?? undefined;
      } while (cursor);
      this.sameTimeVisits.set(found);
    } catch {
      if (generation === this.generation) this.sameTimeCheckFailed.set(true);
    }
  }

  clashesOf(memberId: string): DispatchVisit[] {
    if (!memberId) return [];
    return (this.sameTimeVisits() ?? []).filter((v) => v.assignee?.member_id === memberId);
  }

  getSelectedPhlebotomist(): DispatchPhlebotomistRosterItem | undefined {
    const selectedId = this.selectedPhleboMemberId();
    return this.phlebotomists().find((p) => p.member.member_id === selectedId);
  }

  close(): void {
    this.generation++;
    this.phlebotomists.set([]);
    this.needsTime.set(null);
    this.visible = false;
    this.visibleChange.emit(false);
  }

  /** Closed without a phlebotomist. A new time is saved by then, so the page has to load it. */
  cancel(): void {
    const saved = this.newSlot();
    this.close();
    if (saved) this.slotChanged.emit(saved.message);
  }

  async onSubmit(): Promise<void> {
    if (!this.visible || this.isLoading() || this.isSubmitting()) return;
    const generation = this.generation;
    const selectedId = this.selectedPhleboMemberId();
    if (!selectedId) {
      this.errorMessage.set('Please select a phlebotomist.');
      return;
    }

    if (!this.visit) {
      return;
    }

    this.isSubmitting.set(true);
    this.errorMessage.set('');

    try {
      const res = await this.dispatchService.assignPhlebotomist(this.visit.order_id, selectedId);

      if (generation !== this.generation) return;
      if (res.kind !== 'event_recorded' && res.kind !== 'event_already_recorded') {
        // Refused assignment: keep dialog open, emit no success, reload authoritative assignment
        this.errorMessage.set(eventRefusalText(res));
        await this.reloadAssignment(generation);
        return;
      }

      this.assigned.emit();
      this.close();
    } catch (err: unknown) {
      if (generation !== this.generation) return;
      this.errorMessage.set(errorText(err, 'Failed to assign phlebotomist'));
      await this.reloadAssignment(generation);
    } finally {
      if (generation === this.generation) this.isSubmitting.set(false);
    }
  }
  private async reloadAssignment(generation: number): Promise<void> {
    const visit = this.visit;
    if (!visit) return;
    this.visit = null;
    this.selectedPhleboMemberId.set('');
    this.phlebotomists.set([]);
    try {
      let cursor: string | undefined;
      let fresh: DispatchVisit | undefined;
      do {
        const res = await this.dispatchService.getVisits({
          date: bookedDay(visit),
          limit: 100,
          cursor,
        });
        if (generation !== this.generation) return;
        fresh = res.visits.find((v) => v.order_id === visit.order_id);
        cursor = res.next_cursor ?? undefined;
      } while (!fresh && cursor);
      const roster = await this.dispatchService.getPhlebotomistsRoster(workDay(visit));
      if (generation !== this.generation) return;
      this.visit = fresh ?? null;
      this.phlebotomists.set(roster.phlebotomists);
      if (
        fresh?.assignee &&
        !roster.phlebotomists.some((p) => p.member.member_id === fresh.assignee!.member_id)
      ) {
        this.phlebotomists.update((rows) => [
          ...rows,
          { member: fresh!.assignee!, is_available: false, active_workload: 0 },
        ]);
      }
      this.selectedPhleboMemberId.set(fresh?.assignee?.member_id ?? '');
    } catch {
      // Keep the refusal visible and leave stale actions cleared when reload fails.
    }
  }
}
