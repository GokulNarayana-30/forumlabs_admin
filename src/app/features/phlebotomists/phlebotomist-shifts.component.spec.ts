import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClient, ApiClientError } from '../../core/api/api-client.service';
import { StaffStateService } from '../../core/state/staff-state.service';
import { PhlebotomistShiftsComponent } from './phlebotomist-shifts.component';
import type { PersonWeek, PhlebotomistShiftsResult, PlannedDay } from './phlebotomists.service';

const PATH = '/staff/phlebotomists/shifts';
const KEY = { idempotent: true };
const week = (
  member_id: string,
  display_name: string,
  days: PlannedDay[],
  plan: PersonWeek['plan'] = [],
): PersonWeek => ({
  member: { member_id, display_name, status: 'active', phone: null },
  plan,
  days,
});
const nothing: PlannedDay[] = Array.from({ length: 7 }, () => null);
const ASHA = week('m-1', 'Asha Nair', nothing);
const RAVI = week(
  'm-2',
  'Ravi Kumar',
  ['morning', 'morning', 'weekly_off', 'leave', 'morning', 'morning', 'morning'],
  [
    { starts_on: '2027-01-11', shift: 'morning', weekdays: [2], set_by: 'M', set_at: '' },
    { starts_on: '2027-01-04', shift: 'second', weekdays: [3], set_by: 'M', set_at: '' },
    { starts_on: '2026-12-28', shift: 'morning', weekdays: [3], set_by: 'M', set_at: '' },
  ],
);

describe('PhlebotomistShiftsComponent', () => {
  let fixture: ComponentFixture<PhlebotomistShiftsComponent>;
  let api: Record<'get' | 'put', ReturnType<typeof vi.fn>>;

  const answer = (change: Partial<PhlebotomistShiftsResult> = {}) =>
    of<PhlebotomistShiftsResult>({
      kind: 'phlebotomist_shifts',
      from: '2026-12-28',
      to: '2027-01-03',
      today: '2026-12-30',
      shifts: [
        { shift: 'morning', start: '06:00', end: '14:00', later: [] },
        {
          shift: 'second',
          start: '13:00',
          end: '20:00',
          later: [{ starts_on: '2027-01-04', start: '12:30', end: '20:30' }],
        },
      ],
      people: [ASHA, RAVI],
      ...change,
    });

  beforeEach(() => {
    // Wednesday 30 December, 9 AM in India.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-30T03:30:00.000Z') });
    api = { get: vi.fn(() => answer()), put: vi.fn(() => of({ kind: 'shift_plan_saved' })) };
  });
  afterEach(() => vi.useRealTimers());

  async function open(): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      imports: [PhlebotomistShiftsComponent],
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        { provide: ApiClient, useValue: api },
        {
          provide: StaffStateService,
          useValue: { hasRole: (...wanted: string[]) => wanted.includes('booking_dispatch') },
        },
      ],
    });
    await TestBed.inject(Router).navigateByUrl('/phlebotomists/shifts');
    fixture = TestBed.createComponent(PhlebotomistShiftsComponent);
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
  const button = (el: Element, label: string) =>
    (all(el, 'button') as HTMLButtonElement[]).find(
      (b) => text(b) === label || b.ariaLabel === label,
    );
  async function press(el: Element, label: string): Promise<void> {
    expect(button(el, label), `button ${label}`).toBeDefined();
    expect(button(el, label)!.disabled, `button ${label} can be pressed`).toBe(false);
    button(el, label)!.click();
    await settle();
  }
  async function enter(el: Element, selector: string, value: string): Promise<void> {
    const field = el.querySelector<HTMLInputElement | HTMLSelectElement>(selector)!;
    field.value = value;
    field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? 'change' : 'input'));
    await settle();
  }
  async function tick(el: Element, name: string): Promise<void> {
    el.querySelector<HTMLInputElement>(`[aria-label="Tick ${name}"]`)!.click();
    await settle();
  }
  const rows = (el: Element) => all(el, '[data-testid="shift-row"]').map(text);
  const form = (el: Element) => el.querySelector('[data-testid="plan-form"]')!;
  const field = (el: Element, name: string) =>
    el.querySelector<HTMLInputElement>(`[name="${name}"]`)!.value;
  const said = (el: Element, role: 'alert' | 'status') =>
    text(el.querySelector(`[role="${role}"]`));

  it('opens with this week: both shifts, and what everybody has on each day', async () => {
    const el = await open();
    expect(api.get).toHaveBeenCalledExactlyOnceWith(PATH, { params: { from: '2026-12-28' } });
    expect(text(el.querySelector('[data-testid="week"]'))).toBe('28 Dec to 3 Jan 2027');
    expect(all(el, '[data-testid="shift-hours"]').map(text)).toEqual([
      'Morning: 6:00 AM to 2:00 PM Change times',
      'Second: 1:00 PM to 8:00 PM From Mon 4 Jan: 12:30 PM to 8:30 PM Change times',
    ]);
    expect(rows(el)).toEqual([
      'Asha Nair–––––––',
      'Ravi KumarMorningMorningWeek offLeaveMorningMorningMorning',
    ]);
    expect(text(el.querySelector('[aria-current="date"]'))).toBe('Wed 30 Dec');
    expect(form(el)).toBeNull();
    expect(text(el.querySelector('nav [aria-current="page"]'))).toBe('Shifts');
  });

  it('gives one person a shift and a week off, from today on', async () => {
    const el = await open();
    await tick(el, 'Asha Nair');
    expect(text(form(el).querySelector('h2'))).toBe('Asha Nair');
    expect(field(form(el), 'startsOn')).toBe('2026-12-30');
    expect(all(form(el), 'select[name="weekOff"] option').map(text)).toEqual([
      'Stays as it is',
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'No week off',
    ]);
    await press(form(el), 'Save');
    expect(said(form(el), 'alert')).toBe('Choose a shift, a week off, or both.');
    expect(api.put).not.toHaveBeenCalled();

    await enter(form(el), 'select[name="shift"]', 'morning');
    await enter(form(el), 'select[name="weekOff"]', '3');
    await press(form(el), 'Save');
    expect(api.put).toHaveBeenCalledExactlyOnceWith(
      `${PATH}/plan`,
      { member_ids: ['m-1'], starts_on: '2026-12-30', shift: 'morning', weekdays: [3] },
      KEY,
    );
    expect(said(el, 'status')).toBe(
      'Saved for Asha Nair: Morning shift, week off Wednesday, from Wed 30 Dec on.',
    );
    // The page shows the new week, and nobody is chosen any more.
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(form(el)).toBeNull();
  });

  it('changes only what is chosen for several people, and can take a shift or a week off away', async () => {
    const el = await open();
    await press(el, 'Tick all 2');
    expect(text(form(el).querySelector('h2'))).toBe('Asha Nair and Ravi Kumar');
    await enter(form(el), 'select[name="shift"]', 'second');
    await press(form(el), 'Save');
    expect(api.put).toHaveBeenLastCalledWith(
      `${PATH}/plan`,
      { member_ids: ['m-1', 'm-2'], starts_on: '2026-12-30', shift: 'second' },
      KEY,
    );
    await tick(el, 'Ravi Kumar');
    await enter(form(el), 'select[name="shift"]', 'none');
    await enter(form(el), 'select[name="weekOff"]', 'none');
    await press(form(el), 'Save');
    expect(api.put).toHaveBeenLastCalledWith(
      `${PATH}/plan`,
      { member_ids: ['m-2'], starts_on: '2026-12-30', shift: null, weekdays: [] },
      KEY,
    );
    expect(said(el, 'status')).toContain('no fixed shift, no week off');
  });

  it('starts a later week on its Monday, and keeps who is ticked', async () => {
    const el = await open();
    await tick(el, 'Asha Nair');
    await press(el, 'Week after');
    expect(api.get).toHaveBeenLastCalledWith(PATH, { params: { from: '2027-01-04' } });
    expect(field(form(el), 'startsOn')).toBe('2027-01-04');
    await press(el, 'This week');
    expect(field(form(el), 'startsOn')).toBe('2026-12-30');
    expect(button(el, 'This week')).toBeUndefined();
    await press(form(el), 'Cancel');
    expect(form(el)).toBeNull();
  });

  it('goes a year ahead and not further', async () => {
    const el = await open();
    for (let i = 0; i < 52; i++) await press(el, 'Week after');
    expect(button(el, 'Week after')!.disabled).toBe(true);
    expect(api.get).toHaveBeenLastCalledWith(PATH, { params: { from: '2027-12-27' } });
  });

  it('says that another plan comes later, and that days that are over change too', async () => {
    const el = await open();
    await tick(el, 'Asha Nair');
    expect(text(form(el))).not.toContain('Another plan');
    await tick(el, 'Ravi Kumar');
    expect(text(form(el))).toContain(
      'Another plan comes later and stays: Ravi Kumar from Mon 4 Jan.',
    );
    await enter(form(el), 'input[name="startsOn"]', '2027-01-04');
    expect(text(form(el))).toContain('Ravi Kumar from Mon 11 Jan.');
    expect(text(form(el))).not.toContain('Days that are over');
    await enter(form(el), 'input[name="startsOn"]', '2026-12-21');
    expect(text(form(el))).toContain('Days that are over change too, also under Attendance.');
  });

  it('a search leaves whoever is like it, and those who are ticked stay ticked', async () => {
    const el = await open();
    await tick(el, 'Asha Nair');
    await enter(el, 'input[type="search"]', 'ravi');
    expect(rows(el)).toHaveLength(1);
    await press(el, 'Tick all 1');
    expect(text(form(el).querySelector('h2'))).toBe('Asha Nair and Ravi Kumar');
    await enter(el, 'input[type="search"]', 'zoya');
    expect(text(el)).toContain('Nobody here matches “zoya”.');
  });

  it('changes the times of a shift from today or a later day', async () => {
    const el = await open();
    const shift = () => all(el, '[data-testid="shift-hours"]')[0]!;
    await press(shift(), 'Change the times of the shift Morning');
    expect(['start', 'end', 'hoursFrom'].map((name) => field(shift(), name))).toEqual([
      '06:00',
      '14:00',
      '2026-12-30',
    ]);
    await enter(shift(), 'input[name="end"]', '05:00');
    await press(shift(), 'Save the times');
    expect(said(shift(), 'alert')).toBe('The end has to be later than the start.');
    await enter(shift(), 'input[name="end"]', '15:00');
    await enter(shift(), 'input[name="hoursFrom"]', '2026-12-29');
    await press(shift(), 'Save the times');
    expect(said(shift(), 'alert')).toBe('Choose today or a later day.');
    expect(api.put).not.toHaveBeenCalled();

    await enter(shift(), 'input[name="hoursFrom"]', '2027-01-04');
    await press(shift(), 'Save the times');
    expect(api.put).toHaveBeenCalledExactlyOnceWith(
      `${PATH}/hours`,
      { shift: 'morning', start: '06:00', end: '15:00', starts_on: '2027-01-04' },
      KEY,
    );
    expect(said(el, 'status')).toBe(
      'Saved: the morning shift is 6:00 AM to 3:00 PM from Mon 4 Jan on.',
    );
    expect(shift().querySelector('form')).toBeNull();
  });

  it('keeps the form when nothing was saved, and says why', async () => {
    const el = await open();
    await tick(el, 'Asha Nair');
    await enter(form(el), 'select[name="shift"]', 'morning');
    api.put.mockReturnValue(throwError(() => new ApiClientError(503, 'down', 'Try later')));
    await press(form(el), 'Save');
    expect(said(el, 'alert')).toBe('Try later');
    expect(field(form(el), 'shift')).toBe('morning');
    expect(api.get).toHaveBeenCalledTimes(1);
  });

  it('says so when there are no phlebotomists', async () => {
    api.get.mockReturnValue(answer({ people: [] }));
    expect(text(await open())).toContain('There are no phlebotomists yet.');
  });
});
