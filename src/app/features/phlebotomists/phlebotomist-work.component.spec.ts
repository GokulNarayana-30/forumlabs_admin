import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClient, ApiClientError } from '../../core/api/api-client.service';
import { StaffStateService } from '../../core/state/staff-state.service';
import { todayIstDayKey } from '../../shared/utils/ist-date';
import { PhlebotomistWorkComponent } from './phlebotomist-work.component';
import { DutyMark, PhlebotomistWorkResult } from './phlebotomists.service';

const RAVI = {
  member_id: 'm-1',
  display_name: 'Ravi Kumar',
  status: 'active' as const,
  phone: '+919876543210',
};

const mark = (change: Partial<DutyMark> = {}): DutyMark => ({
  mark_id: 'mark-1',
  kind: 'start',
  at: '2026-12-25T01:10:00.000Z',
  state: 'at_lab',
  lab_name: 'Forum Labs',
  distance_m: 12,
  pincode: '560062',
  area: 'Narayana Nagara',
  accuracy_m: 15,
  is_mocked: false,
  ask_reason: null,
  decided_by: null,
  decided_at: null,
  ...change,
});
const asked = mark({
  mark_id: 'mark-2',
  state: 'waiting',
  distance_m: 2224,
  pincode: null,
  area: null,
  accuracy_m: 900,
  ask_reason: 'wrong_place',
});

const work = (change: Partial<PhlebotomistWorkResult> = {}): PhlebotomistWorkResult => ({
  kind: 'phlebotomist_work',
  from: '2026-12-25',
  to: '2026-12-25',
  cash_limit_paise: null,
  forum_upi_id: null,
  lab_place_known: true,
  requests: [],
  phlebotomists: [
    {
      member: RAVI,
      duty_days: 1,
      duty_minutes: 0,
      visits_completed: 7,
      visits_failed: 2,
      cash_collected_paise: 12500000,
      upi_collected_paise: 89950,
      to_hand_in: { cash_paise: 0, own_upi_paise: 0, since: null, over_limit: false },
      days: [
        {
          date: '2026-12-25',
          on_duty: true,
          first_visit_at: null,
          shifts: [{ started_at: '2026-12-25T01:10:00.000Z', ended_at: null }],
          marks: [mark()],
          entered: null,
        },
      ],
    },
  ],
  ...change,
});

describe('PhlebotomistWorkComponent', () => {
  let fixture: ComponentFixture<PhlebotomistWorkComponent>;
  let api: {
    get: ReturnType<typeof vi.fn>;
    post: ReturnType<typeof vi.fn>;
    patch: ReturnType<typeof vi.fn>;
  };
  let roles: string[];

  beforeEach(() => {
    roles = ['booking_dispatch'];
    api = { get: vi.fn(() => of(work())), post: vi.fn(), patch: vi.fn() };
  });

  async function open(result?: PhlebotomistWorkResult): Promise<HTMLElement> {
    if (result) api.get.mockReturnValue(of(result));
    TestBed.configureTestingModule({
      imports: [PhlebotomistWorkComponent],
      providers: [
        provideRouter([]),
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
    fixture = TestBed.createComponent(PhlebotomistWorkComponent);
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
  async function press(el: Element, label: string): Promise<void> {
    const button = Array.from(el.querySelectorAll('button')).find((b) => text(b) === label);
    expect(button, `button ${label}`).toBeDefined();
    button!.click();
    await settle();
  }

  it('shows today first, and each person with visits, money and whether they are on duty', async () => {
    const el = await open();
    const today = todayIstDayKey();
    expect(api.get).toHaveBeenCalledWith('/staff/phlebotomists/work', {
      params: { from: today, to: today },
    });
    const row = text(el.querySelector('[data-testid="work-row"]'));
    for (const part of ['Ravi Kumar', 'On duty', '7', '2', '₹1,25,000', '₹899.50']) {
      expect(row).toContain(part);
    }
    expect(el.querySelector('[data-testid="duty-requests"]')).toBeNull();
    expect(el.querySelector('[data-testid="lab-place-missing"]')).toBeNull();
  });

  it('a search leaves whoever is like it, but never hides who waits for an answer', async () => {
    const [ravi] = work().phlebotomists;
    const sunita = {
      ...ravi!,
      member: { ...RAVI, member_id: 'm-2', display_name: 'Sunita Rao', phone: null },
    };
    const el = await open(
      work({
        phlebotomists: [ravi!, sunita],
        requests: [{ ...asked, date: '2026-12-25', member: RAVI }],
      }),
    );
    const search = el.querySelector<HTMLInputElement>('input[type="search"]')!;
    const find = async (value: string) => {
      search.value = value;
      search.dispatchEvent(new Event('input'));
      await settle();
      return Array.from(el.querySelectorAll('[data-testid="work-row"] a')).map((a) =>
        a.getAttribute('href'),
      );
    };
    // The page of a person opens with the month that was on the screen here.
    expect(await find('rao')).toEqual(['/phlebotomists/m-2?month=2026-12']);
    expect(await find('asha')).toEqual([]);
    expect(text(el)).toContain('Nobody here matches “asha”.');
    expect(text(el.querySelector('[data-testid="duty-requests"]'))).toContain('Ravi Kumar');
  });

  it('says how much money somebody has now, since when, and who is over the limit', async () => {
    const [ravi] = work().phlebotomists;
    const sunita = {
      ...ravi!,
      member: { ...RAVI, member_id: 'm-2', display_name: 'Sunita Rao' },
      to_hand_in: { cash_paise: 90000, own_upi_paise: 0, since: '2026-12-25', over_limit: false },
    };
    const el = await open(
      work({
        cash_limit_paise: 500000,
        phlebotomists: [
          {
            ...ravi!,
            to_hand_in: {
              cash_paise: 480000,
              own_upi_paise: 45050,
              since: '2026-12-23',
              over_limit: true,
            },
          },
          sunita,
          { ...ravi!, member: { ...RAVI, member_id: 'm-3' } },
        ],
      }),
    );
    const cells = Array.from(el.querySelectorAll('[data-label="To hand in now"]')).map(text);
    for (const part of ['₹5,250.50', 'Over the limit', 'since 23 Dec', '₹450.50 on their own UPI'])
      expect(cells[0]).toContain(part);
    expect(cells.slice(1)).toEqual(['₹900since 25 Dec', 'Nothing']);
    const marked = Array.from(el.querySelectorAll('[data-testid="work-row"]')).map(
      (row) => row.querySelector('ui-tag[severity="danger"]') !== null,
    );
    expect(marked).toEqual([true, false, false]);
  });

  it('asks the server again for another period', async () => {
    const el = await open();
    await press(el, 'Last month');
    const { from, to } = api.get.mock.lastCall![1].params;
    expect(from.slice(8)).toBe('01');
    expect(from.slice(0, 7)).toBe(to.slice(0, 7));
    expect(to < todayIstDayKey()).toBe(true);
  });

  it('an answer that comes after another period was chosen is not shown', async () => {
    const el = await open();
    const component = fixture.componentInstance;
    let late!: (value: PhlebotomistWorkResult) => void;
    vi.spyOn(component['service'], 'getWork')
      .mockReturnValueOnce(new Promise((resolve) => (late = resolve)))
      .mockResolvedValueOnce(work({ from: '2026-12-21' }));
    component.choose('month');
    component.choose('week');
    await settle();
    late(work({ from: '2026-12-01' }));
    await settle();
    expect(component.work()?.from).toBe('2026-12-21');
    expect(text(el)).toContain('Mon 21 Dec to Fri 25 Dec');
  });

  it('a request says who, when and what the phone said, and is accepted with one press', async () => {
    const el = await open(work({ requests: [{ ...asked, date: '2026-12-25', member: RAVI }] }));
    const requests = el.querySelector('[data-testid="duty-requests"]')!;
    for (const part of [
      'Waiting for the office (1)',
      'Ravi Kumar: start of duty, Fri 25 Dec, 6:40 AM',
      '2.2 km from Forum Labs, but the phone can be off by 900 m',
    ]) {
      expect(text(requests)).toContain(part);
    }

    api.post.mockReturnValue(of({ kind: 'duty_decided', mark_id: 'mark-2', state: 'approved' }));
    api.get.mockReturnValue(of(work()));
    await press(requests, 'Accept');
    expect(api.post).toHaveBeenCalledWith(
      '/staff/phlebotomists/duty/mark-2/decision',
      { accept: true },
      { idempotent: true },
    );
    expect(el.querySelector('[data-testid="duty-requests"]')).toBeNull();
    expect(text(el)).toContain('Accepted: the start of duty of Ravi Kumar.');
  });

  it('nobody decides about their own duty, and the request stays', async () => {
    const el = await open(work({ requests: [{ ...asked, date: '2026-12-25', member: RAVI }] }));
    api.post.mockReturnValue(of({ kind: 'own_request' }));
    await press(el.querySelector('[data-testid="duty-requests"]')!, 'Refuse');
    expect(text(el)).toContain('Somebody else has to decide about your own duty.');
    expect(el.querySelector('[data-testid="duty-requests"]')).not.toBeNull();
  });

  it('dispatch has four of the pages; finance also gets those about money', async () => {
    const el = await open();
    expect(Array.from(el.querySelectorAll('nav a')).map((a) => a.getAttribute('href'))).toEqual([
      '/phlebotomists',
      '/phlebotomists/work',
      '/phlebotomists/attendance',
      '/phlebotomists/shifts',
    ]);
  });

  it('finance reads everything and decides nothing', async () => {
    roles = ['finance'];
    const el = await open(work({ requests: [{ ...asked, date: '2026-12-25', member: RAVI }] }));
    expect(Array.from(el.querySelectorAll('nav a')).map((a) => a.getAttribute('href'))).toEqual([
      '/phlebotomists',
      '/phlebotomists/work',
      '/phlebotomists/attendance',
      '/phlebotomists/settlement',
      '/phlebotomists/pay',
    ]);
    const buttons = Array.from(el.querySelectorAll('button')).map(text);
    expect(buttons).not.toContain('Accept');
    expect(el.querySelector('form')).toBeNull();
  });

  it('the times of a day: where it started, the first visit, a missing end, and a decision that can be changed', async () => {
    const [person] = work().phlebotomists;
    const fromHome = mark({
      state: 'elsewhere',
      pincode: '560041',
      area: 'Jayanagar',
      distance_m: 4612,
    });
    const refused = mark({
      mark_id: 'mark-3',
      kind: 'end',
      state: 'refused',
      distance_m: null,
      pincode: null,
      area: null,
      accuracy_m: null,
      ask_reason: 'no_place',
      decided_by: 'Asha Office',
    });
    const el = await open(
      work({
        phlebotomists: [
          {
            ...person!,
            days: [
              {
                date: '2026-12-24',
                on_duty: false,
                first_visit_at: '2026-12-24T02:15:00.000Z',
                shifts: [{ started_at: '2026-12-24T01:10:00.000Z', ended_at: null }],
                marks: [fromHome, refused],
                entered: null,
              },
              {
                date: '2026-12-23',
                on_duty: false,
                first_visit_at: null,
                shifts: [
                  { started_at: '2026-12-23T00:30:00.000Z', ended_at: '2026-12-23T08:30:00.000Z' },
                ],
                marks: [],
                entered: { note: 'Phone was off', by: 'Meena', at: '2026-12-24T05:00:00.000Z' },
              },
            ],
          },
        ],
      }),
    );
    expect(text(el.querySelector('[data-testid="work-row"]'))).not.toContain('On duty');
    await press(el, 'Show');
    const days = el.querySelector('[data-testid="work-days"]')!;
    for (const part of [
      'Thu 24 Dec: 6:40 AM (end not recorded) First visit 7:45 AM',
      'Start 6:40 AM: 560041 Jayanagar, 4.6 km from Forum Labs',
      'End 6:40 AM: No location from the phone',
      'Refused by Asha Office',
      'Wed 23 Dec: 6:00 AM to 2:00 PM Times entered by Meena: Phone was off',
    ]) {
      expect(text(days)).toContain(part);
    }
    // The start needs no decision, and the refused end can only be accepted.
    expect(Array.from(days.querySelectorAll('button')).map(text)).toEqual(['Accept']);
    await press(el, 'Hide');
    expect(el.querySelector('[data-testid="work-days"]')).toBeNull();
  });

  it('tells a super admin, and nobody else, that the lab has no place on the map', async () => {
    const missing = '[data-testid="lab-place-missing"]';
    expect((await open(work({ lab_place_known: false }))).querySelector(missing)).toBeNull();
    TestBed.resetTestingModule();
    roles = ['super_admin'];
    const link = (await open()).querySelector(`${missing} a`)!;
    expect(link.getAttribute('href')).toBe('/labs');
    // The page of the lab takes a link, not two numbers.
    expect(text(link)).toBe('Add its Google Maps link');
  });

  describe('the settings about money', () => {
    const field = (el: Element, name: string) =>
      el.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
    async function type(el: Element, name: string, value: string): Promise<void> {
      const input = field(el, name);
      input.value = value;
      input.dispatchEvent(new Event('input'));
      await settle();
    }
    beforeEach(() => (roles = ['super_admin']));

    it('send only what is new', async () => {
      const saved = work({ cash_limit_paise: 300000, forum_upi_id: 'forumlabs@okbank' });
      const el = await open(work({ forum_upi_id: 'forumlabs@okbank' }));
      api.patch.mockReturnValue(of(saved));
      api.get.mockReturnValue(of(saved));
      await type(el, 'cashLimit', '3000');
      await press(el, 'Save settings');
      expect(api.patch).toHaveBeenCalledExactlyOnceWith(
        '/staff/phlebotomists/settings',
        { cash_limit_paise: 300000 },
        { idempotent: true },
      );
      expect(text(el)).toContain('The settings are saved.');
      expect(field(el, 'cashLimit').value).toBe('3000');
    });

    it('show what is saved, and take an empty field as none', async () => {
      const saved = work({ cash_limit_paise: 500000, forum_upi_id: 'forumlabs@okbank' });
      const el = await open(saved);
      expect(field(el, 'cashLimit').value).toBe('5000');
      expect(field(el, 'upiId').value).toBe('forumlabs@okbank');

      api.patch.mockReturnValue(of(work()));
      api.get.mockReturnValue(of(work()));
      await type(el, 'cashLimit', '');
      await type(el, 'upiId', ' ');
      await press(el, 'Save settings');
      expect(api.patch).toHaveBeenCalledExactlyOnceWith(
        '/staff/phlebotomists/settings',
        { cash_limit_paise: null, forum_upi_id: null },
        { idempotent: true },
      );
    });

    it('refuse what the server refuses, before anything is sent', async () => {
      const el = await open();
      for (const wrong of ['99', '1000001', 'much', '-5']) {
        await type(el, 'cashLimit', wrong);
        await press(el, 'Save settings');
        expect(text(el.querySelector('[role="alert"]')), wrong).toContain('from 100 to 10,00,000');
      }
      await type(el, 'cashLimit', '5000.50');
      for (const wrong of ['forumlabs', 'forum labs@okbank', '@okbank', 'forumlabs@1bank']) {
        await type(el, 'upiId', wrong);
        await press(el, 'Save settings');
        expect(text(el.querySelector('[role="alert"]')), wrong).toContain("Enter Forum's UPI ID");
      }
      expect(api.patch).not.toHaveBeenCalled();

      api.patch.mockReturnValue(of(work()));
      await type(el, 'upiId', ' forum.labs-1@okbank ');
      await press(el, 'Save settings');
      expect(api.patch).toHaveBeenCalledExactlyOnceWith(
        '/staff/phlebotomists/settings',
        { cash_limit_paise: 500050, forum_upi_id: 'forum.labs-1@okbank' },
        { idempotent: true },
      );
    });

    it('send nothing when nothing has changed', async () => {
      const el = await open(work({ cash_limit_paise: 500000, forum_upi_id: 'forumlabs@okbank' }));
      await press(el, 'Save settings');
      expect(api.patch).not.toHaveBeenCalled();
      expect(text(el)).toContain('The settings are saved.');
    });
  });

  it('shows the message of the server when something goes wrong', async () => {
    api.get.mockReturnValue(throwError(() => new ApiClientError(503, 'unavailable', 'Try later')));
    const el = await open();
    expect(text(el.querySelector('[role="alert"]'))).toBe('Try later');
  });
});
