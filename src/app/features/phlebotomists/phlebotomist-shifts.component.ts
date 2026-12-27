import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { errorText } from '../../core/api/error-text';
import { todayIstDayKey } from '../../shared/utils/ist-date';
import { isPersonLike } from './people-search';
import { PeopleSearchComponent } from './people-search.component';
import { PersonNameComponent } from './person-name.component';
import { PhlebotomistTabsComponent } from './phlebotomist-tabs.component';
import {
  PersonWeek,
  PhlebotomistShiftsResult,
  PhlebotomistsService,
  PlannedDay,
  ShiftHours,
  ShiftName,
  ShiftPlanInput,
} from './phlebotomists.service';
import {
  SHIFT_LABELS,
  WEEKDAYS,
  dayLabel,
  planText,
  shiftTimesText,
  someNames,
} from './shift-text';
import { addDays, mondayOf } from './work-period';

/** The server has the same limits. */
const MAX_DAYS_AHEAD = 366;
const MAX_PEOPLE = 200;

const DAY_LABELS: Record<NonNullable<PlannedDay>, string> = {
  ...SHIFT_LABELS,
  weekly_off: 'Week off',
  leave: 'Leave',
};
/** A day off looks as it does under Attendance. */
const DAY_LOOKS: Record<NonNullable<PlannedDay>, string> = {
  morning: 'border-sky-200 bg-sky-50 text-sky-800',
  second: 'border-indigo-200 bg-indigo-50 text-indigo-800',
  weekly_off: 'border-surface-200 bg-surface-100 text-surface-700',
  leave: 'border-primary-200 bg-primary-50 text-primary-800',
};

/** Who works in which shift, and who has which week off. Dispatch plans it here, for one person or for several at once. */
@Component({
  selector: 'app-phlebotomist-shifts',
  standalone: true,
  imports: [
    DatePipe,
    FormsModule,
    PeopleSearchComponent,
    PersonNameComponent,
    PhlebotomistTabsComponent,
  ],
  templateUrl: './phlebotomist-shifts.component.html',
})
export class PhlebotomistShiftsComponent implements OnInit {
  private readonly service = inject(PhlebotomistsService);

  readonly today = todayIstDayKey();
  readonly lastDay = addDays(this.today, MAX_DAYS_AHEAD);
  readonly thisWeek = mondayOf(this.today);
  /** The Monday of the week that is shown. */
  readonly week = signal(this.thisWeek);
  readonly shifts = signal<PhlebotomistShiftsResult | null>(null);
  readonly isLoading = signal(false);
  readonly isSaving = signal(false);
  readonly errorMessage = signal('');
  readonly successMessage = signal('');

  readonly search = signal('');
  readonly shown = computed(() =>
    (this.shifts()?.people ?? []).filter((p) => isPersonLike(p.member, this.search())),
  );
  readonly days = computed(() => Array.from({ length: 7 }, (_, i) => addDays(this.week(), i)));

  /** Who gets the plan of the form: they stay chosen in another week, and while somebody else is looked for. */
  private readonly chosenIds = signal<ReadonlySet<string>>(new Set());
  readonly chosen = computed(() => (this.shifts()?.people ?? []).filter((p) => this.isChosen(p)));
  /** As the fields have them; empty: stays as it is. */
  readonly shift = signal<ShiftName | 'none' | ''>('');
  readonly weekOff = signal('');
  readonly startsOn = signal(this.today);
  readonly problem = signal('');
  /** The plan of the form ends where another one begins. */
  readonly laterPlans = computed(() =>
    someNames(
      this.chosen().flatMap(({ member, plan }) => {
        const next = plan.filter((entry) => entry.starts_on > this.startsOn()).at(-1);
        return next ? [`${member.display_name} from ${dayLabel(next.starts_on)}`] : [];
      }),
    ),
  );

  /** The shift whose hours are being changed. */
  readonly editing = signal<ShiftName | null>(null);
  readonly start = signal('');
  readonly end = signal('');
  readonly hoursFrom = signal('');
  readonly hoursProblem = signal('');

  readonly shiftNames = Object.entries(SHIFT_LABELS) as [ShiftName, string][];
  /** More people book on Saturday and Sunday, so nobody has these off (owner, 2026-12-26). */
  readonly weekdaysOff = WEEKDAYS.slice(0, 5);
  readonly label = SHIFT_LABELS;
  readonly dayLabels = DAY_LABELS;
  readonly dayLooks = DAY_LOOKS;
  readonly times = shiftTimesText;
  readonly names = computed(() => someNames(this.chosen().map((p) => p.member.display_name)));

  private generation = 0;

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    const generation = ++this.generation;
    this.isLoading.set(true);
    this.errorMessage.set('');
    try {
      const shifts = await this.service.getShifts(this.week());
      if (generation === this.generation) this.shifts.set(shifts);
    } catch (err: unknown) {
      if (generation === this.generation)
        this.errorMessage.set(errorText(err, 'Could not load the shifts'));
    } finally {
      if (generation === this.generation) this.isLoading.set(false);
    }
  }

  showWeek(monday: string): void {
    this.week.set(monday);
    this.startsOn.set(monday === this.thisWeek ? this.today : monday);
    this.shifts.set(null);
    this.successMessage.set('');
    void this.load();
  }

  moveWeek(by: 1 | -1): void {
    this.showWeek(addDays(this.week(), 7 * by));
  }

  isChosen({ member }: PersonWeek): boolean {
    return this.chosenIds().has(member.member_id);
  }

  toggle({ member }: PersonWeek): void {
    const chosen = new Set(this.chosenIds());
    if (!chosen.delete(member.member_id)) chosen.add(member.member_id);
    this.chosenIds.set(chosen);
    this.problem.set('');
  }

  chooseShown(): void {
    this.chosenIds.set(
      new Set([...this.chosenIds(), ...this.shown().map((p) => p.member.member_id)]),
    );
  }

  clear(): void {
    this.chosenIds.set(new Set());
    this.shift.set('');
    this.weekOff.set('');
    this.problem.set('');
  }

  async savePlan(): Promise<void> {
    const shift = this.shift();
    const weekOff = this.weekOff();
    const people = this.chosen();
    this.problem.set(
      !shift && !weekOff
        ? 'Choose a shift, a week off, or both.'
        : !this.startsOn()
          ? 'Choose the first day.'
          : people.length > MAX_PEOPLE
            ? `Choose ${MAX_PEOPLE} people at most.`
            : '',
    );
    if (this.problem()) return;
    const change: Pick<ShiftPlanInput, 'shift' | 'weekdays'> = {
      ...(shift && { shift: shift === 'none' ? null : shift }),
      ...(weekOff && { weekdays: weekOff === 'none' ? [] : [Number(weekOff)] }),
    };
    const starts_on = this.startsOn();
    const saved = `Saved for ${this.names()}: ${planText(change)}, from ${dayLabel(starts_on)} on.`;
    const isSaved = await this.save(saved, () =>
      this.service.setShiftPlan({
        member_ids: people.map((p) => p.member.member_id),
        starts_on,
        ...change,
      }),
    );
    if (isSaved) this.clear();
  }

  editHours({ shift, start, end }: ShiftHours): void {
    this.start.set(start);
    this.end.set(end);
    this.hoursFrom.set(this.week() > this.today ? this.week() : this.today);
    this.hoursProblem.set('');
    this.editing.set(shift);
  }

  async saveHours(shift: ShiftName): Promise<void> {
    const hours = { shift, start: this.start(), end: this.end(), starts_on: this.hoursFrom() };
    this.hoursProblem.set(
      !hours.start || !hours.end || !hours.starts_on
        ? 'Enter a start, an end and the first day.'
        : hours.end <= hours.start
          ? 'The end has to be later than the start.'
          : hours.starts_on < this.today
            ? 'Choose today or a later day.'
            : '',
    );
    if (this.hoursProblem()) return;
    const saved = `Saved: the ${this.label[shift].toLowerCase()} shift is ${shiftTimesText(hours)} from ${dayLabel(hours.starts_on)} on.`;
    if (await this.save(saved, () => this.service.setShiftHours(hours))) this.editing.set(null);
  }

  private async save(saved: string, action: () => Promise<unknown>): Promise<boolean> {
    if (this.isSaving()) return false;
    this.isSaving.set(true);
    this.errorMessage.set('');
    this.successMessage.set('');
    try {
      await action();
      this.successMessage.set(saved);
      await this.load();
      return true;
    } catch (err: unknown) {
      this.errorMessage.set(errorText(err, 'Could not save the change'));
      return false;
    } finally {
      this.isSaving.set(false);
    }
  }
}
