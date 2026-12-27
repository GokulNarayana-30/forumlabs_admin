import { describe, expect, it } from 'vitest';
import type { Presence } from './phlebotomists.service';
import { planText, presenceText, shiftText, someNames } from './shift-text';

const MORNING = { shift: 'morning', start: '06:00', end: '14:00' } as const;

describe('the words about shifts', () => {
  it('a shift with its times, also around noon and midnight', () => {
    expect(shiftText(MORNING)).toBe('Morning, 6:00 AM to 2:00 PM');
    expect(shiftText({ shift: 'second', start: '12:30', end: '20:05' })).toBe(
      'Second, 12:30 PM to 8:05 PM',
    );
    expect(shiftText({ shift: 'morning', start: '00:15', end: '12:00' })).toBe(
      'Morning, 12:15 AM to 12:00 PM',
    );
  });

  it('a plan, and only the part of it that changes', () => {
    expect(planText({ shift: 'morning', weekdays: [3] })).toBe('Morning shift, week off Wednesday');
    expect(planText({ shift: null, weekdays: [] })).toBe('no fixed shift, no week off');
    expect(planText({ weekdays: [1, 4] })).toBe('week off Monday and Thursday');
    expect(planText({ shift: 'second' })).toBe('Second shift');
  });

  it('somebody who is not on duty', () => {
    const said = (state: Presence['state'], change: Partial<Presence> = {}) =>
      presenceText({ state, planned: null, late_minutes: null, ended_at: null, ...change });
    expect(said('not_here', { planned: MORNING })).toBe('Not here: shift 6:00 AM to 2:00 PM');
    expect(said('later', { planned: MORNING })).toBe('Shift 6:00 AM to 2:00 PM');
    expect(said('ended', { ended_at: '2026-12-28T08:35:00.000Z' })).toBe('Duty ended at 2:05 PM');
    expect(said('weekly_off')).toBe('Week off');
    expect(said('leave')).toBe('On leave');
    expect(said('no_shift')).toBe('Not on duty');
  });

  it('names, without a long list', () => {
    expect(someNames([])).toBe('');
    expect(someNames(['Asha', 'Ravi'])).toBe('Asha and Ravi');
    expect(someNames(['A', 'B', 'C', 'D'])).toBe('A, B, C and D');
    expect(someNames(['A', 'B', 'C', 'D', 'E'])).toBe('A, B, C and 2 more');
  });
});
