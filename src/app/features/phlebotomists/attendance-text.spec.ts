import { describe, expect, it } from 'vitest';
import {
  clockInIndia,
  dayHoursText,
  dayLook,
  dayText,
  hoursText,
  timesProblem,
  weekdaysText,
} from './attendance-text';
import type { AttendanceDay } from './phlebotomists.service';

const day = (change: Partial<AttendanceDay> = {}): AttendanceDay => ({
  date: '2026-12-18',
  status: 'worked',
  minutes: 500,
  visits: 4,
  hours_open: null,
  shifts: [],
  entered: null,
  ...change,
});

describe('the words about attendance', () => {
  it('hours', () => {
    expect([0, 5, 60, 485, 11_520].map(hoursText)).toEqual([
      '0 h',
      '5 min',
      '1 h',
      '8 h 5 min',
      '192 h',
    ]);
  });

  it('weekdays, 1 is Monday', () => {
    expect(weekdaysText([7])).toBe('Sunday');
    expect(weekdaysText([2, 7])).toBe('Tuesday and Sunday');
    expect(weekdaysText([])).toBe('no fixed day off');
  });

  it('a day: what it was, its hours, and amber for what the office has to look at', () => {
    const said = (change: Partial<AttendanceDay>) => [
      dayText(day(change)),
      dayHoursText(day(change)),
    ];
    const amber = (change: Partial<AttendanceDay>) => dayLook(day(change)).includes('amber');
    expect(said({})).toEqual(['Worked', '8 h 20 min']);
    expect(said({ minutes: 0 })).toEqual(['Worked', '0 h']);
    expect(said({ minutes: 240, hours_open: 'on_duty' })).toEqual(['Worked', '4 h, on duty now']);
    expect(said({ minutes: 0, hours_open: 'no_end' })).toEqual(['Worked', 'end missing']);
    expect(said({ minutes: 0, hours_open: 'waiting' })).toEqual(['Worked', 'waits for the office']);
    expect(said({ status: 'waiting', minutes: 0, hours_open: 'waiting' })).toEqual([
      'Waits for the office',
      '',
    ]);
    expect(said({ status: 'absent', minutes: 0 })).toEqual(['Absent', '']);
    expect(said({ status: 'upcoming', minutes: 0 })).toEqual(['', '']);
    expect(amber({})).toBe(false);
    expect(amber({ hours_open: 'on_duty' })).toBe(false);
    for (const open of ['no_end', 'waiting'] as const)
      expect(amber({ hours_open: open })).toBe(true);
    expect(amber({ status: 'no_start' })).toBe(true);
  });

  it('the time in India, whatever the time zone of the computer', () => {
    expect(clockInIndia('2026-12-18T00:40:10.000Z')).toBe('06:10');
    expect(clockInIndia('2026-12-18T18:29:00.000Z')).toBe('23:59');
  });

  it('what is wrong with typed times', () => {
    const problem = (times: string, note = 'Forgot End') =>
      timesProblem(
        times.split(' ').map((time) => ({ start: time.split('-')[0]!, end: time.split('-')[1]! })),
        note,
      );
    expect(problem('06:00-14:00')).toBeNull();
    expect(problem('06:00-10:00 10:00-14:00')).toBeNull();
    expect(problem('06:00-')).toContain('a start and an end');
    expect(problem('14:00-06:00')).toContain('later than the start');
    expect(problem('06:00-06:00')).toContain('later than the start');
    expect(problem('06:00-10:00 09:00-14:00')).toContain('one after the other');
    expect(problem('06:00-14:00', '  ')).toContain('Write why');
  });
});
