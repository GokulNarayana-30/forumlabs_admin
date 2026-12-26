import { describe, expect, it } from 'vitest';
import { dutyPlaceText, dutyReasonText } from './duty-text';
import type { DutyMark } from './phlebotomists.service';

const mark = (change: Partial<DutyMark> = {}): DutyMark => ({
  mark_id: 'mark-1',
  kind: 'start',
  at: '2026-12-26T01:32:00.000Z',
  state: 'elsewhere',
  lab_name: 'Forum Labs',
  distance_m: 4612,
  pincode: '560041',
  area: 'Jayanagar',
  accuracy_m: 15,
  is_mocked: false,
  ask_reason: null,
  decided_by: null,
  decided_at: null,
  ...change,
});
const noPincode = { pincode: null, area: null };
const noLab = { lab_name: null, distance_m: null };
const asked = { state: 'waiting' as const, ...noPincode, ask_reason: 'wrong_place' as const };

describe('where duty started or ended', () => {
  it.each([
    ['at home', {}, '560041 Jayanagar, 4.6 km from Forum Labs'],
    ['near the lab', { distance_m: 320 }, '560041 Jayanagar, 320 m from Forum Labs'],
    ['at the lab', { state: 'at_lab', distance_m: 12 }, '560041 Jayanagar, at Forum Labs'],
    [
      'at the lab, saved before there was a pincode',
      { state: 'at_lab', ...noPincode },
      'at Forum Labs',
    ],
    ['with a lab that is not on the map', noLab, '560041 Jayanagar'],
    ['when Google did not answer', noPincode, '4.6 km from Forum Labs'],
    ['with neither', { ...noPincode, ...noLab }, 'Pincode not known'],
    [
      'roughly',
      { ...asked, accuracy_m: 900 },
      '4.6 km from Forum Labs, but the phone can be off by 900 m',
    ],
    [
      'roughly, without a lab',
      { ...asked, ...noLab, accuracy_m: 2100 },
      'The phone can be off by 2.1 km',
    ],
    ['nowhere', { ...asked, ...noLab, accuracy_m: null }, 'No location from the phone'],
    // Its tag says so, and the distance to a made-up place says nothing.
    ['at a made-up place', { ...asked, is_mocked: true }, ''],
  ] as [string, Partial<DutyMark>, string][])('%s', (_, change, text) => {
    expect(dutyPlaceText(mark(change))).toBe(text);
  });
});

it('shows a reason only when somebody chose one', () => {
  expect(dutyReasonText(mark())).toBe('');
  expect(dutyReasonText(mark(asked))).toBe('');
  expect(dutyReasonText(mark({ ...asked, ask_reason: 'away_for_work' }))).toBe(
    'Says: starts or ends work somewhere else that day',
  );
});
