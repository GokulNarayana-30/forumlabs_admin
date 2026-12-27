import { isAssignableStatus } from '../dispatch/assignable-status';
import { istToday } from './field-date';

export interface EarlierVisit {
  /** "Late, booked for Sun, 21 Dec", and only "Booked for Sun, 21 Dec" when it is done. */
  text: string;
  isOpen: boolean;
}

/**
 * Today's list also has the open visits of earlier days, until they are done (owner, 2026-12-26).
 * Null for a visit that was booked for the day of the list.
 */
export function ofEarlierDay(
  visit: { slot_starts_at: string; status: string },
  listDay: string,
): EarlierVisit | null {
  const start = new Date(visit.slot_starts_at);
  if (istToday(start) >= listDay) return null;
  const day = start.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  });
  // Dispatch can assign a visit as long as it is not done.
  const isOpen = isAssignableStatus(visit.status);
  return { text: `${isOpen ? 'Late, booked for' : 'Booked for'} ${day}`, isOpen };
}
