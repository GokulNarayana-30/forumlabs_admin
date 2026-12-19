import { skipReasonLabel, skipReasonLines, stillInBoxCount } from './skip-reasons';

describe('why someone gets no push, in words', () => {
  it('lists the most common reason first and speaks of one person as one', () => {
    expect(skipReasonLines({ offers_off: 1, no_live_device: 3, no_consent: 16 })).toEqual([
      { code: 'no_consent', count: 16, text: 'have not agreed to offers' },
      { code: 'no_live_device', count: 3, text: 'have no phone with notifications on' },
      { code: 'offers_off', count: 1, text: 'turned offers off in the app' },
    ]);
    expect(skipReasonLines({ no_consent: 1 })[0].text).toBe('has not agreed to offers');
  });

  it('no reasons, no lines: an older API, or nobody skipped', () => {
    expect(skipReasonLines(undefined)).toEqual([]);
    expect(skipReasonLines({})).toEqual([]);
    expect(skipReasonLines({ no_consent: 0 })).toEqual([]);
  });

  it('a code this screen does not know is still counted, never shown raw', () => {
    expect(skipReasonLines({ something_new: 4 })).toEqual([
      { code: 'something_new', count: 4, text: 'could not get it for another reason' },
    ]);
    expect(skipReasonLabel('something_new')).toBe('Could not get this offer');
    expect(skipReasonLabel(null)).toBe('—');
  });

  it('only people who agreed to offers find it in the box', () => {
    expect(
      stillInBoxCount({
        no_consent: 16,
        offers_off: 2,
        account_inactive: 1,
        quiet_hours: 5,
        no_live_device: 3,
        daily_cap_exceeded: 2,
        weekly_cap_exceeded: 1,
      }),
    ).toBe(6);
    expect(stillInBoxCount(undefined)).toBe(0);
  });
});
