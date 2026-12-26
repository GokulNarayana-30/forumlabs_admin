import { formatDate } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { errorText } from '../../core/api/error-text';
import { StaffStateService } from '../../core/state/staff-state.service';
import { UiTagComponent } from '../../shared/ui';
import { todayIstDayKey } from '../../shared/utils/ist-date';
import { AttendanceDaysComponent } from './attendance-days.component';
import { hoursText, weekdaysText } from './attendance-text';
import { monthLabel, shiftMonth } from './pay-text';
import { PhlebotomistTabsComponent } from './phlebotomist-tabs.component';
import {
  AttendanceChange,
  PhlebotomistAttendance,
  PhlebotomistAttendanceResult,
  PhlebotomistsService,
} from './phlebotomists.service';

const dayLabel = (day: string) => formatDate(day, 'EEE d MMM', 'en');

/** Who worked on which days, and for how long. Dispatch marks leave and enters what the app does not have right. */
@Component({
  selector: 'app-phlebotomist-attendance',
  standalone: true,
  imports: [AttendanceDaysComponent, PhlebotomistTabsComponent, UiTagComponent],
  templateUrl: './phlebotomist-attendance.component.html',
})
export class PhlebotomistAttendanceComponent implements OnInit {
  private readonly service = inject(PhlebotomistsService);
  private readonly staff = inject(StaffStateService);

  readonly thisMonth = todayIstDayKey().slice(0, 7);
  /** Leave is planned up to a year ahead. */
  readonly lastMonth = shiftMonth(this.thisMonth, 12);
  readonly month = signal(this.thisMonth);
  readonly attendance = signal<PhlebotomistAttendanceResult | null>(null);
  readonly isLoading = signal(false);
  readonly isSaving = signal(false);
  readonly errorMessage = signal('');
  readonly successMessage = signal('');
  /** Whose days are open. */
  readonly openMember = signal<string | null>(null);

  readonly canChange = computed(() => this.staff.hasRole('booking_dispatch'));

  readonly monthLabel = monthLabel;
  readonly hoursText = hoursText;

  private generation = 0;

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    const generation = ++this.generation;
    this.isLoading.set(true);
    this.errorMessage.set('');
    try {
      const attendance = await this.service.getAttendance(this.month());
      if (generation === this.generation) this.attendance.set(attendance);
    } catch (err: unknown) {
      if (generation === this.generation)
        this.errorMessage.set(errorText(err, 'Could not load the attendance'));
    } finally {
      if (generation === this.generation) this.isLoading.set(false);
    }
  }

  showMonth(by: number): void {
    this.month.update((month) => shiftMonth(month, by));
    this.attendance.set(null);
    this.successMessage.set('');
    void this.load();
  }

  toggleDays(memberId: string): void {
    this.openMember.update((open) => (open === memberId ? null : memberId));
  }

  /** What the office has to look at. */
  notes(person: PhlebotomistAttendance): string[] {
    const days = (count: number) => (count === 1 ? '1 day' : `${count} days`);
    return [
      person.days_waiting > 0 && `${days(person.days_waiting)} to accept or refuse`,
      person.days_without_start > 0 &&
        `${days(person.days_without_start)} with visits, but no start`,
      person.days_without_end > 0 && `${days(person.days_without_end)} without an end`,
    ].filter((note) => note !== false);
  }

  async change(person: PhlebotomistAttendance, change: AttendanceChange): Promise<void> {
    if (this.isSaving()) return;
    this.isSaving.set(true);
    this.errorMessage.set('');
    this.successMessage.set('');
    try {
      const result = await this.service.changeAttendance(person.member.member_id, change);
      if (result.kind === 'own_attendance') {
        this.errorMessage.set('Somebody else has to change your own times.');
        return;
      }
      await this.load();
      this.successMessage.set(this.savedText(person.member.display_name, change));
    } catch (err: unknown) {
      this.errorMessage.set(errorText(err, 'Could not save the change'));
    } finally {
      this.isSaving.set(false);
    }
  }

  private savedText(name: string, change: AttendanceChange): string {
    switch (change.what) {
      case 'times':
        return `Saved: the times of ${name} on ${dayLabel(change.date)}.`;
      case 'take_times_back':
        return `Taken back: on ${dayLabel(change.date)} the times of the app count for ${name}.`;
      case 'leave': {
        const { from, to } = change;
        const days =
          from === to ? `on ${dayLabel(from)}` : `from ${dayLabel(from)} to ${dayLabel(to)}`;
        if (!change.on_leave) return `Taken back: the leave of ${name} ${days}.`;
        const ahead =
          to < todayIstDayKey()
            ? ''
            : ' Dispatch shows them as not available. Visits that they already have stay with them until you give them to somebody else there.';
        return `Saved: ${name} is on leave ${days}.${ahead}`;
      }
      case 'weekly_off':
        return `Saved for ${name}: ${weekdaysText(change.weekdays)} from ${dayLabel(change.starts_on)} on.`;
    }
  }
}
