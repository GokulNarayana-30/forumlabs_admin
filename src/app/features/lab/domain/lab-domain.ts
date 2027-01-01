export type LabPatientGender = 'male' | 'female' | 'other';
export type LabRangeGender = 'any' | 'male' | 'female';
export type LabParameterDataType = 'numeric' | 'text' | 'select';
export type LabResultFlag =
  'normal' | 'low' | 'high' | 'critical_low' | 'critical_high' | 'abnormal';

export interface ReferenceRangeInput {
  gender: LabRangeGender;
  minAgeDays: number;
  maxAgeDays: number;
  lowValue: number | null;
  highValue: number | null;
  criticalLow?: number | null;
  criticalHigh?: number | null;
  textRange: string | null;
}

export const DAYS_PER_YEAR = 365.25;
export const DAYS_PER_MONTH = DAYS_PER_YEAR / 12;
export const OPEN_AGE_DAYS = 54788;
const OPEN_FROM_DAYS = 36500;

export function selectReferenceRange<T extends ReferenceRangeInput>(
  ranges: readonly T[],
  gender: LabPatientGender,
  ageDays: number,
): T | null {
  if (!ranges || ranges.length === 0) return null;

  const candidates = ranges.filter(
    (r) =>
      ageDays >= r.minAgeDays &&
      r.maxAgeDays >= ageDays &&
      (r.gender === gender || r.gender === 'any'),
  );
  const genderMatched = candidates.filter((r) => r.gender === gender);
  const applicable = genderMatched.length > 0 ? genderMatched : candidates;
  return applicable.reduce<T | null>((best, range) => {
    if (!best || range.maxAgeDays - range.minAgeDays < best.maxAgeDays - best.minAgeDays) {
      return range;
    }
    return best;
  }, null);
}

export function formatReferenceText(range: ReferenceRangeInput | null): string {
  if (!range) return '-';
  if (range.textRange) return range.textRange;
  if (range.lowValue !== null && range.highValue !== null) {
    return `${range.lowValue} - ${range.highValue}`;
  }
  if (range.lowValue !== null) return `>= ${range.lowValue}`;
  if (range.highValue !== null) return `<= ${range.highValue}`;
  return '-';
}

export type ParsedResultValue =
  | { kind: 'number'; value: number }
  | { kind: 'between'; low: number; high: number }
  | { kind: 'less'; value: number }
  | { kind: 'greater'; value: number }
  | { kind: 'text' };

/** A comma is a thousands mark only: 1,250 or 1,234,567, or the Indian 1,20,000. */
const GROUPED = String.raw`(?:[1-9]\d{0,2}(?:,\d{3})+|[1-9]\d?(?:,\d{2})+,\d{3})`;
const NUM = String.raw`(?:(?:${GROUPED}|\d+)(?:\.\d*)?|\.\d+)`;
const PLAIN_NUMBER = new RegExp(`^[-+]?${NUM}$`);
const COMPARATOR = new RegExp(`^(<=|>=|≤|≥|<|>)\\s*(${NUM})$`);
const BETWEEN = new RegExp(`^(${NUM})\\s*(?:-|–|—|to)\\s*(${NUM})$`, 'i');
const NONE_SEEN = new Set(['nil', 'none', 'none seen', 'absent', 'not seen', 'not detected']);
const TOO_MANY = new Set([
  'plenty',
  'packed',
  'numerous',
  'many',
  'full field',
  'tntc',
  'too numerous to count',
]);

/** The number of a text that matched NUM. */
function toNumber(text: string): number {
  return Number(text.replace(/,/g, ''));
}

/** Reads a typed result. A decimal comma is not a number: "12,5" is `text`, never 125. */
export function parseResultValue(valueText: string): ParsedResultValue {
  const text = valueText.trim();
  if (PLAIN_NUMBER.test(text)) return { kind: 'number', value: toNumber(text) };
  const comparator = text.match(COMPARATOR);
  if (comparator) {
    const value = toNumber(comparator[2]!);
    return comparator[1]!.includes('<') || comparator[1] === '≤'
      ? { kind: 'less', value }
      : { kind: 'greater', value };
  }
  const between = text.match(BETWEEN);
  if (between) {
    const a = toNumber(between[1]!);
    const b = toNumber(between[2]!);
    return { kind: 'between', low: Math.min(a, b), high: Math.max(a, b) };
  }
  const word = text.toLowerCase();
  if (NONE_SEEN.has(word)) return { kind: 'number', value: 0 };
  if (TOO_MANY.has(word)) return { kind: 'greater', value: Number.POSITIVE_INFINITY };
  return { kind: 'text' };
}

/** A grade from "1+" to "4+", or a titre such as "1:80". "7/2" and "7:2" are not: they are slips for 7.2. */
const GRADE_OR_TITRE = /^(?:[1-4]\s*\+|(?:[<>]=?|[≤≥])?\s*1\s*:\s*\d+)$/;

/**
 * The result of a numeric parameter that holds a digit but cannot be read as a number, such as "12,5", "7.2 mmol/L",
 * "101*" or "O.9". The API refuses it: as text it would carry no flag, not even a critical one.
 */
export function isUnreadableNumber(valueText: string): boolean {
  const text = valueText.trim();
  return (
    /\p{N}/u.test(text) && parseResultValue(text).kind === 'text' && !GRADE_OR_TITRE.test(text)
  );
}

function hasNumericLimits(range: ReferenceRangeInput): boolean {
  return [range.lowValue, range.highValue, range.criticalLow, range.criticalHigh].some(
    (v) => v != null,
  );
}

function flagBetween(lowEnd: number, highEnd: number, range: ReferenceRangeInput): LabResultFlag {
  if (range.criticalLow != null && lowEnd < range.criticalLow) return 'critical_low';
  if (range.criticalHigh != null && highEnd > range.criticalHigh) return 'critical_high';
  if (range.lowValue != null && lowEnd < range.lowValue) return 'low';
  if (range.highValue != null && highEnd > range.highValue) return 'high';
  return 'normal';
}

function flagBelow(x: number, range: ReferenceRangeInput): LabResultFlag | null {
  if (range.criticalLow != null && x <= range.criticalLow) return 'critical_low';
  if (range.lowValue != null && x <= range.lowValue) return 'low';
  const noLowerLimit =
    (range.lowValue == null || range.lowValue === 0) &&
    (range.criticalLow == null || range.criticalLow <= 0);
  if (noLowerLimit && (range.highValue == null || x <= range.highValue)) return 'normal';
  return null;
}

function flagAbove(x: number, range: ReferenceRangeInput): LabResultFlag | null {
  if (range.criticalHigh != null && x >= range.criticalHigh) return 'critical_high';
  if (range.highValue != null && x >= range.highValue) return 'high';
  if (
    range.highValue == null &&
    range.criticalHigh == null &&
    (range.lowValue == null || x >= range.lowValue)
  ) {
    return 'normal';
  }
  return null;
}

export function expectedResultValues(
  textRange: string | null | undefined,
  selectOptions?: string | null,
): string[] | null {
  if (!textRange) return null;
  const expected = textRange
    .split('|')
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);
  if (expected.length === 0) return null;
  const options = new Set(
    (selectOptions ?? '')
      .split(',')
      .map((v) => v.trim().toLowerCase())
      .filter(Boolean),
  );
  const isValueList =
    options.size > 0
      ? expected.every((v) => options.has(v))
      : expected.length === 1 && !expected[0]!.includes(',');
  return isValueList ? expected : null;
}

export function evaluateResultFlag(
  valueText: string,
  range: ReferenceRangeInput | null,
  dataType: LabParameterDataType,
  selectOptions?: string | null,
): {
  valueNumeric: number | null;
  flag: LabResultFlag | null;
  referenceText: string;
} {
  const trimmed = valueText.trim();
  const referenceText = formatReferenceText(range);
  if (!trimmed) return { valueNumeric: null, flag: null, referenceText };

  if (dataType === 'numeric') {
    const parsed = parseResultValue(trimmed);
    const valueNumeric = parsed.kind === 'number' ? parsed.value : null;
    if (!range || !hasNumericLimits(range)) return { valueNumeric, flag: null, referenceText };
    let flag: LabResultFlag | null = null;
    if (parsed.kind === 'number') flag = flagBetween(parsed.value, parsed.value, range);
    else if (parsed.kind === 'between') flag = flagBetween(parsed.low, parsed.high, range);
    else if (parsed.kind === 'less') flag = flagBelow(parsed.value, range);
    else if (parsed.kind === 'greater') flag = flagAbove(parsed.value, range);
    if (flag === 'normal' && range.lowValue == null && range.highValue == null) flag = null;
    return { valueNumeric, flag, referenceText };
  }

  const expected = expectedResultValues(range?.textRange, selectOptions);
  if (!expected) return { valueNumeric: null, flag: null, referenceText };
  return {
    valueNumeric: null,
    flag: expected.includes(trimmed.toLowerCase()) ? 'normal' : 'abnormal',
    referenceText,
  };
}

export type AgeUnit = 'days' | 'months' | 'years';

export function ageToDays(value: number, unit: AgeUnit): number {
  if (unit === 'days') return Math.round(value);
  return Math.floor(value * (unit === 'months' ? DAYS_PER_MONTH : DAYS_PER_YEAR) + 0.5);
}

export function splitAgeDays(days: number): { value: number; unit: AgeUnit } {
  if (days > 0) {
    const years = Math.round(days / DAYS_PER_YEAR);
    if (years > 0 && ageToDays(years, 'years') === days) return { value: years, unit: 'years' };
    const months = Math.round(days / DAYS_PER_MONTH);
    if (months > 0 && ageToDays(months, 'months') === days)
      return { value: months, unit: 'months' };
  }
  return { value: days, unit: 'days' };
}

export function isOpenEndedAge(maxAgeDays: number): boolean {
  return maxAgeDays >= OPEN_FROM_DAYS;
}

function ageLabel(days: number): string {
  const { value, unit } = splitAgeDays(days);
  return `${value} ${value === 1 ? unit.slice(0, -1) : unit}`;
}

export function formatAgeBand(minAgeDays: number, maxAgeDays: number): string {
  const open = isOpenEndedAge(maxAgeDays);
  if (minAgeDays <= 0 && open) return 'All ages';
  if (open) return `${ageLabel(minAgeDays)} and over`;
  if (minAgeDays <= 0) return `Under ${ageLabel(maxAgeDays + 1)}`;
  return `${ageLabel(minAgeDays)} to under ${ageLabel(maxAgeDays + 1)}`;
}

export function defaultRangeText(
  low: number | null,
  high: number | null,
  unit: string | null,
): string | null {
  const u = unit ? ` ${unit}` : '';
  if (low != null && high != null) return `${low} - ${high}${u}`;
  if (high != null) return `<= ${high}${u}`;
  if (low != null) return `>= ${low}${u}`;
  return null;
}

export interface RangeProblem {
  row: number | null;
  message: string;
}

const GENDER_WORD: Record<LabRangeGender, string> = {
  any: 'any-sex',
  male: 'male',
  female: 'female',
};

export function validateReferenceRanges(
  ranges: readonly ReferenceRangeInput[],
  dataType: LabParameterDataType,
): RangeProblem[] {
  const problems: RangeProblem[] = [];
  ranges.forEach((r, row) => {
    const add = (message: string) => problems.push({ row, message });
    if (!Number.isInteger(r.minAgeDays) || !Number.isInteger(r.maxAgeDays) || r.minAgeDays < 0) {
      add('Ages must be whole days, 0 or more.');
    } else if (r.minAgeDays > r.maxAgeDays) {
      add('The age band ends before it starts.');
    } else if (r.maxAgeDays > OPEN_AGE_DAYS) {
      add('Ages must be under 150 years.');
    }
    const low = r.lowValue ?? null;
    const high = r.highValue ?? null;
    const cl = r.criticalLow ?? null;
    const ch = r.criticalHigh ?? null;
    const limits = [low, high, cl, ch];
    if (limits.some((v) => v != null && !Number.isFinite(v))) {
      add('Limits must be numbers.');
      return;
    }
    if (dataType !== 'numeric' && limits.some((v) => v != null)) {
      add('Only numeric results have limits; write the expected result in the report text.');
    }
    if (low != null && high != null && low > high) add('The low limit is above the high limit.');
    if (cl != null && ch != null && cl >= ch)
      add('The critical low must be below the critical high.');
    if (cl != null && low != null && cl >= low)
      add('The critical low must be below the low limit.');
    if (ch != null && high != null && ch <= high)
      add('The critical high must be above the high limit.');
    if (limits.every((v) => v == null) && !r.textRange?.trim())
      add('Enter limits or a report text.');
  });

  for (const gender of ['any', 'male', 'female'] as const) {
    const bands = ranges
      .map((r, row) => ({ r, row }))
      .filter(({ r }) => r.gender === gender && r.minAgeDays <= r.maxAgeDays)
      .sort((a, b) => a.r.minAgeDays - b.r.minAgeDays);
    for (let i = 1; i < bands.length; i++) {
      const before = bands[i - 1]!;
      if (bands[i]!.r.minAgeDays <= before.r.maxAgeDays) {
        problems.push({
          row: bands[i]!.row,
          message: `Overlaps the ${GENDER_WORD[gender]} band "${formatAgeBand(before.r.minAgeDays, before.r.maxAgeDays)}" (band ${before.row + 1}).`,
        });
      }
    }
  }
  return problems;
}

export function rangeCoverageGaps(
  ranges: readonly ReferenceRangeInput[],
  gender: 'male' | 'female',
  untilDays = OPEN_AGE_DAYS,
): Array<[number, number]> {
  const bands = ranges
    .filter((r) => (r.gender === gender || r.gender === 'any') && r.minAgeDays <= r.maxAgeDays)
    .map((r) => [
      r.minAgeDays,
      isOpenEndedAge(r.maxAgeDays) ? untilDays : Math.min(r.maxAgeDays, untilDays),
    ])
    .sort((a, b) => a[0]! - b[0]!);
  const gaps: Array<[number, number]> = [];
  let next = 0;
  for (const [min, max] of bands) {
    if (min! > next) gaps.push([next, Math.min(min! - 1, untilDays)]);
    next = Math.max(next, max! + 1);
    if (next > untilDays) break;
  }
  if (next <= untilDays) gaps.push([next, untilDays]);
  return gaps;
}

export function rangeSetSignature(
  ranges: readonly ReferenceRangeInput[],
  referenceSource: string | null,
): string {
  const rows = ranges
    .map((r) =>
      [
        r.gender,
        r.minAgeDays,
        r.maxAgeDays,
        r.lowValue,
        r.highValue,
        r.criticalLow,
        r.criticalHigh,
        r.textRange,
      ]
        .map((v) => (v == null ? '' : String(v)))
        .join('|'),
    )
    .sort();
  return JSON.stringify([referenceSource ?? '', ...rows]);
}

const IST_OFFSET_MS = 330 * 60_000;
const DAY_MS = 86_400_000;

/**
 * Whole IST (+05:30) calendar days from `dateOfBirth` (`yyyy-MM-dd` or ISO) to `at`.
 */
export function patientAgeDaysIst(dateOfBirth: string, at: string | Date): number {
  const dobPart = dateOfBirth.slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dobPart);
  if (!m) return 0;
  const dobUtcMs = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const instantMs = (at instanceof Date ? at : new Date(at)).getTime();
  if (!Number.isFinite(instantMs)) return 0;
  const wall = new Date(instantMs + IST_OFFSET_MS);
  const atUtcMs = Date.UTC(wall.getUTCFullYear(), wall.getUTCMonth(), wall.getUTCDate());
  return Math.max(0, Math.round((atUtcMs - dobUtcMs) / DAY_MS));
}

/** The age that the API counted from the birthday, as printed on the report. */
export function patientAgeText(patient: { patient_age?: string; age_days: number }): string {
  return patient.patient_age ?? roughAge(patient.age_days);
}

/** Only for an older API that sends no `patient_age`: it can be a year too high in the last two weeks before a birthday. */
function roughAge(ageDays: number): string {
  if (ageDays < 30) return `${Math.max(0, ageDays)} D`;
  if (ageDays < 365) return `${Math.max(1, Math.floor(ageDays / 30))} M`;
  return `${Math.floor(ageDays / 365)} Y`;
}

export interface FormulaContext {
  ageYears: number;
  gender: LabPatientGender;
}

export interface FormulaParameter {
  id: string;
  code: string;
  formula: string | null;
}

type FormulaValue = number | null;
type FormulaToken =
  | { type: 'number'; value: number }
  | { type: 'ref'; name: string }
  | { type: 'name'; name: string }
  | { type: 'op'; op: string };

function tokenizeFormula(formula: string): FormulaToken[] {
  const tokens: FormulaToken[] = [];
  let i = 0;
  while (i < formula.length) {
    const ch = formula[i]!;
    if (/\s/.test(ch)) {
      i++;
    } else if (ch === '{') {
      const end = formula.indexOf('}', i);
      if (end < 0) throw new Error(`Unclosed reference in formula: ${formula}`);
      const refName = formula.slice(i + 1, end).trim();
      if (!refName) throw new Error(`Empty reference in formula: ${formula}`);
      tokens.push({ type: 'ref', name: refName });
      i = end + 1;
    } else if (/[0-9.]/.test(ch)) {
      const m = formula.slice(i).match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?/i);
      if (!m) throw new Error(`Invalid number in formula: ${formula}`);
      tokens.push({ type: 'number', value: Number(m[0]) });
      i += m[0].length;
    } else if (/[A-Za-z_]/.test(ch)) {
      const m = formula.slice(i).match(/^[A-Za-z_][A-Za-z0-9_]*/)!;
      tokens.push({ type: 'name', name: m[0] });
      i += m[0].length;
    } else if ('+-*/^(),'.includes(ch)) {
      tokens.push({ type: 'op', op: ch });
      i++;
    } else {
      throw new Error(`Unexpected "${ch}" in formula: ${formula}`);
    }
  }
  return tokens;
}

function egfrCkdEpi2021(
  creatinineMgDl: number,
  ageYears: number,
  gender: LabPatientGender,
): number | null {
  if (!(creatinineMgDl > 0) || ageYears < 18 || (gender !== 'male' && gender !== 'female')) {
    return null;
  }
  const female = gender === 'female';
  const kappa = female ? 0.7 : 0.9;
  const alpha = female ? -0.241 : -0.302;
  const ratio = creatinineMgDl / kappa;
  return (
    142 *
    Math.pow(Math.min(ratio, 1), alpha) *
    Math.pow(Math.max(ratio, 1), -1.2) *
    Math.pow(0.9938, ageYears) *
    (female ? 1.012 : 1)
  );
}

const FORMULA_FUNCTIONS: Record<string, (args: number[], ctx: FormulaContext) => FormulaValue> = {
  min: (a) => (a.length ? Math.min(...a) : null),
  max: (a) => (a.length ? Math.max(...a) : null),
  abs: (a) => (a.length === 1 ? Math.abs(a[0]!) : null),
  sqrt: (a) => (a.length === 1 && a[0]! >= 0 ? Math.sqrt(a[0]!) : null),
  pow: (a) => (a.length === 2 ? Math.pow(a[0]!, a[1]!) : null),
  round: (a) => {
    if (a.length < 1 || a.length > 2) return null;
    const x = a[0]!;
    const digits = a[1] ?? 0;
    const f = Math.pow(10, digits);
    return Math.round((x + Math.sign(x) * Number.EPSILON) * f) / f;
  },
  ldl_friedewald: (a) =>
    a.length === 3 ? (a[2]! >= 400 ? null : a[0]! - a[1]! - a[2]! / 5) : null,
  vldl_from_tg: (a) => (a.length === 1 ? (a[0]! >= 400 ? null : a[0]! / 5) : null),
  egfr_ckd_epi_2021: (a, ctx) =>
    a.length === 1 ? egfrCkdEpi2021(a[0]!, ctx.ageYears, ctx.gender) : null,
};

function evaluateFormula(
  formula: string,
  values: ReadonlyMap<string, number>,
  ctx: FormulaContext,
): FormulaValue {
  const tokens = tokenizeFormula(formula);
  let pos = 0;
  const peek = () => tokens[pos];
  const isOp = (op: string) => peek()?.type === 'op' && (peek() as { op: string }).op === op;
  const expect = (op: string) => {
    if (!isOp(op)) throw new Error(`Expected "${op}"`);
    pos++;
  };
  const combine = (
    a: FormulaValue,
    b: FormulaValue,
    fn: (x: number, y: number) => number,
  ): FormulaValue => (a == null || b == null ? null : fn(a, b));

  function expression(): FormulaValue {
    let value = term();
    while (isOp('+') || isOp('-')) {
      const op = (tokens[pos++] as { op: string }).op;
      const rhs = term();
      value = combine(value, rhs, op === '+' ? (x, y) => x + y : (x, y) => x - y);
    }
    return value;
  }
  function term(): FormulaValue {
    let value = power();
    while (isOp('*') || isOp('/')) {
      const op = (tokens[pos++] as { op: string }).op;
      const rhs = power();
      value = combine(
        value,
        rhs,
        op === '*' ? (x, y) => x * y : (x, y) => (y === 0 ? Number.NaN : x / y),
      );
    }
    return value;
  }
  function power(): FormulaValue {
    const base = unary();
    if (isOp('^')) {
      pos++;
      return combine(base, power(), Math.pow);
    }
    return base;
  }
  function unary(): FormulaValue {
    if (isOp('-')) {
      pos++;
      const v = unary();
      return v == null ? null : -v;
    }
    if (isOp('+')) {
      pos++;
      return unary();
    }
    return primary();
  }
  function primary(): FormulaValue {
    const token = tokens[pos++];
    if (!token) throw new Error('Unexpected end of formula');
    if (token.type === 'number') return token.value;
    if (token.type === 'ref') return values.get(token.name.toUpperCase()) ?? null;
    if (token.type === 'op' && token.op === '(') {
      const v = expression();
      expect(')');
      return v;
    }
    if (token.type === 'name') {
      const name = token.name.toLowerCase();
      if (isOp('(')) {
        pos++;
        const args: FormulaValue[] = [];
        if (!isOp(')')) {
          args.push(expression());
          while (isOp(',')) {
            pos++;
            args.push(expression());
          }
        }
        expect(')');
        const fn = FORMULA_FUNCTIONS[name];
        if (!fn) throw new Error(`Unknown function "${token.name}"`);
        if (args.some((a) => a == null)) return null;
        return fn(args as number[], ctx);
      }
      if (name === 'age') return ctx.ageYears;
      if (name === 'female') return ctx.gender === 'female' ? 1 : 0;
      if (name === 'male') return ctx.gender === 'male' ? 1 : 0;
      throw new Error(`Unknown name "${token.name}"`);
    }
    throw new Error('Unexpected token in formula');
  }

  const result = expression();
  if (pos !== tokens.length) throw new Error('Unexpected trailing input in formula');
  return result != null && Number.isFinite(result) ? result : null;
}

function shortFormulaKey(code: string): string | null {
  const cut = Math.max(code.lastIndexOf('.'), code.lastIndexOf(':'));
  if (cut < 0) return null;
  let local = code.slice(cut + 1);
  try {
    local = decodeURIComponent(local);
  } catch {
    // keep raw suffix
  }
  const upper = local.toUpperCase();
  return upper.length > 0 ? upper : null;
}

export function computeFormulaResults(
  parameters: readonly FormulaParameter[],
  values: ReadonlyMap<string, string>,
  ctx: FormulaContext,
): Map<string, string | null> {
  const computed = new Map<string, string | null>();
  const formulaParams = parameters.filter((p) => p.formula);
  if (formulaParams.length === 0) return computed;

  const shortCounts = new Map<string, number>();
  for (const p of parameters) {
    const shortKey = shortFormulaKey(p.code);
    if (shortKey) shortCounts.set(shortKey, (shortCounts.get(shortKey) ?? 0) + 1);
  }

  const current = new Map(values);
  for (let pass = 0; pass <= formulaParams.length; pass++) {
    const numbers = new Map<string, number>();
    for (const p of parameters) {
      const text = current.get(p.id);
      if (text == null) continue;
      const parsed = parseResultValue(text);
      if (parsed.kind !== 'number') continue;
      const shortKey = shortFormulaKey(p.code);
      if (shortKey && shortCounts.get(shortKey) === 1) {
        numbers.set(shortKey, parsed.value);
      }
      numbers.set(p.code.toUpperCase(), parsed.value);
    }
    let changed = false;
    for (const p of formulaParams) {
      let value: number | null = null;
      try {
        value = evaluateFormula(p.formula!, numbers, ctx);
      } catch {
        value = null;
      }
      const text = value == null ? null : String(Number(value.toFixed(6)));
      if (!computed.has(p.id) || computed.get(p.id) !== text) {
        changed = true;
        computed.set(p.id, text);
        if (text != null) current.set(p.id, text);
      }
    }
    if (!changed) break;
  }
  return computed;
}
