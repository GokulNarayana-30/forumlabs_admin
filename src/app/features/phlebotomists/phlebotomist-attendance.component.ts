import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { errorText } from '../../core/api/error-text';
import { StaffStateService } from '../../core/state/staff-state.service';
import { todayIstDayKey } from '../../shared/utils/ist-date';
import { AttendanceDaysComponent } from './attendance-days.component';
import { attendanceNotes, attendanceSavedText, hoursText } from './attendance-text';
import { MonthButtonsComponent } from './month-buttons.component';
import { monthLabel, shiftMonth } from './pay-text';
import { isPersonLike } from './people-search';
import { PeopleSearchComponent } from './people-search.component';
import { PersonNameComponent } from './person-name.component';
import { PhlebotomistTabsComponent } from './phlebotomist-tabs.component';
import {
  AttendanceChange,
  PhlebotomistAttendance,
  PhlebotomistAttendanceResult,
  PhlebotomistsService,
} from './phlebotomists.service';

/** Who worked on which days, and for how long. Dispatch marks leave and enters what the app does not have right. */
@Component({
  selector: 'app-phlebotomist-attendance',
  standalone: true,
  imports: [
    AttendanceDaysComponent,
    MonthButtonsComponent,
    PeopleSearchComponent,
    PersonNameComponent,
    PhlebotomistTabsComponent,
  ],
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
  readonly search = signal('');
  readonly shown = computed(() =>
    (this.attendance()?.people ?? []).filter((p) => isPersonLike(p.member, this.search())),
  );

  readonly canChange = computed(() => this.staff.hasRole('booking_dispatch'));

  readonly monthLabel = monthLabel;
  readonly hoursText = hoursText;
  readonly notes = attendanceNotes;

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

  showMonth(month: string): void {
    this.month.set(month);
    this.attendance.set(null);
    this.successMessage.set('');
    void this.load();
  }

  toggleDays(memberId: string): void {
    this.openMember.update((open) => (open === memberId ? null : memberId));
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
      this.successMessage.set(attendanceSavedText(person.member.display_name, change));
    } catch (err: unknown) {
      this.errorMessage.set(errorText(err, 'Could not save the change'));
    } finally {
      this.isSaving.set(false);
    }
  }
}
