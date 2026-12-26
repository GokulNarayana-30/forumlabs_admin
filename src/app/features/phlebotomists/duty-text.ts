import type { DutyAskReason, DutyMark } from './phlebotomists.service';

/** Worse than this, the server does not trust the place (MAX_ACCURACY_M in apps/api duty.rules.ts). */
const MAX_ACCURACY_M = 200;

const REASONS: Record<DutyAskReason, string> = {
  away_for_work: 'starts or ends work somewhere else that day',
  wrong_place: 'was at the lab, but the phone showed another place',
  no_place: 'was at the lab, but the phone did not say where it was',
  other: 'another reason',
};

/** "320 m" or "2.2 km". */
function metres(m: number): string {
  return m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`;
}

/** Where the phone was: "12 m from Forum Labs", or why that is not known. */
export function dutyPlaceText(mark: DutyMark): string {
  if (mark.distance_m === null) {
    return mark.accuracy_m === null ? 'No place from the phone' : 'The lab was not on the map';
  }
  const place = `${metres(mark.distance_m)} from ${mark.lab_name ?? 'the lab'}`;
  return (mark.accuracy_m ?? 0) > MAX_ACCURACY_M
    ? `${place}, but the phone can be off by ${metres(mark.accuracy_m!)}`
    : place;
}

/** What the phlebotomist gave as the reason; empty for a mark from the lab. */
export function dutyReasonText(mark: DutyMark): string {
  return mark.ask_reason ? `Says: ${REASONS[mark.ask_reason]}` : '';
}
