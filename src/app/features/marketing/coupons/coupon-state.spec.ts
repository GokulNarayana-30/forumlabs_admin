import { couponCovers, couponDates, couponState, coversNothing } from './coupon-state';

const now = Date.parse('2026-12-27T09:00:00+05:30');
const coupon = {
  active: true,
  valid_from: null as string | null,
  valid_until: null as string | null,
  total_redemption_limit: null as number | null,
  redemption_count: 0,
};

describe('couponState', () => {
  it.each([
    ['active', {}],
    ['active', { valid_until: '2027-12-31T18:29:59.000Z' }],
    ['active', { total_redemption_limit: 5, redemption_count: 4 }],
    ['later', { valid_from: '2026-12-28T10:00:00+05:30' }],
    ['paused', { active: false }],
    ['paused', { active: false, valid_from: '2026-12-28T10:00:00+05:30' }],
    ['used_up', { total_redemption_limit: 5, redemption_count: 5 }],
    ['ended', { valid_until: '2026-06-30T18:29:59.000Z' }],
    ['ended', { valid_until: '2026-12-27T09:00:00+05:30' }],
  ])('is %s for %j', (state, patch) => {
    expect(couponState({ ...coupon, ...patch }, now)).toBe(state);
  });

  it('a coupon that staff ended is ended, not paused: Resume cannot work for it', () => {
    expect(
      couponState({ ...coupon, active: false, valid_until: '2026-12-27T08:59:59+05:30' }, now),
    ).toBe('ended');
  });
});

describe('couponDates', () => {
  it('shows whole days as days, and any other time with the time, in IST', () => {
    expect(couponDates(null, null)).toBe('Always valid');
    expect(couponDates(null, '2027-12-31T18:29:59.000Z')).toBe('Until 31 Dec 2027');
    expect(couponDates('2026-12-27T18:30:00.000Z', null)).toBe('From 28 Dec 2026');
    expect(couponDates('2026-12-28T04:30:00.000Z', '2026-12-30T04:30:00.000Z')).toBe(
      '28 Dec 2026, 10:00 am to 30 Dec 2026, 10:00 am',
    );
  });
});

describe('what a coupon covers', () => {
  const catalog = {
    categories: [
      { id: 'cat-heart', name: 'Heart' },
      { id: 'cat-empty', name: 'Allergy' },
    ],
    items: [
      { id: 't-1', name: 'HbA1c', kind: 'test', category_ids: [] },
      { id: 't-2', name: 'Lipid profile', kind: 'test', category_ids: ['cat-heart'] },
      { id: 't-3', name: 'Vitamin D', kind: 'test', category_ids: [] },
      { id: 'p-1', name: 'Heart package', kind: 'package', category_ids: ['cat-heart'] },
    ],
  };
  const scope = (items: string[], categories: string[] = []) => ({
    applies_all: false,
    applies_item_ids: items,
    applies_category_ids: categories,
  });

  it('names categories and tests, shortens a long list and counts what is gone', () => {
    expect(couponCovers({ ...scope([]), applies_all: true }, catalog)).toBe(
      'All tests and packages',
    );
    expect(couponCovers(scope(['t-1']), null)).toBe('Some tests only');
    expect(couponCovers(scope(['t-1']), catalog)).toBe('HbA1c');
    expect(couponCovers(scope(['t-1'], ['cat-heart']), catalog)).toBe('Heart and HbA1c');
    expect(couponCovers(scope(['t-1', 't-2', 't-3', 'p-1'], ['cat-heart']), catalog)).toBe(
      'Heart, HbA1c, Lipid profile and 2 more',
    );
    expect(couponCovers(scope(['pkg-old', 't-1']), catalog)).toBe('HbA1c and 1 no longer sold');
    expect(couponCovers(scope(['pkg-old', 'pkg-older']), catalog)).toBe('2 no longer sold');
  });

  it('says when nobody can use it, and not before the tests are loaded', () => {
    expect(coversNothing(scope(['pkg-old']), catalog)).toBe(true);
    expect(coversNothing(scope([], ['cat-empty']), catalog)).toBe(true);
    expect(coversNothing(scope(['pkg-old', 't-1']), catalog)).toBe(false);
    expect(coversNothing(scope([], ['cat-heart']), catalog)).toBe(false);
    expect(coversNothing({ ...scope([]), applies_all: true }, catalog)).toBe(false);
    expect(coversNothing(scope(['pkg-old']), null)).toBe(false);
  });
});
