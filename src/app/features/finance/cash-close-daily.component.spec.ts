import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { describe, expect, it, beforeEach, vi } from 'vitest';
import {
  CashCloseDailyComponent,
  getTodayIstYmd,
  getYesterdayIstYmd,
} from './cash-close-daily.component';
import {
  CashCloseService,
  CashDay,
  CashEntry,
  CashCloseDaysResult,
  CashCloseHandoverResult,
  CashCloseOpenResult,
  CashCloseReconciledResult,
  CashCloseReopenedResult,
} from './cash-close.service';
import { ApiClientError } from '../../core/api/api-client.service';
import { StaffStateService } from '../../core/state/staff-state.service';

describe('CashCloseDailyComponent', () => {
  let component: CashCloseDailyComponent;
  let fixture: ComponentFixture<CashCloseDailyComponent>;
  let mockCashCloseService: any;
  /** What stands after the ? in the address. */
  let address: Record<string, string>;
  /** Who looks at the page. */
  let userId: string;

  const phleboA = {
    member_id: 'mem-1',
    user_id: 'usr-1',
    display_name: 'Pooja Phlebotomist',
    status: 'active' as const,
    roles: ['phlebotomist'],
  };

  const dispatchRecorder = {
    member_id: 'mem-2',
    user_id: 'usr-2',
    display_name: 'Vikram Dispatcher',
    status: 'active' as const,
    roles: ['booking_dispatch'],
  };

  const entryBalanced: CashEntry = {
    entry_id: 'ent-1',
    attempt_id: 'att-1',
    seq: 1,
    entry_kind: 'handover_recorded',
    cash_expected_paise: 500000,
    upi_expected_paise: 250000,
    own_upi_expected_paise: 0,
    cash_handed_over_paise: 500000,
    upi_confirmed_paise: 250000,
    own_upi_received_paise: 0,
    cash_difference_paise: 0,
    upi_difference_paise: 0,
    own_upi_difference_paise: 0,
    note: null,
    recorded_at: '2026-10-19T18:00:00Z',
    recorded_by: 'usr-1',
  };

  const mockPastDay: CashDay = {
    recorder: phleboA,
    date: '2026-10-18',
    cash_expected_paise: 500000,
    upi_expected_paise: 250000,
    own_upi_expected_paise: 0,
    refunds_paid_out_paise: 0,
    state: 'handover_recorded',
    latest_entry: entryBalanced,
    custody_review_required: false,
  };

  const mockFlaggedDay: CashDay = {
    recorder: dispatchRecorder,
    date: '2026-10-18',
    cash_expected_paise: 400000,
    upi_expected_paise: 100000,
    own_upi_expected_paise: 0,
    refunds_paid_out_paise: 0,
    state: 'handover_recorded',
    latest_entry: {
      ...entryBalanced,
      cash_difference_paise: -50000,
      note: 'Change shortage reported by phlebotomist',
    },
    custody_review_required: true,
  };

  const mockTodayDay: CashDay = {
    recorder: phleboA,
    date: getTodayIstYmd(),
    cash_expected_paise: 200000,
    upi_expected_paise: 100000,
    own_upi_expected_paise: 0,
    refunds_paid_out_paise: 0,
    state: 'open',
    latest_entry: null,
    custody_review_required: false,
  };

  const nothingOpen: CashCloseOpenResult = {
    kind: 'cash_close_open',
    limit_paise: null,
    people: [],
  };

  beforeEach(async () => {
    address = {};
    userId = 'usr-9';
    mockCashCloseService = {
      getOpen: vi.fn().mockResolvedValue(nothingOpen),
      getDailySummary: vi.fn().mockResolvedValue({
        kind: 'cash_close_days',
        days: [mockPastDay, mockFlaggedDay],
        next_cursor: null,
      } as CashCloseDaysResult),
      recordHandover: vi.fn(),
      reconcile: vi.fn(),
      reopen: vi.fn(),
      exportData: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [CashCloseDailyComponent],
      providers: [
        { provide: CashCloseService, useValue: mockCashCloseService },
        { provide: StaffStateService, useValue: { currentUserId: () => userId } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              get queryParamMap() {
                return convertToParamMap(address);
              },
            },
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(CashCloseDailyComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    await Promise.resolve();
    fixture.detectChanges();
  });

  it('renders daily close table with phlebotomist display name and formatted amounts', () => {
    expect(mockCashCloseService.getDailySummary).toHaveBeenCalled();
    const compiled = fixture.nativeElement as HTMLElement;

    expect(compiled.textContent).toContain('Cash Close & Daily Reconciliation');
    expect(compiled.textContent).toContain('Pooja Phlebotomist');
    expect(compiled.textContent).toContain('₹5000.00'); // Expected cash
    expect(compiled.textContent).toContain('₹2500.00'); // Expected upi
    expect(compiled.textContent).not.toContain('usr-1');
    expect(compiled.textContent).not.toContain('mem-1');
  });

  it('displays friendly warning when custody review is required', () => {
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Vikram Dispatcher');
    expect(compiled.textContent).toContain('Recorded by dispatch (Review)');
  });

  it('disables reconcile button for today and enables for past handover_recorded day', () => {
    // mockPastDay is 2026-10-18 which is past
    expect(component.isPastDay(mockPastDay.date)).toBe(true);

    // Today is not past
    expect(component.isPastDay(component.todayIst())).toBe(false);
  });

  it('reconciles past day and updates status when confirmed', async () => {
    component.openReconcile(mockPastDay);
    expect(component.isReconcileModalVisible()).toBe(true);

    const reconcileRes: CashCloseReconciledResult = {
      kind: 'cash_close_reconciled',
      entry: { ...entryBalanced, entry_kind: 'reconciled' },
    };
    mockCashCloseService.reconcile.mockResolvedValue(reconcileRes);

    fixture.detectChanges();
    const modal = fixture.nativeElement.querySelector('app-reconcile-modal');
    Array.from(modal.querySelectorAll('button') as NodeListOf<HTMLButtonElement>)
      .find((b) => b.textContent?.includes('Confirm Reconciliation'))!
      .click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(mockCashCloseService.reconcile).toHaveBeenCalledWith('mem-1', '2026-10-18');
    expect(component.successMessage()).toContain('reconciled');
  });

  it('opens reopen modal for reconciled day and enforces mandatory reason note', async () => {
    const reconciledDay: CashDay = {
      ...mockPastDay,
      state: 'reconciled',
    };
    component.openReopenModal(reconciledDay);
    expect(component.isReopenModalVisible()).toBe(true);

    // Submit with empty note
    component.reopenNote.set('   ');
    await component.submitReopen();
    expect(component.reopenError()).toContain('mandatory reason note');
    expect(mockCashCloseService.reopen).not.toHaveBeenCalled();

    // Submit with valid note
    component.reopenNote.set('Customer requested reversal of incorrect cash entry');
    const reopenRes: CashCloseReopenedResult = {
      kind: 'cash_close_reopened',
      entry: { ...entryBalanced, entry_kind: 'reopened' },
    };
    mockCashCloseService.reopen.mockResolvedValue(reopenRes);

    await component.submitReopen();
    expect(mockCashCloseService.reopen).toHaveBeenCalledWith('mem-1', '2026-10-18', {
      note: 'Customer requested reversal of incorrect cash entry',
    });
    expect(component.isReopenModalVisible()).toBe(false);
    expect(component.successMessage()).toContain('reopened');
  });

  it('calculates correct IST date and yesterday date across midnight boundaries', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(new Date('2026-10-20T18:29:00Z'));
      const today = getTodayIstYmd();
      const yesterday = getYesterdayIstYmd();
      expect(today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(yesterday).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(today > yesterday).toBe(true);
      expect(today).toBe('2026-10-20');
      expect(yesterday).toBe('2026-10-19');
      vi.setSystemTime(new Date('2026-10-20T18:30:00Z'));
      expect(getTodayIstYmd()).toBe('2026-10-21');
      expect(getYesterdayIstYmd()).toBe('2026-10-20');
    } finally {
      vi.useRealTimers();
    }
  });

  it('starts on yesterday and opens today with one tap', async () => {
    const button = (label: string) =>
      Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('button'),
      ).find((b) => b.textContent?.trim() === label)!;
    expect(component.selectedDate()).toBe(getYesterdayIstYmd());
    expect(button('Yesterday').getAttribute('aria-pressed')).toBe('true');

    mockCashCloseService.getDailySummary.mockResolvedValue({
      kind: 'cash_close_days',
      days: [],
      next_cursor: null,
    });
    button('Today').click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(mockCashCloseService.getDailySummary).toHaveBeenLastCalledWith({
      date: getTodayIstYmd(),
    });
    expect(button('Today').getAttribute('aria-pressed')).toBe('true');
  });

  it.each([
    ['2026-10-17', '2026-10-17'],
    ['2999-01-01', getYesterdayIstYmd()],
    ['soon', getYesterdayIstYmd()],
  ])('opens the day that the settlement links to: %s', async (date, opened) => {
    address = { date };
    const linked = TestBed.createComponent(CashCloseDailyComponent);
    linked.detectChanges();
    await linked.whenStable();
    expect(linked.componentInstance.selectedDate()).toBe(opened);
    expect(mockCashCloseService.getDailySummary).toHaveBeenLastCalledWith({ date: opened });
  });

  it('keeps the newest selected date when summary responses arrive in reverse order', async () => {
    let first!: (value: CashCloseDaysResult) => void;
    let second!: (value: CashCloseDaysResult) => void;
    mockCashCloseService.getDailySummary
      .mockReturnValueOnce(new Promise((r) => (first = r)))
      .mockReturnValueOnce(new Promise((r) => (second = r)));
    const picker = fixture.nativeElement.querySelector('input[type="date"]') as HTMLInputElement;
    picker.value = '2026-10-16';
    picker.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(component.days()).toEqual([]);
    picker.value = '2026-10-17';
    picker.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    second({
      kind: 'cash_close_days',
      days: [
        {
          ...mockPastDay,
          date: '2026-10-17',
          recorder: { ...phleboA, display_name: 'Latest recorder' },
        },
      ],
      next_cursor: null,
    });
    await fixture.whenStable();
    fixture.detectChanges();
    first({ kind: 'cash_close_days', days: [mockFlaggedDay], next_cursor: null });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(picker.value).toBe('2026-10-17');
    expect(fixture.nativeElement.textContent).toContain('Latest recorder');
    expect(fixture.nativeElement.textContent).not.toContain('Vikram Dispatcher');
  });
  it('submits the real reconcile dialog and keeps ledger_changed refusal visible without success', async () => {
    mockCashCloseService.reconcile.mockResolvedValueOnce({
      kind: 'cash_close_not_allowed',
      reason: 'ledger_changed',
    });
    const rows = fixture.nativeElement.querySelectorAll('tbody tr');
    Array.from(rows[0].querySelectorAll('button') as NodeListOf<HTMLButtonElement>)
      .find((b) => b.textContent?.includes('Reconcile'))!
      .click();
    await fixture.whenStable();
    fixture.detectChanges();
    const modal = fixture.nativeElement.querySelector('app-reconcile-modal');
    Array.from(modal.querySelectorAll('button') as NodeListOf<HTMLButtonElement>)
      .find((b) => b.textContent?.includes('Confirm Reconciliation'))!
      .click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(mockCashCloseService.reconcile).toHaveBeenCalledWith('mem-1', '2026-10-18');
    expect(modal.textContent).toContain('A new handover must be recorded');
    expect(component.isReconcileModalVisible()).toBe(true);
    expect(component.successMessage()).toBe('');
    expect(component.days()[0].state).toBe('handover_recorded');
  });

  it('requires a difference note in the real handover dialog then submits integer paise', async () => {
    component.openHandover(mockPastDay);
    fixture.detectChanges();
    await fixture.whenStable();
    const modal = fixture.nativeElement.querySelector('app-handover-modal');
    const cash = modal.querySelector('input');
    cash.value = '4999.50';
    cash.dispatchEvent(new Event('input'));
    const note = modal.querySelector('textarea');
    note.value = '';
    note.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    fixture.detectChanges();
    const confirm = Array.from(
      modal.querySelectorAll('button') as NodeListOf<HTMLButtonElement>,
    ).find((b) => b.textContent?.includes('Confirm Handover'))!;
    expect(confirm.disabled).toBe(true);
    confirm.click();
    expect(mockCashCloseService.recordHandover).not.toHaveBeenCalled();
    note.value = ' Counted shortage ';
    note.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    fixture.detectChanges();
    mockCashCloseService.recordHandover.mockResolvedValueOnce({
      kind: 'cash_close_recorded',
      entry: { ...entryBalanced, cash_handed_over_paise: 499950, note: 'Counted shortage' },
    });
    confirm.click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(mockCashCloseService.recordHandover).toHaveBeenCalledWith(
      'mem-1',
      '2026-10-18',
      {
        cash_handed_over_paise: 499950,
        upi_confirmed_paise: 250000,
        own_upi_received_paise: 0,
        note: 'Counted shortage',
      },
      expect.stringMatching(/^[0-9a-f-]{36}$/),
    );
    expect(component.successMessage()).toContain('Handover recorded successfully');
  });

  describe('the money of the person who looks at the page', () => {
    const OWN =
      'You took this money yourself, so somebody else has to record, confirm or reopen it.';
    const element = () => fixture.nativeElement as HTMLElement;

    it('has no buttons, and says why', async () => {
      userId = 'usr-1';
      await component.refresh();
      fixture.detectChanges();
      const [own, other] = Array.from(element().querySelectorAll('tbody tr'));
      expect(own!.textContent).toContain('Pooja Phlebotomist');
      expect(own!.textContent).toContain(OWN);
      expect(own!.querySelector('button')).toBeNull();
      expect(other!.textContent).not.toContain(OWN);
      expect(other!.querySelectorAll('button')).toHaveLength(2);
    });

    it('is refused by the server in the same words', async () => {
      const refusal = { kind: 'cash_close_not_allowed', reason: 'own_cash' };
      mockCashCloseService.recordHandover.mockResolvedValue(refusal);
      mockCashCloseService.reconcile.mockResolvedValue(refusal);
      mockCashCloseService.reopen.mockResolvedValue(refusal);
      const confirm = async (dialog: string, label: string) => {
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
        const modal = element().querySelector(dialog)!;
        Array.from(modal.querySelectorAll('button'))
          .find((b) => b.textContent?.includes(label))!
          .click();
        await fixture.whenStable();
        fixture.detectChanges();
        return modal.textContent;
      };
      component.openHandover(mockPastDay);
      expect(await confirm('app-handover-modal', 'Confirm Handover')).toContain(OWN);
      component.openReconcile(mockPastDay);
      expect(await confirm('app-reconcile-modal', 'Confirm Reconciliation')).toContain(OWN);
      component.openReopenModal({ ...mockPastDay, state: 'reconciled' });
      component.reopenNote.set('Wrong amount');
      await component.submitReopen();
      expect(component.reopenError()).toBe(OWN);
      expect(component.successMessage()).toBe('');
    });
  });

  describe('money that a phlebotomist still has', () => {
    const text = (el: Element | null) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    const card = () =>
      (fixture.nativeElement as HTMLElement).querySelector('[data-testid="money-with"]');
    const withMoney: CashCloseOpenResult = {
      kind: 'cash_close_open',
      limit_paise: 500000,
      people: [
        {
          recorder: phleboA,
          cash_paise: 520000,
          own_upi_paise: 45000,
          over_limit: true,
          days: [
            { date: '2026-10-17', cash_paise: 500000, own_upi_paise: 0, state: 'open' },
            { date: '2026-10-18', cash_paise: 20000, own_upi_paise: 45000, state: 'reopened' },
          ],
        },
        {
          recorder: dispatchRecorder,
          cash_paise: 0,
          own_upi_paise: 30000,
          over_limit: false,
          days: [{ date: '2026-10-18', cash_paise: 0, own_upi_paise: 30000, state: 'open' }],
        },
      ],
    };
    async function refresh(open: CashCloseOpenResult): Promise<void> {
      mockCashCloseService.getOpen.mockResolvedValue(open);
      await component.refresh();
      fixture.detectChanges();
    }

    it('says so when nobody has any', () => {
      expect(text(card())).toContain('Everything is handed in.');
    });

    it('lists each person with the days, and marks who is over the limit', async () => {
      await refresh(withMoney);
      const [pooja, vikram] = Array.from(card()!.querySelectorAll('li'));
      expect(text(pooja!)).toContain('₹5200.00 cash and ₹450.00 on their own UPI');
      expect(text(pooja!)).toContain('Over the limit of ₹5000.00');
      expect(text(vikram!)).toContain('₹300.00 on their own UPI');
      expect(text(vikram!)).not.toContain('Over the limit');
      expect(Array.from(pooja!.querySelectorAll('button')).map(text)).toEqual([
        '17 Oct 2026: ₹5000.00',
        '18 Oct 2026: ₹650.00',
      ]);
    });

    it('opens a day of the list in the table below', async () => {
      await refresh(withMoney);
      const day = card()!.querySelector('button')!;
      day.click();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(mockCashCloseService.getDailySummary).toHaveBeenLastCalledWith({ date: '2026-10-17' });
      expect(card()!.querySelector('button')!.getAttribute('aria-pressed')).toBe('true');
      expect(component.selectedDate()).toBe('2026-10-17');
    });

    it('asks again after a handover was recorded', async () => {
      await refresh(withMoney);
      mockCashCloseService.getOpen.mockResolvedValue(nothingOpen);
      await component.onHandoverSaved();
      fixture.detectChanges();
      expect(text(card())).toContain('Everything is handed in.');
    });

    it('still shows the day when only this list cannot be loaded', async () => {
      mockCashCloseService.getOpen.mockRejectedValue(new ApiClientError(503, 'down', 'Try later'));
      await component.refresh();
      fixture.detectChanges();
      expect(card()).toBeNull();
      expect(text(fixture.nativeElement.querySelector('[role="alert"]'))).toBe('Try later');
      expect(component.days()).toHaveLength(2);
    });

    it('own UPI has its own line in the table, only on a day that has some', async () => {
      mockCashCloseService.getDailySummary.mockResolvedValue({
        kind: 'cash_close_days',
        days: [
          {
            ...mockPastDay,
            own_upi_expected_paise: 45000,
            latest_entry: {
              ...entryBalanced,
              own_upi_expected_paise: 45000,
              own_upi_received_paise: 40000,
              own_upi_difference_paise: -5000,
            },
          },
          mockFlaggedDay,
        ],
        next_cursor: null,
      });
      await component.refresh();
      fixture.detectChanges();
      const [own, none] = Array.from(
        (fixture.nativeElement as HTMLElement).querySelectorAll('tbody tr'),
      ).map(text);
      for (const part of ['Own UPI: ₹450.00', 'Own UPI: ₹400.00', 'Own UPI: ₹-50.00'])
        expect(own).toContain(part);
      expect(none).not.toContain('Own UPI');
    });
  });
});
