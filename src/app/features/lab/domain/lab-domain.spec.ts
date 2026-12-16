import { describe, expect, it } from 'vitest';
import {
  OPEN_AGE_DAYS,
  ageToDays,
  computeFormulaResults,
  defaultRangeText,
  evaluateResultFlag,
  formatAgeBand,
  formatPatientAge,
  patientAgeDaysIst,
  rangeCoverageGaps,
  rangeSetSignature,
  selectReferenceRange,
  splitAgeDays,
  validateReferenceRanges,
} from './lab-domain';

describe('Admin lab-domain', () => {
  it('returns null flag (not assessed) when range is missing or text-only without numeric limits', () => {
    expect(evaluateResultFlag('12', null, 'numeric').flag).toBeNull();
    expect(
      evaluateResultFlag(
        '40',
        {
          gender: 'any',
          minAgeDays: 0,
          maxAgeDays: 4382,
          lowValue: null,
          highValue: null,
          textRange: 'No paediatric interval set',
        },
        'numeric',
      ).flag,
    ).toBeNull();
  });

  it('flags numeric limits, critical bounds, and qualitative options accurately', () => {
    const band = {
      gender: 'any' as const,
      minAgeDays: 0,
      maxAgeDays: OPEN_AGE_DAYS,
      lowValue: 10,
      highValue: 20,
      criticalLow: 5,
      criticalHigh: 30,
      textRange: '10 - 20',
    };
    expect(evaluateResultFlag('4', band, 'numeric').flag).toBe('critical_low');
    expect(evaluateResultFlag('8', band, 'numeric').flag).toBe('low');
    expect(evaluateResultFlag('15', band, 'numeric').flag).toBe('normal');
    expect(evaluateResultFlag('25', band, 'numeric').flag).toBe('high');
    expect(evaluateResultFlag('35', band, 'numeric').flag).toBe('critical_high');

    expect(
      evaluateResultFlag(
        'Positive',
        {
          gender: 'any',
          minAgeDays: 0,
          maxAgeDays: OPEN_AGE_DAYS,
          lowValue: null,
          highValue: null,
          textRange: 'Negative',
        },
        'select',
        'Negative,Positive',
      ).flag,
    ).toBe('abnormal');
  });

  it('validates bands, age conversion, gaps, and signatures', () => {
    expect(ageToDays(12, 'years')).toBe(4383);
    expect(splitAgeDays(4383)).toEqual({ value: 12, unit: 'years' });
    expect(formatAgeBand(0, OPEN_AGE_DAYS)).toBe('All ages');
    expect(defaultRangeText(1, 2, 'U/L')).toBe('1 - 2 U/L');

    const chosen = selectReferenceRange(
      [
        {
          gender: 'any' as const,
          minAgeDays: 0,
          maxAgeDays: OPEN_AGE_DAYS,
          lowValue: 1,
          highValue: 10,
          textRange: null,
        },
        {
          gender: 'female' as const,
          minAgeDays: 4383,
          maxAgeDays: OPEN_AGE_DAYS,
          lowValue: 2,
          highValue: 8,
          textRange: null,
        },
      ],
      'female',
      8000,
    );
    expect(chosen?.gender).toBe('female');

    expect(
      validateReferenceRanges(
        [
          {
            gender: 'any',
            minAgeDays: 0,
            maxAgeDays: 200,
            lowValue: 5,
            highValue: 2,
            textRange: null,
          },
        ],
        'numeric',
      ).length,
    ).toBeGreaterThan(0);

    expect(
      rangeCoverageGaps(
        [
          {
            gender: 'any',
            minAgeDays: 10,
            maxAgeDays: 20,
            lowValue: 1,
            highValue: 2,
            textRange: null,
          },
        ],
        'male',
      ),
    ).toEqual([
      [0, 9],
      [21, OPEN_AGE_DAYS],
    ]);

    expect(rangeSetSignature([], 'Kit A')).not.toBe(rangeSetSignature([], 'Kit B'));

    // Midnight IST birthday boundary + "other" gender matching only "any"
    expect(patientAgeDaysIst('2026-12-01', '2026-12-10T18:29:59Z')).toBe(9);
    expect(patientAgeDaysIst('2026-12-01', '2026-12-10T18:30:01Z')).toBe(10);
    expect(formatPatientAge(0)).toBe('0 D');
    expect(formatPatientAge(29)).toBe('29 D');
    expect(formatPatientAge(30)).toBe('1 M');
    expect(formatPatientAge(180)).toBe('6 M');
    expect(formatPatientAge(365)).toBe('1 Y');
    expect(formatPatientAge(12692)).toBe('34 Y');

    const anyOnly = selectReferenceRange(
      [
        {
          gender: 'male' as const,
          minAgeDays: 0,
          maxAgeDays: OPEN_AGE_DAYS,
          lowValue: 13,
          highValue: 17,
          textRange: null,
        },
        {
          gender: 'any' as const,
          minAgeDays: 0,
          maxAgeDays: OPEN_AGE_DAYS,
          lowValue: 12,
          highValue: 16,
          textRange: null,
        },
      ],
      'other',
      8000,
    );
    expect(anyOnly?.gender).toBe('any');

    const calculated = computeFormulaResults(
      [
        { id: 'a', code: 'P.A', formula: null },
        { id: 'b', code: 'P.B', formula: '{A} * 2' },
      ],
      new Map([['a', '12.5']]),
      { ageYears: 30, gender: 'male' },
    );
    expect(calculated.get('b')).toBe('25');
  });
});
