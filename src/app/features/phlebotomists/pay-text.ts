import { formatInr } from '../marketing/inr';
import type { PayDay, PayRate, PaySheet, PhlebotomistPayResult } from './phlebotomists.service';

/** The month [by] months after [month], both as YYYY-MM. */
export function shiftMonth(month: string, by: number): string {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year!, number! - 1 + by, 1)).toISOString().slice(0, 7);
}

/** "November 2026". */
export function monthLabel(month: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month}-01T00:00:00Z`));
}

/** "₹50 for each visit after the first 6 of the day, ₹20 when nobody was home". The phlebotomist app says the same. */
export function payRateText(rate: Omit<PayRate, 'starts_on' | 'set_by' | 'set_at'>): string {
  if (rate.per_visit_paise === null) return 'no extra pay';
  const inSalary = rate.from_visit - 1;
  const after =
    inSalary === 0 ? '' : ` after the first ${inSalary === 1 ? '' : `${inSalary} `}of the day`;
  const nobodyHome =
    rate.nobody_home_paise === null
      ? ''
      : `, ${formatInr(rate.nobody_home_paise)} when nobody was home`;
  return `${formatInr(rate.per_visit_paise)} for each visit${after}${nobodyHome}`;
}

/** What there was on a day: "8 with samples at the lab, 1 with nobody home". */
export function payDayVisits(day: PayDay): string {
  const kinds: [number, string][] = [
    [day.samples_at_lab, 'with samples at the lab'],
    [day.waiting_for_lab, 'waiting for the lab'],
    [day.nobody_home, 'with nobody home'],
    [day.taken_again, 'to take a spoiled sample again'],
  ];
  return kinds
    .filter(([visits]) => visits > 0)
    .map(([visits, what]) => `${visits} ${what}`)
    .join(', ');
}

/** What is paid for a day: "2 × ₹50 and 1 × ₹20". */
export function payDayPaid(day: PayDay): string {
  const parts = [
    [day.paid_visits, day.per_visit_paise],
    [day.paid_nobody_home, day.nobody_home_paise],
  ].filter(([visits]) => visits! > 0);
  return parts.map(([visits, paise]) => `${visits} × ${formatInr(paise!)}`).join(' and ');
}

/** Where the amount of a month stands. */
export function payStateText(
  { month_over }: Pick<PhlebotomistPayResult, 'month_over'>,
  { state, approved_by, days }: Pick<PaySheet, 'state' | 'approved_by' | 'days'>,
): string {
  if (state === 'approved') return `Approved by ${approved_by ?? 'finance'}`;
  if (!month_over) return 'Up to now';
  return days.length > 0 ? 'Not approved yet' : 'No visits with extra pay';
}
