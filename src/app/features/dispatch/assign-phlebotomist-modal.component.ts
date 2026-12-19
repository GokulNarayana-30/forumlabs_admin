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
import { eventRefusalText } from '../bookings/services/bookings.service';
import { errorText } from '../../core/api/error-text';
import { todayIstDayKey } from '../../shared/utils/ist-date';

/** What this window needs to know about a visit; Dispatch and Bookings both open it. */
export interface AssignableVisit {
  order_id: string;
  booking_ref: string;
  slot_starts_at: string;
  slot_ends_at: string;
  address: { area: string; pincode: string };
  patients: readonly { first_name: string }[];
  assignee: { member_id: string; display_name: string } | null;
}

/** A visit in one of these states still takes the phlebotomist's time. */
const BUSY_STATUSES: readonly string[] = ['phlebotomist_assigned', 'on_the_way', 'arrived'];

@Component({
  selector: 'app-assign-phlebotomist-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './assign-phlebotomist-modal.component.html',
})
export class AssignPhlebotomistModalComponent implements OnChanges, OnDestroy {
  private readonly dispatchService = inject(DispatchService);

  @Input() visit: AssignableVisit | null = null;
  @Input() targetDate = '';
  @Input() visible = false;
  @Output() readonly visibleChange = new EventEmitter<boolean>();
  @Output() readonly assigned = new EventEmitter<void>();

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
    if (changes['visible'] || changes['targetDate'] || changes['visit']) {
      this.generation++;
      this.phlebotomists.set([]);
      this.isSubmitting.set(false);
      this.isLoading.set(false);
      this.selectedPhleboMemberId.set('');
      this.sameTimeVisits.set(null);
      this.sameTimeCheckFailed.set(false);
      if (this.visible) {
        this.errorMessage.set('');
        this.selectedPhleboMemberId.set(this.visit?.assignee?.member_id || '');
        await Promise.all([this.loadRoster(), this.loadSameTimeVisits()]);
      }
    }
  }

  async loadRoster(): Promise<void> {
    const generation = this.generation;
    this.phlebotomists.set([]);
    this.isLoading.set(true);
    try {
      const res = await this.dispatchService.getPhlebotomistsRoster(this.targetDate);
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
    if (!visit) return;
    const starts = Date.parse(visit.slot_starts_at);
    const ends = Date.parse(visit.slot_ends_at);
    try {
      const date = todayIstDayKey(new Date(starts));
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
    this.visible = false;
    this.visibleChange.emit(false);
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
    const orderId = this.visit?.order_id;
    const date = this.targetDate;
    this.visit = null;
    this.selectedPhleboMemberId.set('');
    this.phlebotomists.set([]);
    try {
      let cursor: string | undefined;
      let fresh: DispatchVisit | undefined;
      do {
        const res = await this.dispatchService.getVisits({ date, limit: 100, cursor });
        if (generation !== this.generation) return;
        fresh = res.visits.find((v) => v.order_id === orderId);
        cursor = res.next_cursor ?? undefined;
      } while (!fresh && cursor);
      const roster = await this.dispatchService.getPhlebotomistsRoster(date);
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
