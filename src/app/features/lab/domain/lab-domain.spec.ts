import { describe, expect, it } from 'vitest';
import {
  OPEN_AGE_DAYS,
  ageToDays,
  computeFormulaResults,
  defaultRangeText,
  evaluateResultFlag,
  formatAgeBand,
  isUnreadableNumber,
  parseResultValue,
  patientAgeDaysIst,
  patientAgeText,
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
    // 21,900 days are 60 blocks of 365 days, but the 60th birthday comes 15 days later.
    expect(patientAgeText({ patient_age: '59 Y', age_days: 21900 })).toBe('59 Y');
    expect(patientAgeText({ age_days: 0 })).toBe('0 D');
    expect(patientAgeText({ age_days: 29 })).toBe('29 D');
    expect(patientAgeText({ age_days: 180 })).toBe('6 M');
    expect(patientAgeText({ age_days: 12692 })).toBe('34 Y');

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

  // Same cases as the API's lab-domain.spec.ts: the screen and the server must read a number alike.
  it('reads a comma as a thousands mark only, and names the numbers it cannot read', () => {
    expect(parseResultValue('1,250')).toEqual({ kind: 'number', value: 1250 });
    expect(parseResultValue('1,20,000')).toEqual({ kind: 'number', value: 120000 });
    expect(parseResultValue('< 1,250')).toEqual({ kind: 'less', value: 1250 });
    expect(parseResultValue('1,000 - 1,500')).toEqual({ kind: 'between', low: 1000, high: 1500 });
    expect(parseResultValue('12,5')).toEqual({ kind: 'text' });
    for (const text of ['12,5', '0,125', '12..5', '1 250', '<12,5', '3 - 4,5', '- 5', '01,250']) {
      expect(isUnreadableNumber(text), text).toBe(true);
    }
    for (const text of [
      '12.5',
      '1,250',
      '<0.01',
      '2-3',
      '2+',
      '4 +',
      '++',
      '1:80',
      '> 1:160',
      'Nil',
      'Not detected',
      '-',
      '',
      'Plenty',
      'Haemolysed',
    ]) {
      expect(isUnreadableNumber(text), text).toBe(false);
    }
  });

  // Audit 2027-01-01, H2: these were saved as text, so a critical value went out without its mark.
  it('refuses a number with a unit, a star or a letter, which would lose its mark', () => {
    for (const text of [
      '7.2 mmol/L',
      '7.2mmol/L',
      '7.2*',
      '*7.2',
      '7.2 H',
      'H 7.2',
      '101*',
      '4 units',
      'O.9',
      '1O1',
      '7.2 (repeat)',
      '< 0.5 mg',
      '4-6 /hpf',
      'less than 0.5',
      '~7',
      '7/2',
      '1/40',
      '7:2',
      '7.2+',
      '13+',
      '10^3',
      '12.5 mg',
      '5%',
      '7½',
      '७.२',
      '7.2\u200b',
    ]) {
      expect(isUnreadableNumber(text), text).toBe(true);
    }
  });
});
