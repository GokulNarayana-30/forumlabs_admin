import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, computed, input, linkedSignal, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  clockInIndia,
  dayHoursText,
  dayLook,
  dayText,
  lateText,
  timesProblem,
} from './attendance-text';
import {
  AttendanceChange,
  AttendanceDay,
  PhlebotomistAttendance,
  ShiftTimes,
} from './phlebotomists.service';
import { WEEKDAYS, planText, shiftText } from './shift-text';

/** The server takes this many times for one day. */
const MAX_SHIFTS = 5;

/** The month of one person as a calendar, and what the office can change in it. It asks the page to save. */
@Component({
  selector: 'app-attendance-days',
  standalone: true,
  imports: [DatePipe, FormsModule, NgTemplateOutlet, RouterLink],
  templateUrl: './attendance-days.component.html',
})
export class AttendanceDaysComponent {
  /** A new object each time that the page loads: this closes the forms. */
  readonly person = input.required<PhlebotomistAttendance>();
  readonly today = input.required<string>();
  readonly canChange = input(false);
  readonly isSaving = input(false);
  readonly changed = output<AttendanceChange>();

  readonly chosen = signal<string | null>(null);
  readonly form = linkedSignal<unknown, 'times' | 'leave' | null>({
    source: () => [this.person(), this.chosen()],
    computation: () => null,
  });
  readonly problem = linkedSignal<unknown, string | null>({
    source: () => this.form(),
    computation: () => null,
  });

  /** As they are typed. */
  readonly shifts = signal<ShiftTimes[]>([]);
  readonly note = signal('');
  readonly until = signal('');

  readonly names = WEEKDAYS;
  readonly maxShifts = MAX_SHIFTS;
  readonly text = dayText;
  readonly hours = dayHoursText;
  readonly look = dayLook;
  readonly late = lateText;
  readonly planText = planText;
  readonly shiftText = shiftText;
  /** Empty places before the first day, so that every day is under its weekday. */
  readonly blanks = computed(() => {
    const first = new Date(`${this.person().days[0]!.date}T00:00:00Z`).getUTCDay();
    return Array.from({ length: (first + 6) % 7 }, (_, i) => i);
  });
  /** The chosen day opens below its own week. */
  readonly weeks = computed(() => {
    const { days } = this.person();
    const firstWeek = 7 - this.blanks().length;
    const weeks = [days.slice(0, firstWeek)];
    for (let at = firstWeek; at < days.length; at += 7) weeks.push(days.slice(at, at + 7));
    return weeks;
  });

  chosenIn(week: readonly AttendanceDay[]): AttendanceDay | undefined {
    return week.find((day) => day.date === this.chosen());
  }

  choose(day: AttendanceDay): void {
    this.chosen.update((chosen) => (chosen === day.date ? null : day.date));
  }

  canMarkLeave(day: AttendanceDay): boolean {
    return ['absent', 'not_started', 'upcoming', 'weekly_off'].includes(day.status);
  }

  editTimes(day: AttendanceDay): void {
    const typed = day.shifts.map(({ started_at, ended_at }) => ({
      start: clockInIndia(started_at),
      end: ended_at ? clockInIndia(ended_at) : '',
    }));
    this.shifts.set(typed.length > 0 ? typed : [{ start: '', end: '' }]);
    this.note.set(day.entered?.note ?? '');
    this.form.set('times');
  }

  setTime(at: number, change: Partial<ShiftTimes>): void {
    this.shifts.update((shifts) => shifts.map((s, i) => (i === at ? { ...s, ...change } : s)));
  }

  addTime(): void {
    this.shifts.update((shifts) => [...shifts, { start: '', end: '' }]);
  }

  removeTime(at: number): void {
    this.shifts.update((shifts) => shifts.filter((_, i) => i !== at));
  }

  saveTimes(day: AttendanceDay): void {
    this.problem.set(timesProblem(this.shifts(), this.note()));
    if (this.problem()) return;
    this.changed.emit({
      what: 'times',
      date: day.date,
      shifts: this.shifts(),
      note: this.note().trim(),
    });
  }

  editLeave(day: AttendanceDay): void {
    this.until.set(day.date);
    this.form.set('leave');
  }

  saveLeave(day: AttendanceDay): void {
    const until = this.until();
    this.problem.set(until < day.date ? 'The last day cannot be before the first one.' : null);
    if (this.problem()) return;
    this.changed.emit({
      what: 'leave',
      from: day.date,
      to: until,
      on_leave: day.status !== 'leave',
    });
  }
}
