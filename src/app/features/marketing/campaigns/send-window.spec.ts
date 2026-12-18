import {
  DEFAULT_SEND_WINDOW,
  clockLabel,
  heldUntil,
  nextDispatch,
  sendTimeLabel,
} from './send-window';

const ist = (wall: string) => Date.parse(`${wall}:00+05:30`);

describe('send window (offers go out 10:00 to 20:00 IST)', () => {
  const held = (wall: string, window = DEFAULT_SEND_WINDOW) => heldUntil(ist(wall), window);

  it('inside the window nothing is held: 10:00 and 19:59 go out', () => {
    expect(held('2026-12-18T10:00')).toBeNull();
    expect(held('2026-12-18T14:30')).toBeNull();
    expect(held('2026-12-18T19:59')).toBeNull();
  });

  it('from 20:00 it waits for 10:00 the next day, across a month and a year end', () => {
    expect(held('2026-12-18T20:00')).toBe(ist('2026-12-19T10:00'));
    expect(held('2026-12-18T23:59')).toBe(ist('2026-12-19T10:00'));
    expect(held('2026-12-31T21:00')).toBe(ist('2027-01-01T10:00'));
  });

  it('before 10:00 it waits for 10:00 the same day, also just after midnight IST', () => {
    expect(held('2026-12-19T00:00')).toBe(ist('2026-12-19T10:00'));
    expect(held('2026-12-19T09:59')).toBe(ist('2026-12-19T10:00'));
  });

  it('uses hours a super admin has narrowed', () => {
    const narrow = { start: '11:30', end: '18:00' };
    expect(held('2026-12-18T11:29', narrow)).toBe(ist('2026-12-18T11:30'));
    expect(held('2026-12-18T11:30', narrow)).toBeNull();
    expect(held('2026-12-18T18:00', narrow)).toBe(ist('2026-12-19T11:30'));
  });

  it('Send Now counts from the next whole minute, when the server picks it up', () => {
    expect(nextDispatch(ist('2026-12-18T19:58') + 30_000)).toBe(ist('2026-12-18T19:59'));
    expect(nextDispatch(ist('2026-12-18T19:59') + 1_000)).toBe(ist('2026-12-18T20:00'));
  });

  it('says times the way staff do', () => {
    const now = ist('2026-12-18T20:12');
    expect(clockLabel('00:05')).toBe('12:05 AM');
    expect(clockLabel('12:00')).toBe('12:00 PM');
    expect(clockLabel('20:00')).toBe('8:00 PM');
    expect(sendTimeLabel(ist('2026-12-18T21:00'), now)).toBe('today at 9:00 PM');
    expect(sendTimeLabel(ist('2026-12-19T10:00'), now)).toBe('tomorrow at 10:00 AM');
    expect(sendTimeLabel(ist('2026-12-25T10:00'), now)).toBe('on 25 Dec 2026 at 10:00 AM');
  });
});
