import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClient, ApiClientError } from '../../core/api/api-client.service';
import { StaffStateService } from '../../core/state/staff-state.service';
import { todayIstDayKey } from '../../shared/utils/ist-date';
import { monthLabel, shiftMonth } from './pay-text';
import { PhlebotomistPayComponent } from './phlebotomist-pay.component';
import { PayRate, PaySheet, PhlebotomistPayResult } from './phlebotomists.service';

const THIS_MONTH = todayIstDayKey().slice(0, 7);
const LAST_MONTH = shiftMonth(THIS_MONTH, -1);

const sheet = (change: Partial<PaySheet> = {}): PaySheet => ({
  member: {
    member_id: 'm-1',
    display_name: 'Ravi Kumar',
    status: 'active',
    phone: '+919876543210',
  },
  state: 'open',
  approved_by: null,
  approved_at: null,
  paid_visits: 17,
  paid_nobody_home: 2,
  waiting_for_lab: 3,
  taken_again: 1,
  total_paise: 89_000,
  total_now_paise: null,
  days: [
    {
      date: `${LAST_MONTH}-14`,
      samples_at_lab: 8,
      nobody_home: 1,
      waiting_for_lab: 0,
      taken_again: 1,
      paid_visits: 2,
      paid_nobody_home: 1,
      per_visit_paise: 5000,
      nobody_home_paise: 2000,
      amount_paise: 12_000,
    },
  ],
  ...change,
});
const approved = (change: Partial<PaySheet> = {}): PaySheet =>
  sheet({
    state: 'approved',
    approved_by: 'Meena Finance',
    approved_at: '2027-01-02T05:00:00.000Z',
    ...change,
  });
const rate = (change: Partial<PayRate> = {}): PayRate => ({
  starts_on: `${LAST_MONTH}-01`,
  per_visit_paise: 5000,
  from_visit: 7,
  nobody_home_paise: 2000,
  set_by: 'Owner',
  set_at: '2026-10-28T05:00:00.000Z',
  ...change,
});
const pay = (change: Partial<PhlebotomistPayResult> = {}): PhlebotomistPayResult => ({
  kind: 'phlebotomist_pay',
  month: LAST_MONTH,
  month_over: true,
  rates: [rate()],
  sheets: [
    sheet(),
    sheet({
      member: { member_id: 'm-2', display_name: 'Sunita Rao', status: 'active', phone: null },
      paid_visits: 0,
      total_paise: 0,
      days: [],
    }),
  ],
  ...change,
});

describe('PhlebotomistPayComponent', () => {
  let fixture: ComponentFixture<PhlebotomistPayComponent>;
  let api: { get: ReturnType<typeof vi.fn>; post: ReturnType<typeof vi.fn> };
  let roles: string[];

  beforeEach(() => {
    roles = ['finance'];
    api = { get: vi.fn(() => of(pay())), post: vi.fn() };
  });

  async function open(result?: PhlebotomistPayResult): Promise<HTMLElement> {
    if (result) api.get.mockReturnValue(of(result));
    TestBed.configureTestingModule({
      imports: [PhlebotomistPayComponent],
      providers: [
        provideRouter([{ path: '**', children: [] }]),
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
    await TestBed.inject(Router).navigateByUrl('/phlebotomists/pay');
    fixture = TestBed.createComponent(PhlebotomistPayComponent);
    await settle();
    return fixture.nativeElement as HTMLElement;
  }
  async function settle(): Promise<void> {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }
  /** The text on the page, with single spaces. */
  const text = (el: Element | null) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const buttons = (el: Element) => Array.from(el.querySelectorAll('button'));
  async function press(el: Element, label: string): Promise<void> {
    const button = buttons(el).find((b) => text(b) === label || b.ariaLabel === label);
    expect(button, `button ${label}`).toBeDefined();
    expect(button!.disabled, `button ${label} can be pressed`).toBe(false);
    button!.click();
    await settle();
  }
  async function type(el: Element, name: string, value: string): Promise<void> {
    const input = el.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle();
  }
  const rows = (el: Element) => Array.from(el.querySelectorAll('[data-testid="pay-row"]'));

  it('opens with last month: what each person gets, and nobody who has nothing', async () => {
    const el = await open();
    expect(api.get).toHaveBeenCalledExactlyOnceWith('/staff/phlebotomists/pay', {
      params: { month: LAST_MONTH },
    });
    expect(text(el.querySelector('[data-testid="month"]'))).toBe(monthLabel(LAST_MONTH));
    expect(rows(el)).toHaveLength(1);
    expect(text(rows(el)[0]!)).toBe('Ravi Kumar 17 2 3 1 ₹890 Show Approve ₹890');
    const tabs = Array.from(el.querySelectorAll('nav a'));
    expect(tabs.map((tab) => [text(tab), tab.ariaCurrent])).toEqual([
      ['All phlebotomists', null],
      ['Work and duty', null],
      ['Attendance', null],
      ['Settlement', null],
      ['Extra pay', 'page'],
    ]);
  });

  it('a search leaves whoever is like it, and a name opens the page of that person', async () => {
    const sunita = sheet({
      member: { ...sheet().member, member_id: 'm-2', display_name: 'Sunita Rao', phone: null },
    });
    const el = await open(pay({ sheets: [sheet(), sunita] }));
    const search = el.querySelector<HTMLInputElement>('input[type="search"]')!;
    const find = async (value: string) => {
      search.value = value;
      search.dispatchEvent(new Event('input'));
      await settle();
      return rows(el).map((row) => row.querySelector('a')!.getAttribute('href'));
    };
    expect(await find('rao')).toEqual([`/phlebotomists/m-2?month=${LAST_MONTH}`]);
    expect(await find('43210')).toEqual([`/phlebotomists/m-1?month=${LAST_MONTH}`]);
    expect(await find('asha')).toEqual([]);
    expect(text(el)).toContain('Nobody here matches “asha”.');
  });

  it('shows the days behind an amount', async () => {
    const el = await open();
    await press(el, 'Show');
    const days = text(el.querySelector('[data-testid="pay-days"]'));
    expect(days).toContain('Days of Ravi Kumar');
    expect(days).toContain(': ₹120 (2 × ₹50 and 1 × ₹20)');
    expect(days).toContain('8 with samples at the lab, 1 with nobody home');
    await press(el, 'Hide');
    expect(el.querySelector('[data-testid="pay-days"]')).toBeNull();
  });

  it('approves the amount that is on the screen, and takes it back', async () => {
    const el = await open();
    api.post.mockReturnValue(of({ kind: 'pay_sheet_approved', sheet: approved() }));
    await press(el, 'Approve ₹890');
    expect(api.post).toHaveBeenLastCalledWith(
      `/staff/phlebotomists/pay/${LAST_MONTH}/m-1/approve`,
      { total_paise: 89_000 },
      { idempotent: true },
    );
    expect(text(el)).toContain(`Approved: ₹890 for Ravi Kumar, ${monthLabel(LAST_MONTH)}.`);
    const [row] = rows(el);
    for (const part of ['Approved by Meena Finance', '2 Jan 2027', 'Take back'])
      expect(text(row!)).toContain(part);
    expect(text(row!)).not.toContain('Approve ₹');

    api.post.mockReturnValue(of({ kind: 'pay_sheet_reopened', sheet: sheet() }));
    await press(el, 'Take back');
    expect(api.post).toHaveBeenLastCalledWith(
      `/staff/phlebotomists/pay/${LAST_MONTH}/m-1/reopen`,
      {},
      { idempotent: true },
    );
    expect(text(rows(el)[0]!)).toContain('Approve ₹890');
  });

  it('says why nothing was approved, and shows the new amount', async () => {
    const el = await open();
    const changed = sheet({ total_paise: 94_000, waiting_for_lab: 2 });
    for (const [answer, words] of [
      [{ kind: 'pay_sheet_changed', sheet: changed }, 'the amount of Ravi Kumar is ₹940 now'],
      [{ kind: 'own_pay_sheet' }, 'Somebody else has to approve your own extra pay.'],
      [{ kind: 'pay_month_not_over' }, 'This month is not over yet.'],
    ] as const) {
      api.post.mockReturnValue(of(answer));
      const [button] = buttons(rows(el)[0]!).slice(-1);
      button!.click();
      await settle();
      expect(text(el.querySelector('[role="alert"]')), answer.kind).toContain(words);
      expect(text(rows(el)[0]!)).toContain('Approve ₹940');
    }
    api.post.mockReturnValue(throwError(() => new ApiClientError(0, 'offline', 'No internet')));
    await press(el, 'Approve ₹940');
    expect(el.querySelector('[role="alert"]')).not.toBeNull();
    expect(buttons(rows(el)[0]!).at(-1)!.disabled).toBe(false);
  });

  it('says when an approved amount would be another one now', async () => {
    const el = await open(pay({ sheets: [approved({ total_now_paise: 94_000 })] }));
    expect(text(rows(el)[0]!)).toContain('₹940 by now: something changed after the approval');
  });

  it('nobody can approve a month that still runs, or look into the next one', async () => {
    const el = await open();
    api.get.mockReturnValue(of(pay({ month: THIS_MONTH, month_over: false })));
    await press(el, 'Month after');
    expect(api.get).toHaveBeenLastCalledWith('/staff/phlebotomists/pay', {
      params: { month: THIS_MONTH },
    });
    expect(text(el.querySelector('section h2'))).toBe(`${monthLabel(THIS_MONTH)} so far`);
    expect(text(rows(el)[0]!)).toContain('When the month is over');
    expect(buttons(el).find((b) => b.ariaLabel === 'Month after')!.disabled).toBe(true);
  });

  it('an answer that comes after another month was chosen changes nothing there', async () => {
    const el = await open();
    const late = new Subject<unknown>();
    api.post.mockReturnValue(late as Observable<unknown>);
    await press(el, 'Approve ₹890');
    const before = shiftMonth(LAST_MONTH, -1);
    api.get.mockReturnValue(of(pay({ month: before })));
    await press(el, 'Month before');
    late.next({ kind: 'pay_sheet_approved', sheet: approved() });
    late.complete();
    await settle();
    expect(fixture.componentInstance.pay()).toEqual(pay({ month: before }));
  });

  describe('the amounts', () => {
    const list = (el: Element) => text(el.querySelector('[data-testid="pay-rates"]'));

    it('are listed for finance, who cannot change them', async () => {
      const next = `${shiftMonth(THIS_MONTH, 1)}-01`;
      const el = await open(
        pay({ rates: [rate({ starts_on: next, per_visit_paise: null, set_by: null }), rate()] }),
      );
      const [stops, now] = Array.from(el.querySelectorAll('[data-testid="pay-rates"] li')).map(
        text,
      );
      expect(stops).toContain('no extra pay');
      expect(stops).toContain('Set by a super admin');
      for (const part of [
        '₹50 for each visit after the first 6 of the day, ₹20 when nobody was home',
        'Now',
        'Set by Owner, 28 Oct 2026',
      ])
        expect(now).toContain(part);
      expect(stops).not.toContain('Now');
      expect(el.querySelector('form')).toBeNull();
    });

    it('say who can set them when there are none', async () => {
      const none = pay({ rates: [], sheets: [] });
      const el = await open(none);
      expect(list(el)).toContain('A super admin can set an amount here.');
      expect(text(el)).toContain('No visits with extra pay in this month.');
    });

    it('are set by the super admin in rupees, within the limits of the server', async () => {
      roles = ['super_admin'];
      const el = await open(pay({ rates: [], sheets: [] }));
      expect(buttons(el).map(text)).not.toContain('Stop the extra pay on this day');
      await press(el, 'Save');
      expect(text(el)).toContain('Enter what a visit pays, from 1 to 5,000 rupees.');
      await type(el, 'perVisit', '50.50');
      await type(el, 'nobodyHome', '60');
      await press(el, 'Save');
      expect(text(el)).toContain('not more than a visit with samples');
      await type(el, 'nobodyHome', '20');
      await type(el, 'fromVisit', '0');
      await press(el, 'Save');
      expect(text(el)).toContain('from 1 to 50');
      expect(api.post).not.toHaveBeenCalled();

      await type(el, 'fromVisit', '7');
      api.post.mockReturnValue(of({ kind: 'pay_rate_saved', rates: [rate()] }));
      api.get.mockReturnValue(of(pay()));
      await press(el, 'Save');
      expect(api.post).toHaveBeenCalledExactlyOnceWith(
        '/staff/phlebotomists/pay/rates',
        {
          starts_on: `${shiftMonth(THIS_MONTH, 1)}-01`,
          per_visit_paise: 5050,
          from_visit: 7,
          nobody_home_paise: 2000,
        },
        { idempotent: true },
      );
      expect(text(el)).toContain('Saved. The phlebotomists see it in their app.');
      expect(list(el)).toContain('₹50 for each visit');
      expect(rows(el)).toHaveLength(1);
    });

    it('stop on a day, but not in a month that is approved', async () => {
      roles = ['super_admin'];
      const el = await open();
      await type(el, 'startsOn', `${LAST_MONTH}-01`);
      api.post.mockReturnValue(of({ kind: 'pay_month_approved', month: LAST_MONTH }));
      await press(el, 'Stop the extra pay on this day');
      expect(api.post).toHaveBeenCalledWith(
        '/staff/phlebotomists/pay/rates',
        { starts_on: `${LAST_MONTH}-01`, per_visit_paise: null },
        { idempotent: true },
      );
      expect(text(el.querySelector('[role="alert"]'))).toContain(
        `Nothing was saved: ${monthLabel(LAST_MONTH)} has an approved amount already.`,
      );
      api.post.mockReturnValue(of({ kind: 'pay_rate_saved', rates: [] }));
      await press(el, 'Stop the extra pay on this day');
      expect(text(el)).toContain('Saved: the extra pay stops on that day.');
    });
  });
});
