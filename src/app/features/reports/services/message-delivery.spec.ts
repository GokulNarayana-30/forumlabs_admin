import { deliveryLines, emailedCopy, MessageDelivery } from './message-delivery';

const delivery = (over: Partial<MessageDelivery>): MessageDelivery => ({
  channel: 'email',
  status: 'sent',
  reason: null,
  at: '2026-12-20T08:00:00.000Z',
  with_report: false,
  ...over,
});

describe('what became of the notices about a report (audit D1, 261220-c4h)', () => {
  it.each<[Partial<MessageDelivery>, string, string]>([
    [{ with_report: true }, 'Email sent with the report', 'good'],
    [{}, 'Email sent', 'good'],
    [{ channel: 'push' }, 'App notice sent', 'good'],
    [
      { status: 'skipped', reason: 'email_updates_off' },
      'Email not sent (the customer switched emails off)',
      'plain',
    ],
    [
      { channel: 'sms', status: 'skipped', reason: 'channel_off' },
      'SMS not sent (this kind of message is not switched on)',
      'plain',
    ],
    [{ status: 'failed', reason: 'rejected' }, 'Email failed (refused)', 'problem'],
    [
      { channel: 'sms', status: 'unknown', reason: 'timeout' },
      'SMS may not have arrived (no answer)',
      'problem',
    ],
    [{ status: 'queued' }, 'Email waiting', 'plain'],
    [
      { status: 'queued', reason: 'network' },
      'Email waiting, will be tried again (the service could not be reached)',
      'plain',
    ],
    [{ status: 'sending' }, 'Email waiting', 'plain'],
    // A newer server may know a code that this page does not.
    [{ status: 'skipped', reason: 'some_new_code' }, 'Email not sent (some new code)', 'plain'],
  ])('%o: %s', (over, text, tone) => {
    expect(deliveryLines([delivery(over)])).toEqual([{ text, tone }]);
  });

  it('the email comes first, and an older server gives no lines', () => {
    const lines = deliveryLines([
      delivery({ channel: 'push' }),
      delivery({ channel: 'sms' }),
      delivery({}),
    ]);
    expect(lines.map((line) => line.text)).toEqual(['Email sent', 'SMS sent', 'App notice sent']);
    expect(deliveryLines(undefined)).toEqual([]);
  });

  it.each<[string, Partial<MessageDelivery>, { certain: boolean } | null]>([
    ['sent with the report', { with_report: true }, { certain: true }],
    ['no answer', { with_report: true, status: 'unknown', reason: 'timeout' }, { certain: false }],
    ['on its way', { with_report: true, status: 'sending' }, { certain: false }],
    ['refused', { with_report: true, status: 'failed', reason: 'rejected' }, null],
    ['sent without the file', {}, null],
    ['never sent', { status: 'skipped', reason: 'no_email' }, null],
  ])('whether the customer has the PDF by email: %s', (_label, over, expected) => {
    const copy = emailedCopy([delivery({ channel: 'push' }), delivery(over)]);
    expect(copy && { certain: copy.certain }).toEqual(expected);
  });
});
