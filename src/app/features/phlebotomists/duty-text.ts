import type { DutyAskReason, DutyMark } from './phlebotomists.service';

/** Worse than this, the server does not trust the place (MAX_ACCURACY_M in apps/api duty.rules.ts). */
const MAX_ACCURACY_M = 500;

/** What only the first version of the app asks. Now the office is asked when the phone has no place, which the page says. */
const REASONS: Partial<Record<DutyAskReason, string>> = {
  away_for_work: 'starts or ends work somewhere else that day',
  other: 'another reason',
};

/** "320 m" or "2.2 km". */
function metres(m: number): string {
  return m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`;
}

/** Where the phone was: "560041 Jayanagar, 4.6 km from Forum Labs". Empty for a made-up place, which has a tag. */
export function dutyPlaceText(mark: DutyMark): string {
  if (mark.is_mocked) return '';
  if (mark.accuracy_m === null) return 'No location from the phone';
  const lab = mark.lab_name ?? 'the lab';
  const distance = mark.distance_m === null ? '' : `${metres(mark.distance_m)} from ${lab}`;
  if (mark.accuracy_m > MAX_ACCURACY_M) {
    const off = `phone can be off by ${metres(mark.accuracy_m)}`;
    return distance ? `${distance}, but the ${off}` : `The ${off}`;
  }
  const address = mark.pincode ? `${mark.pincode} ${mark.area}` : '';
  const fromLab = mark.state === 'at_lab' ? `at ${lab}` : distance;
  return [address, fromLab].filter(Boolean).join(', ') || 'Pincode not known';
}

/** What the phlebotomist gave as the reason; empty when there is none to read. */
export function dutyReasonText(mark: DutyMark): string {
  const reason = mark.ask_reason && REASONS[mark.ask_reason];
  return reason ? `Says: ${reason}` : '';
}
