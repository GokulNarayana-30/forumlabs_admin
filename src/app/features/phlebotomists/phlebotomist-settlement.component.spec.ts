import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClient, ApiClientError } from '../../core/api/api-client.service';
import { StaffStateService } from '../../core/state/staff-state.service';
import { todayIstDayKey } from '../../shared/utils/ist-date';
import { PhlebotomistSettlementComponent } from './phlebotomist-settlement.component';
import {
  PhlebotomistSettlement,
  PhlebotomistSettlementResult,
  SettledMoney,
} from './phlebotomists.service';

const NOTHING: SettledMoney = {
  cash_collected_paise: 0,
  own_upi_collected_paise: 0,
  cash_handed_in_paise: 0,
  own_upi_handed_in_paise: 0,
  short_paise: 0,
  extra_paise: 0,
  left_paise: 0,
};
const SETTLED = { cash_paise: 0, own_upi_paise: 0, since: null, over_limit: false };

/** Took 1,950.50 on the 23rd and handed in 50 less, and has 800 of the 24th. */
const ravi: PhlebotomistSettlement = {
  member: {
    member_id: 'm-1',
    display_name: 'Ravi Kumar',
    status: 'active',
    phone: '+919876543210',
  },
  cash_collected_paise: 230_000,
  own_upi_collected_paise: 45_050,
  cash_handed_in_paise: 145_000,
  own_upi_handed_in_paise: 45_050,
  short_paise: 5_000,
  extra_paise: 0,
  left_paise: 80_000,
  to_hand_in: { cash_paise: 80_000, own_upi_paise: 0, since: '2026-12-24', over_limit: false },
  days: [
    {
      ...NOTHING,
      date: '2026-12-24',
      state: 'open',
      cash_collected_paise: 80_000,
      left_paise: 80_000,
      note: null,
      recorded_by: null,
      recorded_at: null,
    },
    {
      ...NOTHING,
      date: '2026-12-23',
      state: 'reconciled',
      cash_collected_paise: 150_000,
      own_upi_collected_paise: 45_050,
      cash_handed_in_paise: 145_000,
      own_upi_handed_in_paise: 45_050,
      short_paise: 5_000,
      note: '50 rupees missing',
      recorded_by: 'Meena Finance',
      recorded_at: '2026-12-24T05:00:00.000Z',
    },
  ],
};
const settlement = (
  change: Partial<PhlebotomistSettlementResult> = {},
): PhlebotomistSettlementResult => ({
  kind: 'phlebotomist_settlement',
  from: '2026-12-01',
  to: '2026-12-26',
  total: ravi,
  people: [ravi],
  ...change,
});

describe('PhlebotomistSettlementComponent', () => {
  let fixture: ComponentFixture<PhlebotomistSettlementComponent>;
  let api: { get: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    api = { get: vi.fn(() => of(settlement())) };
  });

  async function open(result?: PhlebotomistSettlementResult): Promise<HTMLElement> {
    if (result) api.get.mockReturnValue(of(result));
    TestBed.configureTestingModule({
      imports: [PhlebotomistSettlementComponent],
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        { provide: ApiClient, useValue: api },
        { provide: StaffStateService, useValue: { hasRole: () => true } },
      ],
    });
    await TestBed.inject(Router).navigateByUrl('/phlebotomists/settlement');
    fixture = TestBed.createComponent(PhlebotomistSettlementComponent);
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
  const all = (el: Element, selector: string) => Array.from(el.querySelectorAll(selector));
  async function press(el: Element, label: string): Promise<void> {
    const button = all(el, 'button').find((b) => text(b) === label) as HTMLElement | undefined;
    expect(button, `button ${label}`).toBeDefined();
    button!.click();
    await settle();
  }
  const cell = (el: Element, label: string, row = 0) =>
    text(all(el, '[data-testid="settlement-row"]')[row]!.querySelector(`[data-label="${label}"]`));

  it('opens with this month: everyone together, and each person', async () => {
    const el = await open();
    const today = todayIstDayKey();
    expect(api.get).toHaveBeenCalledWith('/staff/phlebotomists/settlement', {
      params: { from: `${today.slice(0, 8)}01`, to: today },
    });
    expect(text(el.querySelector('nav [aria-current="page"]'))).toBe('Settlement');
    expect(all(el, '[data-testid="settlement-total"] ui-stat-card').map(text)).toEqual([
      'Taken ₹2,750.50 ₹450.50 of it on their own UPI',
      'Handed in ₹1,900.50',
      'Short ₹50 Missing on closed days',
      'Still to hand in ₹800 From these days',
    ]);
    expect(cell(el, 'Phlebotomist')).toBe('Ravi Kumar');
    expect(cell(el, 'Taken')).toBe('₹2,750.50 ₹450.50 on their own UPI');
    expect(cell(el, 'Handed in')).toBe('₹1,900.50 ₹450.50 by UPI');
    expect(cell(el, 'Difference')).toBe('₹50 short');
    expect(cell(el, 'Still to hand in')).toBe('₹800');
  });

  it('a search leaves whoever is like it; the amounts at the top stay those of everyone', async () => {
    const sunita = {
      ...ravi,
      member: { ...ravi.member, member_id: 'm-2', display_name: 'Sunita Rao' },
    };
    const el = await open(settlement({ people: [ravi, sunita] }));
    const top = () => text(el.querySelector('[data-testid="settlement-total"]'));
    const before = top();
    const search = el.querySelector<HTMLInputElement>('input[type="search"]')!;
    const type = async (value: string) => {
      search.value = value;
      search.dispatchEvent(new Event('input'));
      await settle();
    };
    await type('sunita');
    expect(all(el, '[data-testid="settlement-row"]')).toHaveLength(1);
    expect(top()).toBe(before);
    expect(el.querySelector('[data-label="Phlebotomist"] a')!.getAttribute('href')).toBe(
      '/phlebotomists/m-2?month=2026-12',
    );
    await type('nobody');
    expect(text(el)).toContain('Nobody here matches “nobody”.');
  });

  it('names money from other days, too much, and who is over the limit', async () => {
    const el = await open(
      settlement({
        total: { ...NOTHING, cash_handed_in_paise: 3_000, extra_paise: 3_000 },
        people: [
          {
            ...ravi,
            ...NOTHING,
            days: [],
            to_hand_in: {
              cash_paise: 891_900,
              own_upi_paise: 10_000,
              since: '2026-11-17',
              over_limit: true,
            },
          },
          {
            ...ravi,
            ...NOTHING,
            member: { ...ravi.member, member_id: 'm-2', status: 'disabled' },
            cash_handed_in_paise: 3_000,
            extra_paise: 3_000,
            to_hand_in: SETTLED,
          },
        ],
      }),
    );
    expect(cell(el, 'Still to hand in')).toBe('NothingOver the limitOther days: ₹9,019');
    expect(cell(el, 'Difference')).toBe('None');
    expect(cell(el, 'Days')).toBe('None');
    expect(cell(el, 'Phlebotomist', 1)).toContain('Not active any more');
    expect(cell(el, 'Difference', 1)).toBe('₹30 too much');
    expect(cell(el, 'Still to hand in', 1)).toBe('Nothing');
    expect(text(all(el, 'ui-stat-card')[1]!)).toBe('Handed in ₹30 ₹30 of it too much');
  });

  it('shows the days of a person, each with a link that opens it in Cash Close', async () => {
    const el = await open();
    expect(el.querySelector('[data-testid="settlement-days"]')).toBeNull();
    await press(el, 'Show');
    const [open24, closed23] = all(el, '[data-testid="settlement-days"] li');
    expect(text(open24!)).toContain('Thu 24 Dec');
    expect(text(open24!)).toContain('Not handed in');
    expect(text(open24!)).not.toContain('Recorded by');
    for (const part of [
      'Wed 23 Dec',
      'Closed',
      'Handed in ₹1,450 in cash and ₹450.50 by UPI: ₹50 short.',
      'Note: 50 rupees missing',
      'Recorded by Meena Finance, 24 Dec, 10:30 AM',
    ]) {
      expect(text(closed23!)).toContain(part);
    }
    expect(closed23!.querySelector('a')!.getAttribute('href')).toBe(
      '/finance/cash-close?date=2026-12-23',
    );
    expect(text(closed23!.querySelector('a'))).toBe('Open in Cash Close: 23 December');
    await press(el, 'Hide');
    expect(el.querySelector('[data-testid="settlement-days"]')).toBeNull();
  });

  it('asks again for another period, and does not show an answer that comes too late', async () => {
    const el = await open();
    let late!: (value: PhlebotomistSettlementResult) => void;
    vi.spyOn(fixture.componentInstance['service'], 'getSettlement').mockReturnValueOnce(
      new Promise((resolve) => (late = resolve)),
    );
    await press(el, 'Last month');
    api.get.mockReturnValue(of(settlement({ from: '2026-12-26', people: [] })));
    await press(el, 'Today');
    const today = todayIstDayKey();
    expect(api.get.mock.lastCall![1].params).toEqual({ from: today, to: today });
    late(settlement());
    await settle();
    expect(text(el)).toContain('Nobody took money on these days, and nobody has any left');
    expect(all(el, '[data-testid="settlement-row"]')).toHaveLength(0);
  });

  it('says when it could not be loaded', async () => {
    api.get.mockReturnValue(throwError(() => new ApiClientError(503, 'down', 'Try later')));
    const el = await open();
    expect(text(el.querySelector('[role="alert"]'))).toBe('Try later');
  });
});
