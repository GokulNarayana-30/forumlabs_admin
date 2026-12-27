import { describe, expect, it } from 'vitest';
import {
  attendanceNotes,
  attendanceSavedText,
  clockInIndia,
  dayHoursText,
  dayLook,
  dayText,
  hoursText,
  lateText,
  timesProblem,
} from './attendance-text';
import type { AttendanceDay, PhlebotomistAttendance } from './phlebotomists.service';

const day = (change: Partial<AttendanceDay> = {}): AttendanceDay => ({
  date: '2026-12-18',
  status: 'worked',
  minutes: 500,
  visits: 4,
  hours_open: null,
  shifts: [],
  entered: null,
  planned: null,
  late_minutes: null,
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

  it('how late', () => {
    expect([25, 65].map(lateText)).toEqual(['25 min late', '1 h 5 min late']);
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
    const planned = { shift: 'second', start: '13:00', end: '20:00' } as const;
    expect(said({ status: 'upcoming', minutes: 0, planned })).toEqual(['Second', '']);
    expect(said({ status: 'absent', minutes: 0, planned })).toEqual(['Absent', '']);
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

  it('what the office has to look at in a month', () => {
    const notes = (days_waiting: number, days_without_start: number, days_without_end: number) =>
      attendanceNotes({
        days_waiting,
        days_without_start,
        days_without_end,
      } as PhlebotomistAttendance);
    expect(notes(0, 0, 0)).toEqual([]);
    expect(notes(1, 0, 2)).toEqual(['1 day to accept or refuse', '2 days without an end']);
    expect(notes(0, 3, 0)).toEqual(['3 days with visits, but no start']);
  });

  it('what was saved', () => {
    const saved = (change: Parameters<typeof attendanceSavedText>[1]) =>
      attendanceSavedText('Ravi Kumar', change, '2026-12-26');
    expect(
      saved({
        what: 'times',
        date: '2026-12-18',
        shifts: [{ start: '06:00', end: '14:00' }],
        note: 'Forgot End',
      }),
    ).toBe('Saved: the times of Ravi Kumar on Fri 18 Dec.');
    expect(saved({ what: 'take_times_back', date: '2026-12-18' })).toBe(
      'Taken back: on Fri 18 Dec the times of the app count for Ravi Kumar.',
    );
    const leave = (from: string, to: string, on_leave = true) =>
      saved({ what: 'leave', from, to, on_leave });
    expect(leave('2026-12-25', '2026-12-25')).toBe('Saved: Ravi Kumar is on leave on Fri 25 Dec.');
    // Today and later also matter to Dispatch.
    expect(leave('2026-12-25', '2026-12-26')).toContain(
      'on leave from Fri 25 Dec to Sat 26 Dec. Dispatch shows them as not available.',
    );
    expect(leave('2026-12-28', '2026-12-29', false)).toBe(
      'Taken back: the leave of Ravi Kumar from Mon 28 Dec to Tue 29 Dec.',
    );
  });
});
