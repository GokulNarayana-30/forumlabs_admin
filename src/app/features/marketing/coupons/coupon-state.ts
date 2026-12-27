import { formatInr } from '../inr';
import { instantToIstInput } from '../ist-datetime';
import type { CouponCatalog, StaffCouponSummaryDto } from './coupons.service';

/** How a coupon stands right now. */
export type CouponState = 'active' | 'later' | 'paused' | 'used_up' | 'ended';

export const COUPON_STATES: readonly { state: CouponState; label: string; severity: string }[] = [
  { state: 'active', label: 'Active', severity: 'success' },
  { state: 'later', label: 'Starts later', severity: 'info' },
  { state: 'paused', label: 'Paused', severity: 'warn' },
  { state: 'used_up', label: 'Used up', severity: 'secondary' },
  { state: 'ended', label: 'Ended', severity: 'secondary' },
];

type Limits = Pick<
  StaffCouponSummaryDto,
  'active' | 'valid_from' | 'valid_until' | 'total_redemption_limit' | 'redemption_count'
>;
type Discount = Pick<StaffCouponSummaryDto, 'kind' | 'value' | 'max_discount_paise'>;
type Scope = Pick<
  StaffCouponSummaryDto,
  'applies_all' | 'applies_item_ids' | 'applies_category_ids'
>;

/**
 * An end that has passed counts first, paused or not: the server does not resume such a coupon, so it must not look like
 * a paused one.
 */
export function couponState(coupon: Limits, now = Date.now()): CouponState {
  if (coupon.valid_until && Date.parse(coupon.valid_until) <= now) return 'ended';
  if (!coupon.active) return 'paused';
  if (
    coupon.total_redemption_limit !== null &&
    coupon.redemption_count >= coupon.total_redemption_limit
  )
    return 'used_up';
  if (coupon.valid_from && Date.parse(coupon.valid_from) > now) return 'later';
  return 'active';
}

/** "₹100 OFF" or "10% OFF (up to ₹150)". */
export function couponDiscount(coupon: Discount): string {
  if (coupon.kind === 'flat') return `${formatInr(coupon.value)} OFF`;
  const cap = coupon.max_discount_paise;
  return `${coupon.value}% OFF${cap ? ` (up to ${formatInr(cap)})` : ''}`;
}

/** "28 Dec 2026, 10:00 am to 30 Dec 2026", in IST. A time is left out when it is the start or the end of the day. */
export function couponDates(from: string | null, until: string | null): string {
  if (from && until) return `${dayAndTime(from, '00:00')} to ${dayAndTime(until, '23:59')}`;
  if (from) return `From ${dayAndTime(from, '00:00')}`;
  if (until) return `Until ${dayAndTime(until, '23:59')}`;
  return 'Always valid';
}

function dayAndTime(instant: string, wholeDay: string): string {
  const show = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', ...options }).format(
      new Date(instant),
    );
  const day = show({ day: 'numeric', month: 'short', year: 'numeric' });
  if (instantToIstInput(instant).endsWith(`T${wholeDay}`)) return day;
  return `${day}, ${show({ hour: 'numeric', minute: '2-digit', hour12: true })}`;
}

/** What the coupon covers, by name: "Heart, HbA1c and 2 more". What is not sold any more is counted, not named. */
export function couponCovers(coupon: Scope, catalog: CouponCatalog | null, most = 3): string {
  if (coupon.applies_all) return 'All tests and packages';
  if (!catalog) return 'Some tests only';
  const names = [
    ...catalog.categories.filter((c) => coupon.applies_category_ids.includes(c.id)),
    ...catalog.items.filter((i) => coupon.applies_item_ids.includes(i.id)),
  ].map((entry) => entry.name);
  const gone = coupon.applies_category_ids.length + coupon.applies_item_ids.length - names.length;
  const parts = [
    ...names.slice(0, most),
    ...(names.length > most ? [`${names.length - most} more`] : []),
    ...(gone > 0 ? [`${gone} no longer sold`] : []),
  ];
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts.join('');
}

/** True when nothing that is sold now is covered: such a coupon looks fine and never works. */
export function coversNothing(coupon: Scope, catalog: CouponCatalog | null): boolean {
  if (coupon.applies_all || !catalog) return false;
  return !catalog.items.some(
    (item) =>
      coupon.applies_item_ids.includes(item.id) ||
      item.category_ids.some((id) => coupon.applies_category_ids.includes(id)),
  );
}
