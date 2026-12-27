import { describe, expect, it } from 'vitest';
import { mondayOf, monthRange, periodRange } from './work-period';

describe('periodRange', () => {
  it.each([
    // A Friday; the week began on Monday.
    ['today', '2026-12-25', '2026-12-25', '2026-12-25'],
    ['week', '2026-12-25', '2026-12-21', '2026-12-25'],
    ['week', '2026-12-27', '2026-12-21', '2026-12-27'],
    ['week', '2026-12-28', '2026-12-28', '2026-12-28'],
    // The week goes over the new year, the month does not.
    ['week', '2027-01-01', '2026-12-28', '2027-01-01'],
    ['month', '2027-01-01', '2027-01-01', '2027-01-01'],
    ['last_month', '2027-01-01', '2026-12-01', '2026-12-31'],
    ['last_month', '2028-03-31', '2028-02-01', '2028-02-29'],
  ] as const)('%s on %s is %s to %s', (period, today, from, to) => {
    expect(periodRange(period, today)).toEqual({ from, to });
  });
});

it('a week begins on Monday, also over the new year', () => {
  expect(['2026-12-28', '2027-01-01', '2027-01-03', '2027-01-04'].map(mondayOf)).toEqual([
    '2026-12-28',
    '2026-12-28',
    '2026-12-28',
    '2027-01-04',
  ]);
});

describe('monthRange', () => {
  it.each([
    ['2026-11', '2026-11-01', '2026-11-30'],
    ['2026-12', '2026-12-01', '2026-12-25'],
    ['2024-02', '2024-02-01', '2024-02-29'],
  ])('%s is %s to %s', (month, from, to) => {
    expect(monthRange(month, '2026-12-25')).toEqual({ from, to });
  });
});
