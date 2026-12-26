import { describe, expect, it } from 'vitest';
import {
  monthLabel,
  payDayPaid,
  payDayVisits,
  payRateText,
  payStateText,
  shiftMonth,
} from './pay-text';

const rate = { per_visit_paise: 5000, from_visit: 1, nobody_home_paise: null };
const day = {
  date: '2026-11-14',
  samples_at_lab: 8,
  nobody_home: 1,
  waiting_for_lab: 0,
  taken_again: 1,
  paid_visits: 2,
  paid_nobody_home: 1,
  per_visit_paise: 5000,
  nobody_home_paise: 2050,
  amount_paise: 12050,
};

describe('the words about extra pay', () => {
  it('months, also over the end of a year', () => {
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(monthLabel('2026-12')).toBe('December 2026');
  });

  it('what a visit pays', () => {
    expect(payRateText(rate)).toBe('₹50 for each visit');
    expect(payRateText({ ...rate, from_visit: 2 })).toBe(
      '₹50 for each visit after the first of the day',
    );
    expect(payRateText({ ...rate, from_visit: 7, nobody_home_paise: 2050 })).toBe(
      '₹50 for each visit after the first 6 of the day, ₹20.50 when nobody was home',
    );
    expect(payRateText({ ...rate, per_visit_paise: null })).toBe('no extra pay');
  });

  it('what there was on a day, and what is paid for it', () => {
    expect(payDayVisits(day)).toBe(
      '8 with samples at the lab, 1 with nobody home, 1 to take a spoiled sample again',
    );
    expect(payDayPaid(day)).toBe('2 × ₹50 and 1 × ₹20.50');
    expect(payDayPaid({ ...day, paid_visits: 0, paid_nobody_home: 0 })).toBe('');
  });

  it('where the amount of a month stands', () => {
    const open = { state: 'open', approved_by: null, days: [day] } as const;
    const approved = { ...open, state: 'approved', approved_by: 'Meena Finance' } as const;
    expect(payStateText({ month_over: false }, { ...open, days: [day] })).toBe('Up to now');
    expect(payStateText({ month_over: true }, { ...open, days: [day] })).toBe('Not approved yet');
    expect(payStateText({ month_over: true }, { ...open, days: [] })).toBe(
      'No visits with extra pay',
    );
    expect(payStateText({ month_over: true }, { ...approved, days: [day] })).toBe(
      'Approved by Meena Finance',
    );
    // The account of whoever approved it is gone.
    expect(payStateText({ month_over: true }, { ...approved, approved_by: null, days: [] })).toBe(
      'Approved by finance',
    );
  });
});
