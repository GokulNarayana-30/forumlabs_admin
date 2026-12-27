import { formatDate } from '@angular/common';
import type {
  PlanEntry,
  PlannedShift,
  Presence,
  ShiftName,
  ShiftTimes,
} from './phlebotomists.service';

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

export const SHIFT_LABELS: Record<ShiftName, string> = { morning: 'Morning', second: 'Second' };

/** "Wed 30 Dec" for a day (YYYY-MM-DD). */
export const dayLabel = (day: string): string => formatDate(day, 'EEE d MMM', 'en');

/** "6:00 AM" for 06:00. */
function clockText(clock: string): string {
  const [hours, minutes] = clock.split(':');
  const hour = Number(hours);
  return `${hour % 12 || 12}:${minutes} ${hour < 12 ? 'AM' : 'PM'}`;
}

/** "6:00 AM to 2:00 PM". */
export function shiftTimesText({ start, end }: ShiftTimes): string {
  return `${clockText(start)} to ${clockText(end)}`;
}

/** "Morning, 6:00 AM to 2:00 PM". */
export function shiftText(planned: PlannedShift): string {
  return `${SHIFT_LABELS[planned.shift]}, ${shiftTimesText(planned)}`;
}

/** "Morning shift, week off Wednesday". What is not given is left out. */
export function planText({
  shift,
  weekdays,
}: Partial<Pick<PlanEntry, 'shift' | 'weekdays'>>): string {
  const days = weekdays?.map((day) => WEEKDAYS[day - 1]!);
  return [
    shift === undefined ? '' : shift ? `${SHIFT_LABELS[shift]} shift` : 'no fixed shift',
    days ? (days.length > 0 ? `week off ${days.join(' and ')}` : 'no week off') : '',
  ]
    .filter(Boolean)
    .join(', ');
}

/** What to say about somebody who is not on duty now. */
export function presenceText({ state, planned, ended_at }: Presence): string {
  const times = planned ? shiftTimesText(planned) : '';
  switch (state) {
    case 'ended':
      return `Duty ended at ${formatDate(ended_at!, 'h:mm a', 'en', '+0530')}`;
    case 'weekly_off':
      return 'Week off';
    case 'leave':
      return 'On leave';
    case 'later':
      return `Shift ${times}`;
    case 'not_here':
      return `Not here: shift ${times}`;
    default:
      return 'Not on duty';
  }
}

/** "Asha Nair, Ravi Kumar and 4 more". */
export function someNames(names: readonly string[]): string {
  const shown = names.length > 4 ? [...names.slice(0, 3), `${names.length - 3} more`] : names;
  return new Intl.ListFormat('en-IN').format(shown);
}
