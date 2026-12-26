import type { AttendanceDay, AttendanceStatus, EnteredShift } from './phlebotomists.service';

/** Monday first, as on the server: 1 is Monday, 7 is Sunday. */
export const WEEKDAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

/** "8 h 5 min", "176 h" or "45 min". The phlebotomist app writes it the same way. */
export function hoursText(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (rest === 0) return `${hours} h`;
  return hours === 0 ? `${rest} min` : `${hours} h ${rest} min`;
}

/** "Sunday" or "Tuesday and Sunday". */
export function weekdaysText(weekdays: readonly number[]): string {
  if (weekdays.length === 0) return 'no fixed day off';
  return new Intl.ListFormat('en-IN').format(weekdays.map((day) => WEEKDAYS[day - 1]!));
}

const STATUS: Record<AttendanceStatus, string> = {
  worked: 'Worked',
  waiting: 'Waits for the office',
  no_start: 'Visits, but no start',
  weekly_off: 'Weekly day off',
  leave: 'Leave',
  absent: 'Absent',
  not_started: 'Not started yet',
  upcoming: '',
  not_counted: '',
};

/** What a day was. Empty for a day that lies ahead or does not count. */
export function dayText(day: AttendanceDay): string {
  return STATUS[day.status];
}

/** "8 h 20 min", "end missing", "4 h, on duty now". */
export function dayHoursText(day: AttendanceDay): string {
  const why = { on_duty: 'on duty now', waiting: 'waits for the office', no_end: 'end missing' };
  const open = day.hours_open && day.status !== 'waiting' ? why[day.hours_open] : '';
  const known = day.minutes > 0 || (day.status === 'worked' && !open);
  return [known ? hoursText(day.minutes) : '', open].filter(Boolean).join(', ');
}

const GOOD = 'border-green-200 bg-green-50 text-green-800';
const TO_LOOK_AT = 'border-amber-200 bg-amber-50 text-amber-800';
const PLAIN = 'border-surface-200 bg-surface-0 text-surface-600';
const LOOKS: Record<AttendanceStatus, string> = {
  worked: GOOD,
  waiting: TO_LOOK_AT,
  no_start: TO_LOOK_AT,
  weekly_off: 'border-surface-200 bg-surface-100 text-surface-700',
  leave: 'border-primary-200 bg-primary-50 text-primary-800',
  absent: 'border-red-200 bg-red-50 text-red-800',
  not_started: PLAIN,
  upcoming: PLAIN,
  not_counted: PLAIN,
};

/** Amber is for the office to look at. The words say the same as the colour. */
export function dayLook(day: AttendanceDay): string {
  return day.hours_open === 'no_end' || day.hours_open === 'waiting'
    ? TO_LOOK_AT
    : LOOKS[day.status];
}

/** The time of day in India, as HH:MM for a time field. */
export function clockInIndia(at: string): string {
  return new Date(Date.parse(at) + 330 * 60_000).toISOString().slice(11, 16);
}

/** What is wrong with the times that somebody typed, or null. The server has the same limits. */
export function timesProblem(shifts: readonly EnteredShift[], note: string): string | null {
  if (shifts.some(({ start, end }) => !start || !end)) return 'Enter a start and an end.';
  if (shifts.some(({ start, end }) => end <= start))
    return 'The end has to be later than the start. After midnight it is the next day.';
  if (shifts.some(({ start }, i) => i > 0 && start < shifts[i - 1]!.end))
    return 'Enter the times one after the other: a time starts when the one before it has ended.';
  if (!note.trim()) return 'Write why, for example: forgot to press End.';
  return null;
}
