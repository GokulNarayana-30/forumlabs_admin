/** What became of one notice about a report version (`deliveries` of GET /staff/reports/queue). Codes only. */
export interface MessageDelivery {
  channel: 'push' | 'sms' | 'email';
  status: 'queued' | 'sending' | 'sent' | 'skipped' | 'failed' | 'unknown';
  reason: string | null;
  at: string;
  /** The email carried the report PDF itself. */
  with_report: boolean;
}

const CHANNELS: Record<string, string> = { email: 'Email', sms: 'SMS', push: 'App notice' };
/** The order staff read them in: the email first, because it can hold the report. */
const CHANNEL_ORDER = Object.keys(CHANNELS);

/** Why a notice did not go out. A code that is not listed is shown as it is. */
const REASONS: Record<string, string> = {
  channel_off: 'this kind of message is not switched on',
  mail_off: 'emails are not switched on',
  sms_off: 'SMS are not switched on',
  push_off: 'app notices are not switched on',
  template_missing: 'its SMS text is not set up',
  booking_updates_off: 'the customer switched booking updates off',
  email_updates_off: 'the customer switched emails off',
  account_inactive: 'the account is closed or blocked',
  no_email: 'the customer has no email saved',
  email_pending: 'the customer has not confirmed the email yet',
  email_unverified: 'the customer has not confirmed the email yet',
  email_undeliverable: 'the saved email cannot receive mail',
  no_mobile: 'the customer has no Indian mobile saved',
  mobile_unverified: 'the customer has not confirmed the mobile yet',
  no_device: 'the customer has no phone with the app signed in',
  report_not_released: 'the report was withdrawn first',
  report_superseded: 'a corrected version came first',
  rejected: 'refused',
  auth: 'our sign-in to the mail service was refused',
  network: 'the service could not be reached',
  rate_limited: 'the service was too busy',
  temporary: 'the service had a problem',
  timeout: 'no answer',
  interrupted: 'our server stopped while sending',
};

export interface DeliveryLine {
  text: string;
  /** `good`: it went out. `problem`: someone should look, or call. `plain`: nothing to do. */
  tone: 'good' | 'problem' | 'plain';
}

function lineOf({ channel, status, reason, with_report }: MessageDelivery): DeliveryLine {
  const name = CHANNELS[channel] ?? channel;
  const why = reason ? (REASONS[reason] ?? reason.replaceAll('_', ' ')) : null;
  const because = why ? ` (${why})` : '';
  switch (status) {
    case 'sent':
      return { text: `${name} sent${with_report ? ' with the report' : ''}`, tone: 'good' };
    case 'skipped':
      return { text: `${name} not sent${because}`, tone: 'plain' };
    case 'failed':
      return { text: `${name} failed${because}`, tone: 'problem' };
    case 'unknown':
      return { text: `${name} may not have arrived${because}`, tone: 'problem' };
    default:
      // A reason on a waiting message is what stopped the last try.
      return {
        text: `${name} waiting${why ? `, will be tried again${because}` : ''}`,
        tone: 'plain',
      };
  }
}

export function deliveryLines(deliveries: readonly MessageDelivery[] | undefined): DeliveryLine[] {
  return [...(deliveries ?? [])]
    .sort((a, b) => CHANNEL_ORDER.indexOf(a.channel) - CHANNEL_ORDER.indexOf(b.channel))
    .map(lineOf);
}

/** Whether the customer has this version as an email attachment: for sure, or perhaps. Null when not. */
export function emailedCopy(
  deliveries: readonly MessageDelivery[] | undefined,
): { certain: boolean; at: string } | null {
  const email = deliveries?.find((d) => d.channel === 'email' && d.with_report);
  if (!email || !['sending', 'sent', 'unknown'].includes(email.status)) return null;
  return { certain: email.status === 'sent', at: email.at };
}
