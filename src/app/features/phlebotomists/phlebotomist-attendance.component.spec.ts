import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClient, ApiClientError } from '../../core/api/api-client.service';
import { StaffStateService } from '../../core/state/staff-state.service';
import { todayIstDayKey } from '../../shared/utils/ist-date';
import { monthLabel, shiftMonth } from './pay-text';
import { PhlebotomistAttendanceComponent } from './phlebotomist-attendance.component';
import {
  AttendanceDay,
  PhlebotomistAttendance,
  PhlebotomistAttendanceResult,
} from './phlebotomists.service';

const THIS_MONTH = todayIstDayKey().slice(0, 7);
const PATH = '/staff/phlebotomists/attendance';
const RAVI = {
  member_id: 'm-1',
  display_name: 'Ravi Kumar',
  status: 'active' as const,
  phone: '+919876543210',
};

/** September 2026 begins on a Tuesday. It is the 24th; Ravi began on the 7th. */
const TODAY = '2026-09-24';
const SPECIAL: Record<string, Partial<AttendanceDay>> = {
  '18': {
    status: 'worked',
    minutes: 490,
    visits: 4,
    shifts: [{ started_at: '2026-09-18T00:40:00.000Z', ended_at: '2026-09-18T08:50:00.000Z' }],
  },
  '19': {
    status: 'worked',
    hours_open: 'no_end',
    shifts: [{ started_at: '2026-09-19T00:35:00.000Z', ended_at: null }],
  },
  '20': { status: 'weekly_off' },
  '21': { status: 'leave' },
  '22': {
    status: 'worked',
    minutes: 420,
    shifts: [{ started_at: '2026-09-22T01:30:00.000Z', ended_at: '2026-09-22T08:30:00.000Z' }],
    entered: { note: 'Phone was broken', by: 'Meena', at: '2026-09-23T04:30:00.000Z' },
  },
  '23': { status: 'no_start', visits: 2 },
  '24': { status: 'not_started' },
};
const days = Array.from({ length: 30 }, (_, i): AttendanceDay => {
  const number = String(i + 1).padStart(2, '0');
  return {
    date: `2026-09-${number}`,
    status: i < 6 ? 'not_counted' : i < 23 ? 'absent' : 'upcoming',
    minutes: 0,
    visits: 0,
    hours_open: null,
    shifts: [],
    entered: null,
    ...SPECIAL[number],
  };
});
const person = (change: Partial<PhlebotomistAttendance> = {}): PhlebotomistAttendance => ({
  member: RAVI,
  counted_from: '2026-09-07',
  days_worked: 3,
  minutes_worked: 910,
  days_weekly_off: 1,
  days_leave: 1,
  days_absent: 11,
  days_waiting: 0,
  days_without_start: 1,
  days_without_end: 1,
  weekly_off: [
    { starts_on: '2026-09-01', weekdays: [7], set_by: 'Meena', set_at: '2026-09-02T05:00:00.000Z' },
  ],
  days,
  ...change,
});
const attendance = (
  change: Partial<PhlebotomistAttendanceResult> = {},
): PhlebotomistAttendanceResult => ({
  kind: 'phlebotomist_attendance',
  month: '2026-09',
  today: TODAY,
  people: [person()],
  ...change,
});

describe('PhlebotomistAttendanceComponent', () => {
  let fixture: ComponentFixture<PhlebotomistAttendanceComponent>;
  let api: Record<'get' | 'put' | 'delete', ReturnType<typeof vi.fn>>;
  let roles: string[];

  beforeEach(() => {
    roles = ['booking_dispatch'];
    api = {
      get: vi.fn(() => of(attendance())),
      put: vi.fn(() => of({ kind: 'leave_saved' })),
      delete: vi.fn(() => of({ kind: 'duty_times_taken_back' })),
    };
  });

  async function open(result?: PhlebotomistAttendanceResult): Promise<HTMLElement> {
    if (result) api.get.mockReturnValue(of(result));
    TestBed.configureTestingModule({
      imports: [PhlebotomistAttendanceComponent],
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        { provide: ApiClient, useValue: api },
        {
          provide: StaffStateService,
          useValue: {
            hasRole: (...wanted: string[]) => wanted.some((role) => roles.includes(role)),
          },
        },
      ],
    });
    await TestBed.inject(Router).navigateByUrl('/phlebotomists/attendance');
    fixture = TestBed.createComponent(PhlebotomistAttendanceComponent);
    await settle();
    return fixture.nativeElement as HTMLElement;
  }
  async function settle(): Promise<void> {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }
  /** The text on the page, with single spaces. */
  const text = (el: Element | null | undefined) =>
    el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const all = (el: Element, selector: string) =>
    Array.from(el.querySelectorAll<HTMLElement>(selector));
  const buttons = (el: Element) => all(el, 'button') as HTMLButtonElement[];
  async function press(el: Element, label: string): Promise<void> {
    const button = buttons(el).find((b) => text(b) === label || b.ariaLabel === label);
    expect(button, `button ${label}`).toBeDefined();
    expect(button!.disabled, `button ${label} can be pressed`).toBe(false);
    button!.click();
    await settle();
  }
  async function type(el: Element, name: string, value: string): Promise<void> {
    const input = el.querySelector<HTMLInputElement>(`input[name="${name}"]`);
    expect(input, `field ${name}`).not.toBeNull();
    await enter(input!, value);
  }
  async function enter(input: HTMLInputElement, value: string): Promise<void> {
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle();
  }
  /** Start, end, start, end … */
  const times = (el: Element) => all(el, 'input[type="time"]') as HTMLInputElement[];
  const row = (el: Element, at = 0) => all(el, '[data-testid="attendance-row"]')[at]!;
  const day = (el: Element, number: number) =>
    all(el, '[data-testid="attendance-day"]')[number - 1]!;
  const panel = (el: Element) => el.querySelector('[data-testid="attendance-panel"]')!;
  const said = (el: Element, role: 'alert' | 'status') =>
    text(el.querySelector(`[role="${role}"]`));
  /** Opens the month of Ravi, and a day of it. */
  async function openDay(
    number: number,
    result?: PhlebotomistAttendanceResult,
  ): Promise<HTMLElement> {
    const el = await open(result);
    await press(el, 'Show');
    day(el, number).click();
    await settle();
    return el;
  }

  it('opens with this month: a row for each person, and what the office has to look at', async () => {
    const sunita = person({
      member: { ...RAVI, member_id: 'm-2', display_name: 'Sunita Rao' },
      counted_from: null,
      days_worked: 0,
      minutes_worked: 0,
      days_weekly_off: 0,
      days_leave: 0,
      days_absent: 0,
      days_without_start: 0,
      days_without_end: 0,
      weekly_off: [],
    });
    const el = await open(attendance({ people: [person(), sunita] }));
    expect(api.get).toHaveBeenCalledExactlyOnceWith(PATH, { params: { month: THIS_MONTH } });
    expect(text(el.querySelector('[data-testid="month"]'))).toBe(monthLabel(THIS_MONTH));
    expect(text(row(el))).toBe(
      'Ravi Kumar1 day with visits, but no start1 day without an end 3 15 h 10 min 1 1 11 Show',
    );
    expect(text(row(el, 1))).toBe('Sunita RaoNo duty started yet 0 0 h 0 0 0 Show');
    // Dispatch sees three of the five tabs.
    expect(all(el, 'nav a').map((tab) => [text(tab), tab.ariaCurrent])).toEqual([
      ['All phlebotomists', null],
      ['Work and duty', null],
      ['Attendance', 'page'],
    ]);
  });

  it('a search leaves whoever is like it, and a name opens the page of that person', async () => {
    const sunita = person({
      member: { ...RAVI, member_id: 'm-2', display_name: 'Sunita Rao', phone: null },
    });
    const el = await open(attendance({ people: [person(), sunita] }));
    const names = () => all(el, '[data-testid="attendance-row"] a').map(text);
    const search = el.querySelector<HTMLInputElement>('input[type="search"]')!;
    await enter(search, 'rao');
    expect(names()).toEqual(['Sunita Rao']);
    await enter(search, '9876543210');
    expect(names()).toEqual(['Ravi Kumar']);
    expect(row(el).querySelector('a')!.getAttribute('href')).toBe(
      '/phlebotomists/m-1?month=2026-09',
    );
    await enter(search, 'asha');
    expect(names()).toEqual([]);
    expect(text(el)).toContain('Nobody here matches “asha”.');
  });

  it('goes back as far as wanted, and a year ahead to plan leave', async () => {
    const el = await open();
    await press(el, 'Month before');
    expect(api.get).toHaveBeenLastCalledWith(PATH, {
      params: { month: shiftMonth(THIS_MONTH, -1) },
    });
    for (let i = 0; i < 13; i++) await press(el, 'Month after');
    expect(api.get).toHaveBeenLastCalledWith(PATH, {
      params: { month: shiftMonth(THIS_MONTH, 12) },
    });
    expect(buttons(el).find((b) => b.ariaLabel === 'Month after')!.disabled).toBe(true);
  });

  it('shows every day of a person under its weekday', async () => {
    const el = await open();
    await press(el, 'Show');
    expect(text(el.querySelector('[data-testid="attendance-days"]'))).toContain(
      'Counts from 7 Sep 2026, the first day on duty.',
    );
    expect([1, 7, 18, 19, 20, 21, 23, 24, 25].map((number) => text(day(el, number)))).toEqual([
      '1 Tue',
      '7 Mon Absent',
      '18 Fri Worked 8 h 10 min',
      '19 Sat Worked end missing',
      '20 Sun Weekly day off',
      '21 Mon Leave',
      '23 Wed Visits, but no start',
      '24 Thu Not started yet',
      '25 Fri',
    ]);
    // Seven weekdays and one empty place come before the first of September, a Tuesday.
    const cells = Array.from(day(el, 1).parentElement!.children);
    expect(cells.indexOf(day(el, 1))).toBe(8);
    await press(el, 'Hide');
    expect(el.querySelector('[data-testid="attendance-days"]')).toBeNull();
  });

  it('a day says its times, its visits and who entered them', async () => {
    const el = await openDay(18);
    expect(text(panel(el))).toContain(
      'Friday 18 September: Worked 6:10 AM to 2:20 PM (8 h 10 min) 4 visits',
    );
    day(el, 22).click();
    await settle();
    expect(text(panel(el))).toContain('Entered by Meena, 23 Sep, 10:00 AM: Phone was broken');
    // It is open below its own week: before the Monday after it.
    const inOrder = Node.DOCUMENT_POSITION_FOLLOWING;
    expect(day(el, 27).compareDocumentPosition(panel(el)) & inOrder).toBeTruthy();
    expect(panel(el).compareDocumentPosition(day(el, 28)) & inOrder).toBeTruthy();
    day(el, 22).click();
    await settle();
    expect(panel(el)).toBeNull();
  });

  it('finance sees everything and changes nothing', async () => {
    roles = ['finance'];
    const el = await openDay(19);
    expect(text(panel(el))).toContain('6:05 AM to … (end missing)');
    expect(buttons(panel(el))).toEqual([]);
    expect(buttons(el.querySelector('[data-testid="weekly-off"]')!)).toEqual([]);
    expect(all(el, 'nav a')).toHaveLength(5);
  });

  describe('the times of a day', () => {
    it('a missing end is entered with a reason, and the page shows the new state', async () => {
      const el = await openDay(19);
      api.put.mockReturnValue(of({ kind: 'duty_times_entered' }));
      await press(panel(el), 'Enter the end');
      expect(times(el).map((input) => input.value)).toEqual(['06:05', '']);
      await press(panel(el), 'Save the times');
      expect(said(panel(el), 'alert')).toBe('Enter a start and an end.');
      await enter(times(el)[1]!, '14:30');
      await press(panel(el), 'Save the times');
      expect(said(panel(el), 'alert')).toContain('Write why');
      expect(api.put).not.toHaveBeenCalled();

      await type(el, 'note', ' Forgot to press End ');
      await press(panel(el), 'Save the times');
      expect(api.put).toHaveBeenCalledExactlyOnceWith(
        `${PATH}/m-1/2026-09-19/times`,
        { shifts: [{ start: '06:05', end: '14:30' }], note: 'Forgot to press End' },
        { idempotent: true },
      );
      expect(api.get).toHaveBeenCalledTimes(2);
      expect(said(el, 'status')).toBe('Saved: the times of Ravi Kumar on Sat 19 Sep.');
      // The day stays open, and the form is gone.
      expect(panel(el).querySelector('form')).toBeNull();
    });

    it('a day can have more than one time, and one can be removed', async () => {
      const el = await openDay(23);
      await press(panel(el), 'Enter the times');
      await enter(times(el)[0]!, '06:00');
      await enter(times(el)[1]!, '10:00');
      await press(panel(el), 'Add another time of this day');
      await enter(times(el)[2]!, '16:00');
      await enter(times(el)[3]!, '19:00');
      await type(el, 'note', 'Phone was at home');
      await press(panel(el), 'Save the times');
      expect(api.put.mock.lastCall![1].shifts).toEqual([
        { start: '06:00', end: '10:00' },
        { start: '16:00', end: '19:00' },
      ]);
      await press(panel(el), 'Enter the times');
      for (let i = 0; i < 4; i++) await press(panel(el), 'Add another time of this day');
      expect(buttons(panel(el)).map(text)).not.toContain('Add another time of this day');
      await press(panel(el), 'Remove');
      expect(times(el)).toHaveLength(8);
    });

    it('those of the app count again when the office takes its own back', async () => {
      const el = await openDay(22);
      await press(panel(el), 'Use the times of the app again');
      expect(api.delete).toHaveBeenCalledExactlyOnceWith(`${PATH}/m-1/2026-09-22/times`, {
        headers: { 'Idempotency-Key': expect.stringMatching(/^[0-9a-f-]{36}$/) },
      });
      expect(said(el, 'status')).toContain(
        'on Tue 22 Sep the times of the app count for Ravi Kumar',
      );
    });

    it('stay on the screen when nothing was saved', async () => {
      const el = await openDay(18);
      await press(panel(el), 'Correct the times');
      await type(el, 'note', 'Ended later');
      api.put.mockReturnValue(of({ kind: 'own_attendance' }));
      await press(panel(el), 'Save the times');
      expect(said(el, 'alert')).toBe('Somebody else has to change your own times.');
      api.put.mockReturnValue(throwError(() => new ApiClientError(0, 'offline', 'No internet')));
      await press(panel(el), 'Save the times');
      expect(said(el, 'alert')).toBe('No internet');
      expect(panel(el).querySelector<HTMLInputElement>('input[name="note"]')!.value).toBe(
        'Ended later',
      );
      expect(api.get).toHaveBeenCalledTimes(1);
    });

    it('are not for today or a day ahead', async () => {
      const el = await openDay(24);
      expect(buttons(panel(el)).map(text)).toEqual(['Mark leave']);
      day(el, 25).click();
      await settle();
      expect(text(panel(el))).toContain('Friday 25 September: still to come');
      expect(buttons(panel(el)).map(text)).toEqual(['Mark leave']);
    });
  });

  describe('leave', () => {
    it('is marked for one day or more', async () => {
      const el = await openDay(25);
      await press(panel(el), 'Mark leave');
      await type(el, 'until', '2026-09-24');
      await press(panel(el), 'Mark leave');
      expect(said(panel(el), 'alert')).toBe('The last day cannot be before the first one.');
      await type(el, 'until', '2026-09-27');
      await press(panel(el), 'Mark leave');
      expect(api.put).toHaveBeenCalledExactlyOnceWith(
        `${PATH}/m-1/leave`,
        { from: '2026-09-25', to: '2026-09-27', on_leave: true },
        { idempotent: true },
      );
      expect(said(el, 'status')).toContain('Ravi Kumar is on leave from Fri 25 Sep to Sun 27 Sep.');
    });

    it('says to look in Dispatch when it lies ahead, and is taken back for the days chosen', async () => {
      const ahead = `${shiftMonth(THIS_MONTH, 1)}-01`;
      const el = await openDay(
        1,
        attendance({
          people: [person({ days: [{ ...days[24]!, date: ahead, status: 'upcoming' }] })],
        }),
      );
      await press(panel(el), 'Mark leave');
      await press(panel(el), 'Mark leave');
      expect(said(el, 'status')).toContain('Dispatch shows them as not available.');

      api.get.mockReturnValue(of(attendance()));
      await press(el, 'Refresh');
      day(el, 21).click();
      await settle();
      await press(panel(el), 'Take the leave back');
      await press(panel(el), 'Take the leave back');
      expect(api.put.mock.lastCall![1]).toEqual({
        from: '2026-09-21',
        to: '2026-09-21',
        on_leave: false,
      });
      expect(said(el, 'status')).toBe('Taken back: the leave of Ravi Kumar on Mon 21 Sep.');
    });

    it('is not for a day with work, or one that does not count', async () => {
      const el = await openDay(18);
      expect(buttons(panel(el)).map(text)).toEqual(['Correct the times']);
      day(el, 3).click();
      await settle();
      expect(text(panel(el))).toContain(
        'Before the first day on duty, so this day does not count.',
      );
      expect(buttons(panel(el)).map(text)).toEqual(['Enter the times']);
    });
  });

  describe('the weekly day off', () => {
    const off = (el: Element) => el.querySelector('[data-testid="weekly-off"]')!;
    const chosen = (el: Element) =>
      buttons(off(el))
        .filter((b) => b.ariaPressed === 'true')
        .map(text);

    it('is changed from today on, and starts with what counts now', async () => {
      const el = await open();
      await press(el, 'Show');
      expect(text(off(el))).toContain('From 1 Sep 2026: Sunday (set by Meena, 2 Sep 2026)');
      await press(off(el), 'Change');
      expect(chosen(el)).toEqual(['Sunday']);
      expect(off(el).querySelector<HTMLInputElement>('input[name="startsOn"]')!.value).toBe(TODAY);
      await press(off(el), 'Wednesday');
      await press(off(el), 'Sunday');
      await press(off(el), 'Monday');
      expect(chosen(el)).toEqual(['Monday', 'Wednesday']);
      await press(off(el), 'Save the day off');
      expect(api.put).toHaveBeenCalledExactlyOnceWith(
        `${PATH}/m-1/weekly-off`,
        { starts_on: TODAY, weekdays: [1, 3] },
        { idempotent: true },
      );
      expect(said(el, 'status')).toBe(
        'Saved for Ravi Kumar: Monday and Wednesday from Thu 24 Sep on.',
      );
    });

    it('the first one counts for the whole month on the screen, and cannot be all seven', async () => {
      const el = await open(attendance({ people: [person({ weekly_off: [] })] }));
      await press(el, 'Show');
      expect(text(off(el))).toContain('Not set, so a day without a start counts as absent.');
      await press(off(el), 'Set the weekly day off');
      expect(off(el).querySelector<HTMLInputElement>('input[name="startsOn"]')!.value).toBe(
        '2026-09-01',
      );
      for (const name of [
        'Monday',
        'Tuesday',
        'Wednesday',
        'Thursday',
        'Friday',
        'Saturday',
        'Sunday',
      ])
        await press(off(el), name);
      await press(off(el), 'Save the day off');
      expect(said(off(el), 'alert')).toBe('Leave at least one day to work.');
      await press(off(el), 'Cancel');
      expect(off(el).querySelector('form')).toBeNull();
      expect(api.put).not.toHaveBeenCalled();
    });
  });
});
