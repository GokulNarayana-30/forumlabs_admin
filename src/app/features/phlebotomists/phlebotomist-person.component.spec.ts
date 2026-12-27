import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Subject, isObservable, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClient, ApiClientError } from '../../core/api/api-client.service';
import { StaffStateService } from '../../core/state/staff-state.service';
import { todayIstDayKey } from '../../shared/utils/ist-date';
import type { StaffMember } from '../members/members.service';
import { monthLabel, shiftMonth } from './pay-text';
import { PhlebotomistPersonComponent } from './phlebotomist-person.component';
import type {
  AttendanceDay,
  DoorVisit,
  PaySheet,
  PhlebotomistAttendance,
  PhlebotomistPersonResult,
  PhlebotomistSettlement,
  VisitBooking,
} from './phlebotomists.service';

const TODAY = todayIstDayKey();
const THIS_MONTH = TODAY.slice(0, 7);
const LAST_MONTH = shiftMonth(THIS_MONTH, -1);
const NEXT_MONTH = shiftMonth(THIS_MONTH, 1);

const PERSON = '/staff/phlebotomists/people/m-1';
const ATTENDANCE = '/staff/phlebotomists/attendance';
const SETTLEMENT = '/staff/phlebotomists/settlement';
const PAY = '/staff/phlebotomists/pay';
const MEMBER = '/staff/members/m-1';

const RAVI = {
  member_id: 'm-1',
  display_name: 'Ravi Kumar',
  status: 'active' as const,
  phone: '+919876543210',
};
/** Booked for 6:30 AM on 18 December in India, when it is still the 17th in London. */
const booking = (booking_ref: string, change: Partial<VisitBooking> = {}): VisitBooking => ({
  booking_ref,
  slot_starts_at: '2026-12-18T01:00:00.000Z',
  slot_ends_at: '2026-12-18T02:00:00.000Z',
  area: 'Jayanagar',
  pincode: '560041',
  people: 1,
  ...change,
});
const collected: DoorVisit = {
  recorded_at: '2026-12-18T01:20:00.000Z',
  collected: true,
  bookings: [{ ...booking('FL-1', { people: 2 }), collected: true, reason: null }],
};
const nobodyHome: DoorVisit = {
  recorded_at: '2026-12-17T03:05:00.000Z',
  collected: false,
  bookings: [{ ...booking('FL-2'), collected: false, reason: 'customer_unavailable' }],
};
const person = (change: Partial<PhlebotomistPersonResult> = {}): PhlebotomistPersonResult => ({
  kind: 'phlebotomist_person',
  member: RAVI,
  is_phlebotomist: true,
  duty: { since: '2026-12-26T01:10:00.000Z', waiting: false },
  presence: { state: 'on_duty', planned: null, late_minutes: null, ended_at: null },
  today: TODAY,
  visits_today: [
    {
      ...booking('FL-3', {
        slot_starts_at: `${TODAY}T01:00:00.000Z`,
        slot_ends_at: `${TODAY}T02:00:00.000Z`,
      }),
      status: 'phlebotomist_assigned',
    },
  ],
  month: THIS_MONTH,
  visits_completed: 26,
  visits_failed: 1,
  visits: [collected, nobodyHome],
  ...change,
});

const day = (date: string, change: Partial<AttendanceDay> = {}): AttendanceDay => ({
  date,
  status: 'absent',
  minutes: 0,
  visits: 0,
  hours_open: null,
  shifts: [],
  entered: null,
  planned: null,
  late_minutes: null,
  ...change,
});
const attendance = (month: string): PhlebotomistAttendance => ({
  member: RAVI,
  counted_from: '2026-09-07',
  days_worked: 20,
  minutes_worked: 9610,
  days_weekly_off: 3,
  days_leave: 1,
  days_absent: 2,
  days_late: 3,
  days_waiting: 0,
  days_without_start: 0,
  days_without_end: 1,
  weekly_off: [],
  days: [day(`${month}-01`), day(`${month}-02`)],
});

/** Took 1,950.50 on the 23rd and handed in 50 less, and has 800 of the 24th. */
const settlement: PhlebotomistSettlement = {
  member: RAVI,
  cash_collected_paise: 230_000,
  own_upi_collected_paise: 45_050,
  cash_handed_in_paise: 145_000,
  own_upi_handed_in_paise: 45_050,
  short_paise: 5_000,
  extra_paise: 0,
  left_paise: 80_000,
  to_hand_in: { cash_paise: 110_000, own_upi_paise: 0, since: '2026-11-28', over_limit: true },
  days: [
    {
      date: '2026-12-24',
      state: 'open',
      cash_collected_paise: 80_000,
      own_upi_collected_paise: 0,
      cash_handed_in_paise: 0,
      own_upi_handed_in_paise: 0,
      short_paise: 0,
      extra_paise: 0,
      left_paise: 80_000,
      note: null,
      recorded_by: null,
      recorded_at: null,
    },
  ],
};
const sheet = (change: Partial<PaySheet> = {}): PaySheet => ({
  member: RAVI,
  state: 'open',
  approved_by: null,
  approved_at: null,
  paid_visits: 2,
  paid_nobody_home: 1,
  waiting_for_lab: 0,
  taken_again: 0,
  total_paise: 12_000,
  total_now_paise: null,
  days: [
    {
      date: '2026-12-18',
      samples_at_lab: 8,
      nobody_home: 1,
      waiting_for_lab: 0,
      taken_again: 0,
      paid_visits: 2,
      paid_nobody_home: 1,
      per_visit_paise: 5000,
      nobody_home_paise: 2000,
      amount_paise: 12_000,
    },
  ],
  ...change,
});
const account = (change: Partial<StaffMember> = {}): StaffMember => ({
  member_id: 'm-1',
  user_id: 'u-1',
  email: 'ravi@example.test',
  display_name: 'Ravi Kumar',
  signature_title: null,
  registration_no: null,
  phone: RAVI.phone,
  status: 'active',
  roles: ['phlebotomist', 'finance'],
  created_at: '2026-09-01T05:00:00.000Z',
  is_self: false,
  ...change,
});

describe('PhlebotomistPersonComponent', () => {
  let harness: RouterTestingHarness;
  let api: Record<'get' | 'put' | 'post' | 'patch', ReturnType<typeof vi.fn>>;
  let roles: string[];
  /** What the server answers, by path: a value or an observable. */
  let server: Record<string, (params: Record<string, string>) => unknown>;

  beforeEach(() => {
    roles = ['super_admin'];
    server = {
      [PERSON]: ({ month }) => person({ month }),
      [ATTENDANCE]: ({ month }) => ({
        kind: 'phlebotomist_attendance',
        month,
        today: TODAY,
        people: [attendance(month!)],
      }),
      [SETTLEMENT]: ({ from, to }) => ({
        kind: 'phlebotomist_settlement',
        from,
        to,
        total: settlement,
        people: [settlement],
      }),
      [PAY]: ({ month }) => ({
        kind: 'phlebotomist_pay',
        month,
        month_over: month! < THIS_MONTH,
        rates: [],
        sheets: [sheet()],
      }),
      [MEMBER]: () => ({ kind: 'staff_member', member: account() }),
    };
    api = {
      get: vi.fn((path: string, options?: { params: Record<string, string> }) => {
        const answer = server[path]!(options?.params ?? {});
        return isObservable(answer) ? answer : of(answer);
      }),
      put: vi.fn(() => of({ kind: 'leave_saved' })),
      post: vi.fn(),
      patch: vi.fn(),
    };
  });

  async function open(address = ''): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'phlebotomists/:memberId', component: PhlebotomistPersonComponent },
          { path: '**', children: [] },
        ]),
        { provide: ApiClient, useValue: api },
        {
          provide: StaffStateService,
          useValue: {
            hasRole: (...wanted: string[]) =>
              roles.includes('super_admin') || wanted.some((role) => roles.includes(role)),
          },
        },
      ],
    });
    harness = await RouterTestingHarness.create(`/phlebotomists/m-1${address}`);
    await settle();
    return harness.routeNativeElement!;
  }
  async function settle(): Promise<void> {
    harness.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    harness.detectChanges();
  }
  /** The text on the page, with single spaces. */
  const text = (el: Element | null | undefined) =>
    el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const all = (el: Element, selector: string) =>
    Array.from(el.querySelectorAll<HTMLElement>(selector));
  const part = (el: Element, testId: string) => el.querySelector(`[data-testid="${testId}"]`);
  const buttons = (el: Element) => all(el, 'button') as HTMLButtonElement[];
  const button = (el: Element, label: string) =>
    buttons(el).find((b) => text(b) === label || b.ariaLabel === label);
  async function press(el: Element, label: string): Promise<void> {
    expect(button(el, label), `button ${label}`).toBeDefined();
    expect(button(el, label)!.disabled, `button ${label} can be pressed`).toBe(false);
    button(el, label)!.click();
    await settle();
  }
  const tiles = (el: Element) => all(el, '[data-testid="person-summary"] ui-stat-card').map(text);
  const said = (el: Element, role: 'alert' | 'status') =>
    text(el.querySelector(`[role="${role}"]`));
  /** What the page asked for since the last time, in the order of the page. */
  function asked(): [string, Record<string, string> | undefined][] {
    const calls = api.get.mock.calls.map(
      ([path, options]) => [path, options?.params] as [string, Record<string, string> | undefined],
    );
    api.get.mockClear();
    return calls;
  }

  it('opens with this month: today, the numbers of the month, and every part of it', async () => {
    const el = await open();
    expect(asked()).toEqual([
      [PERSON, { month: THIS_MONTH }],
      [ATTENDANCE, { month: THIS_MONTH, member_id: 'm-1' }],
      [SETTLEMENT, { from: `${THIS_MONTH}-01`, to: TODAY, member_id: 'm-1' }],
      [PAY, { month: THIS_MONTH, member_id: 'm-1' }],
      [MEMBER, undefined],
    ]);
    expect(text(part(el, 'person-head'))).toBe(
      'Ravi KumarOn duty since 6:40 AM+919876543210ravi@example.testAlso: Finance Staff',
    );
    expect(text(part(el, 'visits-today'))).toBe(
      'Visits today 6:30 AM to 7:30 AM Jayanagar 560041, 1 person, FL-3Assigned',
    );
    expect(tiles(el)).toEqual([
      'Days worked 20 160 h 10 min, late on 3',
      'Absent 2 Leave 1, week offs 3',
      'Visits done 26',
      'Not collected 1',
      'Money taken ₹2,750.50 ₹450.50 of it on their own UPI',
      'Handed in ₹1,900.50 ₹50 short',
      'Still to hand in ₹800 From this month',
      'Extra pay ₹120 Up to now',
    ]);
    expect(text(el)).toContain('1 day without an end');
    expect(all(el, '[data-testid="attendance-day"]')).toHaveLength(2);
    const money = part(el, 'person-money')!;
    for (const words of ['₹300 more to hand in from other days', 'Over the limit', 'Thu 24 Dec'])
      expect(text(money)).toContain(words);
    expect(text(part(el, 'person-pay'))).toContain('Fri 18 Dec: ₹120 (2 × ₹50 and 1 × ₹20)');
    // The month still runs, so nothing can be approved yet.
    expect(part(el, 'person-pay')!.querySelector('a')).toBeNull();
  });

  it('dispatch sees visits and attendance, no money, and cannot change the account', async () => {
    roles = ['booking_dispatch'];
    const el = await open();
    expect(asked().map(([path]) => path)).toEqual([PERSON, ATTENDANCE]);
    expect(text(part(el, 'person-head'))).toBe('Ravi KumarOn duty since 6:40 AM+919876543210');
    expect(tiles(el)).toHaveLength(4);
    expect(part(el, 'person-money')).toBeNull();
    expect(part(el, 'person-pay')).toBeNull();
    expect(text(el)).not.toContain('₹');
    expect(button(el, 'Change phone number')).toBeUndefined();
    expect(button(el, 'Change password')).toBeUndefined();
    expect(button(el, 'Deactivate')).toBeUndefined();
    // A press on the number of a booking finds it in Bookings, on its day in India.
    expect(part(el, 'person-visits')!.querySelector('a')!.getAttribute('href')).toBe(
      '/bookings?date=2026-12-18&search=FL-1',
    );
  });

  it('finance sees everything of the month and changes nothing', async () => {
    roles = ['finance'];
    const el = await open();
    expect(asked().map(([path]) => path)).toEqual([PERSON, ATTENDANCE, SETTLEMENT, PAY]);
    expect(tiles(el)).toHaveLength(8);
    // Bookings is not for finance, so the number is no link.
    const visits = part(el, 'person-visits')!;
    expect(text(visits)).toContain('FL-1');
    expect(visits.querySelector('a')).toBeNull();
    expect(button(el, 'Change password')).toBeUndefined();
    all(el, '[data-testid="attendance-day"]')[0]!.click();
    await settle();
    expect(buttons(part(el, 'attendance-panel')!)).toEqual([]);
  });

  it('names the day of the visits that were booked for an earlier one', async () => {
    server[PERSON] = () =>
      person({
        visits_today: [
          { ...booking('FL-4'), status: 'phlebotomist_assigned' },
          { ...booking('FL-5'), status: 'collected' },
        ],
      });
    const rows = all(part(await open(), 'visits-today')!, 'li').map(text);
    expect(rows).toEqual([
      'Late, booked for Fri, 18 Dec6:30 AM to 7:30 AM Jayanagar 560041, 1 person, FL-4Assigned',
      'Booked for Fri, 18 Dec6:30 AM to 7:30 AM Jayanagar 560041, 1 person, FL-5Collected',
    ]);
  });

  it('says when a start waits for the office, and dispatch gets there with one press', async () => {
    server[PERSON] = () =>
      person({ duty: { since: '2026-12-26T01:10:00.000Z', waiting: true }, visits_today: [] });
    const el = await open();
    const head = part(el, 'person-head')!;
    expect(text(head)).toContain('Start at 6:40 AM waits for the officeAccept or refuse');
    expect(
      all(head, 'a')
        .find((a) => text(a) === 'Accept or refuse')!
        .getAttribute('href'),
    ).toBe('/phlebotomists/work');
    expect(text(part(el, 'visits-today'))).toBe('Visits today None.');

    TestBed.resetTestingModule();
    roles = ['finance'];
    expect(text(part(await open(), 'person-head'))).not.toContain('Accept or refuse');
  });

  it('says for somebody who is not on duty what is planned today', async () => {
    const planned = { shift: 'morning', start: '06:00', end: '14:00' } as const;
    server[PERSON] = () =>
      person({
        duty: null,
        presence: { state: 'not_here', planned, late_minutes: null, ended_at: null },
      });
    expect(text(part(await open(), 'person-head'))).toContain('Not here: shift 6:00 AM to 2:00 PM');
  });

  it.each<[Partial<PhlebotomistPersonResult>, string]>([
    [
      { member: { ...RAVI, status: 'disabled', phone: null } },
      'Ravi KumarNot active any moreNo phone number saved',
    ],
    [{}, 'Ravi KumarNot a phlebotomist any more+919876543210'],
  ])('somebody who left keeps the page: %o', async (change, head) => {
    roles = ['finance'];
    server[PERSON] = () =>
      person({ is_phlebotomist: false, duty: null, presence: null, ...change });
    expect(text(part(await open(), 'person-head'))).toBe(head);
  });

  it('is not for whoever is no phlebotomist', async () => {
    server[PERSON] = () => throwError(() => new ApiClientError(404, 'not_found', 'Not found'));
    const el = await open();
    expect(said(el, 'alert')).toBe('This is not a phlebotomist.');
    expect(part(el, 'person-head')).toBeNull();
    expect(button(el, 'Month before')).toBeUndefined();
  });

  describe('the visits of the month', () => {
    it('say when, where, and why nothing was collected', async () => {
      const el = await open();
      expect(text(part(el, 'person-visits')!.querySelector('h2'))).toBe(
        `Visits in ${monthLabel(THIS_MONTH)} (2)`,
      );
      expect(all(el, '[data-testid="person-visits"] li').map(text)).toEqual([
        'Fri 18 Dec, 6:50 AM Jayanagar 560041, 2 people, FL-1Collected',
        'Thu 17 Dec, 8:35 AM Jayanagar 560041, 1 person, FL-2: Customer unavailableNot collected',
      ]);
    });

    it('are twenty at first, and all of them with one press', async () => {
      const visits = Array.from({ length: 25 }, () => collected);
      server[PERSON] = ({ month }) => person({ month, visits });
      const el = await open();
      const listed = () => all(el, '[data-testid="person-visits"] li').length;
      expect(listed()).toBe(20);
      await press(el, 'Show all 25');
      expect(listed()).toBe(25);
      expect(button(el, 'Show all 25')).toBeUndefined();
      await press(el, 'Month before');
      expect(listed()).toBe(20);
    });
  });

  describe('the month', () => {
    it('is in the address, and an amount that is not approved leads to Extra pay', async () => {
      const el = await open();
      asked();
      await press(el, 'Month before');
      expect(TestBed.inject(Router).url).toBe(`/phlebotomists/m-1?month=${LAST_MONTH}`);
      expect(text(part(el, 'month'))).toBe(monthLabel(LAST_MONTH));
      const [, , [, period]] = asked() as [unknown, unknown, [string, Record<string, string>]];
      expect(period).toEqual({
        from: `${LAST_MONTH}-01`,
        to: expect.stringMatching(`^${LAST_MONTH}-(28|29|30|31)$`),
        member_id: 'm-1',
      });
      expect(tiles(el).at(-1)).toBe('Extra pay ₹120 Not approved yet');
      expect(part(el, 'person-pay')!.querySelector('a')!.getAttribute('href')).toBe(
        '/phlebotomists/pay',
      );
    });

    it('of the address is opened, but only a real one', async () => {
      await open(`?month=${LAST_MONTH}`);
      expect(asked()[0]).toEqual([PERSON, { month: LAST_MONTH }]);
      for (const wrong of ['2026-13', 'soon', shiftMonth(THIS_MONTH, 13)]) {
        TestBed.resetTestingModule();
        await open(`?month=${wrong}`);
        expect(asked()[0], wrong).toEqual([PERSON, { month: THIS_MONTH }]);
      }
    });

    it('that is still to come has only the calendar, to plan leave', async () => {
      const el = await open();
      asked();
      await press(el, 'Month after');
      expect(asked().map(([path]) => path)).toEqual([PERSON, ATTENDANCE, MEMBER]);
      expect(all(el, '[data-testid="attendance-day"]')).toHaveLength(2);
      for (const gone of ['person-summary', 'person-money', 'person-pay', 'person-visits'])
        expect(part(el, gone), gone).toBeNull();
      expect(text(part(el, 'person-head'))).toContain('Ravi Kumar');
    });

    it('shows the one that was chosen last, whatever answer comes last', async () => {
      const el = await open();
      const late = new Subject<unknown>();
      const answer = server[PERSON]!;
      server[PERSON] = (params) => (params['month'] === NEXT_MONTH ? late : answer(params));
      await press(el, 'Month after');
      // The head stays while the month is loaded.
      expect(text(part(el, 'person-head'))).toContain('Ravi Kumar');
      expect(tiles(el)).toEqual([]);
      await press(el, 'Month before');
      late.next(person({ month: NEXT_MONTH, member: { ...RAVI, display_name: 'Too late' } }));
      late.complete();
      await settle();
      expect(text(part(el, 'month'))).toBe(monthLabel(THIS_MONTH));
      expect(text(part(el, 'person-head'))).toContain('Ravi Kumar');
      expect(tiles(el)).toHaveLength(8);
    });

    it('an approved amount says who approved it, and when it would be another one now', async () => {
      server[PAY] = ({ month }) => ({
        kind: 'phlebotomist_pay',
        month,
        month_over: true,
        rates: [],
        sheets: [
          sheet({ state: 'approved', approved_by: 'Meena Finance', total_now_paise: 17_000 }),
        ],
      });
      const el = await open(`?month=${LAST_MONTH}`);
      expect(tiles(el).at(-1)).toBe('Extra pay ₹120 Approved by Meena Finance');
      expect(text(part(el, 'person-pay'))).toContain('₹170 by now: something changed');
      expect(part(el, 'person-pay')!.querySelector('a')).toBeNull();
    });
  });

  describe('changing something', () => {
    it('leave is marked here as under Attendance, and the numbers are loaded again', async () => {
      roles = ['booking_dispatch'];
      const el = await open(`?month=${LAST_MONTH}`);
      asked();
      all(el, '[data-testid="attendance-day"]')[1]!.click();
      await settle();
      const panel = part(el, 'attendance-panel')!;
      await press(panel, 'Mark leave');
      await press(panel, 'Mark leave');
      const from = `${LAST_MONTH}-02`;
      expect(api.put).toHaveBeenCalledExactlyOnceWith(
        `${ATTENDANCE}/m-1/leave`,
        { from, to: from, on_leave: true },
        { idempotent: true },
      );
      expect(asked()).toHaveLength(2);
      expect(said(el, 'status')).toMatch(/^Saved: Ravi Kumar is on leave on \w{3} 2 \w{3}\.$/);
    });

    it('nobody changes the own times', async () => {
      api.put.mockReturnValue(of({ kind: 'own_attendance' }));
      const el = await open();
      asked();
      all(el, '[data-testid="attendance-day"]')[1]!.click();
      await settle();
      await press(part(el, 'attendance-panel')!, 'Mark leave');
      await press(part(el, 'attendance-panel')!, 'Mark leave');
      expect(said(el, 'alert')).toBe('Somebody else has to change your own times.');
      expect(asked()).toEqual([]);
    });

    it('a super admin adds the number that customers call, and changes it', async () => {
      server[MEMBER] = () => ({ kind: 'staff_member', member: account({ phone: null }) });
      server[PERSON] = () => person({ member: { ...RAVI, phone: null } });
      const el = await open();
      expect(text(part(el, 'person-head'))).toContain('No phone number saved');
      const dialog = () => el.querySelector('app-change-phone-modal [role="dialog"]')!;
      async function type(value: string): Promise<void> {
        const box = dialog().querySelector<HTMLInputElement>('#changedPhone')!;
        box.value = value;
        box.dispatchEvent(new Event('input'));
        await settle();
      }
      await press(el, 'Add phone number');
      expect(text(dialog())).toContain('Customers see this number in the app and call it');
      for (const wrong of ['', '98765', '1876543210']) {
        await type(wrong);
        expect(button(dialog(), 'Save')!.disabled, wrong).toBe(true);
      }
      await type('98765 43210');
      api.patch.mockReturnValue(throwError(() => new Error('offline')));
      await press(dialog(), 'Save');
      expect(said(dialog(), 'alert')).not.toBe('');

      server[MEMBER] = () => ({ kind: 'staff_member', member: account() });
      server[PERSON] = () => person();
      api.patch.mockReturnValue(of({ kind: 'staff_member_updated', member: account() }));
      await press(dialog(), 'Save');
      expect(api.patch).toHaveBeenLastCalledWith(
        `${MEMBER}/phone`,
        { phone: '+919876543210' },
        expect.anything(),
      );
      expect(dialog()).toBeNull();
      expect(said(el, 'status')).toBe(
        'The phone number of Ravi Kumar is saved. Customers call it while a visit is open.',
      );
      expect(text(part(el, 'person-head'))).toContain('+919876543210');

      // The saved number is in the box, and saving the same one is no change.
      await press(el, 'Change phone number');
      expect(dialog().querySelector<HTMLInputElement>('#changedPhone')!.value).toBe('9876543210');
      expect(button(dialog(), 'Save')!.disabled).toBe(true);
      await press(dialog(), 'Cancel');
      expect(dialog()).toBeNull();
    });

    it('a super admin sets a new password', async () => {
      const el = await open();
      await press(el, 'Change password');
      const dialog = el.querySelector('app-reset-password-modal [role="dialog"]')!;
      expect(text(dialog)).toContain('Member: Ravi Kumar');
      for (const input of all(dialog, 'input[type="password"]') as HTMLInputElement[]) {
        input.value = 'LongEnough123';
        input.dispatchEvent(new Event('input'));
      }
      await settle();
      api.post.mockReturnValue(of({ kind: 'staff_password_reset', member_id: 'm-1' }));
      await press(dialog, 'Set New Password');
      expect(api.post).toHaveBeenCalledExactlyOnceWith(`${MEMBER}/password`, {
        operation_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        password: 'LongEnough123',
      });
      expect(said(el, 'status')).toBe(
        'The password of Ravi Kumar is changed. Tell them the new one: they need it in the app.',
      );
      expect(el.querySelector('[role="dialog"]')).toBeNull();
    });

    it('a super admin deactivates somebody, and makes them active again', async () => {
      const el = await open();
      await press(el, 'Deactivate');
      const left = account({ status: 'disabled' });
      server[MEMBER] = () => ({ kind: 'staff_member', member: left });
      server[PERSON] = () =>
        person({
          member: { ...RAVI, status: 'disabled' },
          is_phlebotomist: false,
          duty: null,
          presence: null,
        });
      api.post.mockReturnValue(of({ kind: 'staff_member_updated', member: left }));
      await press(el, 'Confirm Deactivation');
      expect(api.post).toHaveBeenLastCalledWith(`${MEMBER}/deactivate`, {}, expect.anything());
      expect(said(el, 'status')).toBe(
        'Ravi Kumar is not active any more and cannot sign in. Unfinished visits went back to Dispatch.',
      );
      expect(text(part(el, 'person-head'))).toContain('Not active any more');
      expect(button(el, 'Deactivate')).toBeUndefined();

      api.post.mockReturnValue(of({ kind: 'staff_change_not_allowed', reason: 'email_in_use' }));
      await press(el, 'Make active again');
      expect(said(el, 'alert')).toBe('Ravi Kumar could not be made active again: email in use.');

      server[MEMBER] = () => ({ kind: 'staff_member', member: account() });
      server[PERSON] = () => person();
      api.post.mockReturnValue(of({ kind: 'staff_member_updated', member: account() }));
      await press(el, 'Make active again');
      expect(api.post).toHaveBeenLastCalledWith(`${MEMBER}/reactivate`, {}, expect.anything());
      expect(said(el, 'status')).toBe('Ravi Kumar is active again and can sign in.');
      expect(button(el, 'Deactivate')).toBeDefined();
    });

    it('nobody deactivates the own account', async () => {
      server[MEMBER] = () => ({ kind: 'staff_member', member: account({ is_self: true }) });
      const el = await open();
      expect(button(el, 'Deactivate')!.disabled).toBe(true);
      expect(button(el, 'Change password')!.disabled).toBe(false);
    });
  });
});
