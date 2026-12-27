import { todayIstDayKey } from '../../shared/utils/ist-date';
import { shiftMonth } from './pay-text';

export type WorkPeriod = 'today' | 'week' | 'month' | 'last_month';

export const WORK_PERIODS: readonly { id: WorkPeriod; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'week', label: 'This week' },
  { id: 'month', label: 'This month' },
  { id: 'last_month', label: 'Last month' },
];

export const addDays = (day: string, days: number): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** The Monday of the week of a day. */
export const mondayOf = (day: string): string =>
  addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));

/** The days of a period in India, both included. A week starts on Monday, as in the phlebotomist app. */
export function periodRange(
  period: WorkPeriod,
  today = todayIstDayKey(),
): { from: string; to: string } {
  const firstOfMonth = `${today.slice(0, 8)}01`;
  switch (period) {
    case 'today':
      return { from: today, to: today };
    case 'week':
      return { from: mondayOf(today), to: today };
    case 'month':
      return { from: firstOfMonth, to: today };
    case 'last_month': {
      const to = addDays(firstOfMonth, -1);
      return { from: `${to.slice(0, 8)}01`, to };
    }
  }
}

/** The days of a month (YYYY-MM), of this one up to today. */
export function monthRange(month: string, today = todayIstDayKey()): { from: string; to: string } {
  const last = addDays(`${shiftMonth(month, 1)}-01`, -1);
  return { from: `${month}-01`, to: last < today ? last : today };
}
