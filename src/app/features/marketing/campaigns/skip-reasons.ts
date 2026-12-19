/**
 * Why someone gets no push for an offer, in the words staff use. The codes come from the API
 * (marketing-audience.service.ts, campaign-batch.worker.ts). A code this screen does not know is still
 * counted and shown, so the numbers always add up.
 */
interface SkipReasonText {
  /** One person, for the table. */
  label: string;
  /** After a number: "16 have not agreed to offers". */
  one: string;
  many: string;
  /** Agreed to offers, so the offer still waits in the app's notification box. */
  inBox?: true;
}

const REASONS: Record<string, SkipReasonText> = {
  no_consent: {
    label: 'Has not agreed to offers',
    one: 'has not agreed to offers',
    many: 'have not agreed to offers',
  },
  offers_off: {
    label: 'Turned offers off in the app',
    one: 'turned offers off in the app',
    many: 'turned offers off in the app',
  },
  no_live_device: {
    label: 'No phone with notifications on',
    one: 'has no phone with notifications on',
    many: 'have no phone with notifications on',
    inBox: true,
  },
  daily_cap_exceeded: {
    label: 'Already had the most offers for one day',
    one: 'already had the most offers for one day',
    many: 'already had the most offers for one day',
    inBox: true,
  },
  weekly_cap_exceeded: {
    label: 'Already had the most offers for one week',
    one: 'already had the most offers for one week',
    many: 'already had the most offers for one week',
    inBox: true,
  },
  quiet_hours: {
    label: 'Outside the hours for offers',
    one: 'was skipped outside the hours for offers',
    many: 'were skipped outside the hours for offers',
  },
  account_inactive: {
    label: 'Account is blocked or closed',
    one: 'has a blocked or closed account',
    many: 'have a blocked or closed account',
  },
};

const OTHER: SkipReasonText = {
  label: 'Could not get this offer',
  one: 'could not get it for another reason',
  many: 'could not get it for another reason',
};

const textOf = (code: string): SkipReasonText => REASONS[code] ?? OTHER;

export interface SkipReasonLine {
  code: string;
  count: number;
  text: string;
}

/** One line per reason, the most common first. An older API sends no reasons: then there are no lines. */
export function skipReasonLines(reasons: Record<string, number> | undefined): SkipReasonLine[] {
  return Object.entries(reasons ?? {})
    .filter(([, count]) => count > 0)
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .map(([code, count]) => ({
      code,
      count,
      text: count === 1 ? textOf(code).one : textOf(code).many,
    }));
}

/** How many of them will still find the offer in the app's notification box. */
export function stillInBoxCount(reasons: Record<string, number> | undefined): number {
  return Object.entries(reasons ?? {}).reduce(
    (total, [code, count]) => (textOf(code).inBox ? total + count : total),
    0,
  );
}

/** The table's words for one person's reason. */
export function skipReasonLabel(code: string | null): string {
  return code ? textOf(code).label : '—';
}
