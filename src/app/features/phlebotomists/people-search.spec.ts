import { describe, expect, it } from 'vitest';
import { isPersonLike } from './people-search';

const ravi = {
  member_id: 'm-1',
  display_name: 'Ravi Kumar',
  status: 'active' as const,
  phone: '+919876543210',
};

describe('isPersonLike', () => {
  it.each([
    ['', true],
    ['   ', true],
    ['ravi', true],
    [' KUM  avi ', true],
    ['ravi rao', false],
    ['98765', true],
    ['43210', true],
    ['98765 43210', true],
    ['+91 98765-43210', true],
    ['098765', true],
    ['12345', false],
    ['ravi 98765', false],
    // The first key of a phone number does not empty the list.
    ['0', true],
    ['+', true],
  ])('%j: %s', (typed, found) => {
    expect(isPersonLike(ravi, typed)).toBe(found);
  });

  it('somebody without a phone number is found by the name only', () => {
    const asha = { ...ravi, display_name: 'Asha', phone: null };
    expect(isPersonLike(asha, 'asha')).toBe(true);
    expect(isPersonLike(asha, '9')).toBe(false);
  });
});
