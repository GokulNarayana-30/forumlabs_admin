import { formatInr } from '../marketing/inr';
import type { PhlebotomistSettlement, SettlementDay } from './phlebotomists.service';

/** "₹1,500 in cash and ₹450 by UPI", without what is zero. */
function amounts(parts: readonly [paise: number, how: string][]): string {
  return parts
    .filter(([paise]) => paise > 0)
    .map(([paise, how]) => `${formatInr(paise)} ${how}`)
    .join(' and ');
}

/** "Took ₹1,500 in cash and ₹450 on their own UPI. Handed in ₹1,400 in cash and ₹450 by UPI: ₹100 short." */
export function settlementDayText(day: SettlementDay): string {
  const taken = amounts([
    [day.cash_collected_paise, 'in cash'],
    [day.own_upi_collected_paise, 'on their own UPI'],
  ]);
  const handedIn = amounts([
    [day.cash_handed_in_paise, 'in cash'],
    [day.own_upi_handed_in_paise, 'by UPI'],
  ]);
  // One day has only one of them.
  const rest = amounts([
    [day.left_paise, 'still to hand in'],
    [day.short_paise, 'short'],
    [day.extra_paise, 'too much'],
  ]);
  const took = `Took ${taken || 'nothing'}.`;
  if (!handedIn && day.left_paise > 0) return `${took} Nothing handed in yet.`;
  return `${took} ${handedIn ? `Handed in ${handedIn}` : 'Nothing handed in'}${rest && `: ${rest}`}.`;
}

/** Where a day stands, as a badge. */
export function settlementDayTag(day: SettlementDay): { label: string; severity: string } {
  switch (day.state) {
    case 'reconciled':
      return { label: 'Closed', severity: 'success' };
    case 'reopened':
      return { label: 'Opened again', severity: 'warn' };
    case 'handover_recorded':
      return day.left_paise > 0
        ? { label: 'Partly handed in', severity: 'warn' }
        : { label: 'Handed in, not closed yet', severity: 'info' };
    case 'open':
      return { label: 'Not handed in', severity: 'warn' };
  }
}

/** What somebody still has from days that are not on the screen, in paise. */
export function leftFromOtherDays({
  to_hand_in,
  left_paise,
}: Pick<PhlebotomistSettlement, 'to_hand_in' | 'left_paise'>): number {
  return Math.max(0, to_hand_in.cash_paise + to_hand_in.own_upi_paise - left_paise);
}

/** "₹50 short", "₹30 too much", both, or empty. */
export function differenceText({
  short_paise,
  extra_paise,
}: Pick<PhlebotomistSettlement, 'short_paise' | 'extra_paise'>): string {
  return amounts([
    [short_paise, 'short'],
    [extra_paise, 'too much'],
  ]);
}
