import { describe, expect, it } from 'vitest';
import type { SettlementDay } from './phlebotomists.service';
import {
  differenceText,
  leftFromOtherDays,
  settlementDayTag,
  settlementDayText,
} from './settlement-text';

const day = (change: Partial<SettlementDay> = {}): SettlementDay => ({
  date: '2026-12-24',
  state: 'open',
  cash_collected_paise: 0,
  own_upi_collected_paise: 0,
  cash_handed_in_paise: 0,
  own_upi_handed_in_paise: 0,
  short_paise: 0,
  extra_paise: 0,
  left_paise: 0,
  note: null,
  recorded_by: null,
  recorded_at: null,
  ...change,
});
const taken = { cash_collected_paise: 150_000, own_upi_collected_paise: 45_050 };

describe('one day of the settlement, in words', () => {
  it.each<[Partial<SettlementDay>, string, string]>([
    [
      { ...taken, left_paise: 195_050 },
      'Took ₹1,500 in cash and ₹450.50 on their own UPI. Nothing handed in yet.',
      'Not handed in',
    ],
    [
      {
        ...taken,
        state: 'handover_recorded',
        cash_handed_in_paise: 150_000,
        left_paise: 45_050,
      },
      'Took ₹1,500 in cash and ₹450.50 on their own UPI. Handed in ₹1,500 in cash: ₹450.50 still to hand in.',
      'Partly handed in',
    ],
    [
      {
        ...taken,
        state: 'handover_recorded',
        cash_handed_in_paise: 150_000,
        own_upi_handed_in_paise: 45_050,
      },
      'Took ₹1,500 in cash and ₹450.50 on their own UPI. Handed in ₹1,500 in cash and ₹450.50 by UPI.',
      'Handed in, not closed yet',
    ],
    [
      {
        cash_collected_paise: 150_000,
        state: 'reconciled',
        cash_handed_in_paise: 140_000,
        short_paise: 10_000,
      },
      'Took ₹1,500 in cash. Handed in ₹1,400 in cash: ₹100 short.',
      'Closed',
    ],
    [
      { cash_collected_paise: 150_000, state: 'reconciled', short_paise: 150_000 },
      'Took ₹1,500 in cash. Nothing handed in: ₹1,500 short.',
      'Closed',
    ],
    [
      { state: 'handover_recorded', cash_handed_in_paise: 3_000, extra_paise: 3_000 },
      'Took nothing. Handed in ₹30 in cash: ₹30 too much.',
      'Handed in, not closed yet',
    ],
    [
      {
        cash_collected_paise: 150_000,
        state: 'reopened',
        cash_handed_in_paise: 140_000,
        left_paise: 10_000,
      },
      'Took ₹1,500 in cash. Handed in ₹1,400 in cash: ₹100 still to hand in.',
      'Opened again',
    ],
  ])('%o', (change, text, label) => {
    expect(settlementDayText(day(change))).toBe(text);
    expect(settlementDayTag(day(change)).label).toBe(label);
  });
});

describe('one person in the settlement', () => {
  it('money that is left from days that are not on the screen', () => {
    const left = (cash_paise: number, own_upi_paise: number, left_paise: number) =>
      leftFromOtherDays({
        left_paise,
        to_hand_in: { cash_paise, own_upi_paise, since: null, over_limit: false },
      });
    expect(left(80_000, 10_000, 30_000)).toBe(60_000);
    expect(left(80_000, 0, 80_000)).toBe(0);
    // A day of the list that is settled since then.
    expect(left(0, 0, 80_000)).toBe(0);
  });

  it('what does not fit, in words', () => {
    expect(differenceText({ short_paise: 5_000, extra_paise: 0 })).toBe('₹50 short');
    expect(differenceText({ short_paise: 5_000, extra_paise: 3_050 })).toBe(
      '₹50 short and ₹30.50 too much',
    );
    expect(differenceText({ short_paise: 0, extra_paise: 0 })).toBe('');
  });
});
