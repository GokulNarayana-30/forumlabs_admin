import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BookingListComponent } from './booking-list.component';
import { BookingsService } from '../../services/bookings.service';
import { StaffStateService } from '../../../../core/state/staff-state.service';
import { signal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { AssignPhlebotomistModalComponent } from '../../../dispatch/assign-phlebotomist-modal.component';
import { DispatchService } from '../../../dispatch/dispatch.service';

describe('BookingListComponent', () => {
  let fixture: ComponentFixture<BookingListComponent>;
  let component: BookingListComponent;
  let mockBookingsService: any;
  let mockStaffState: any;
  const mockDispatchService = {
    getPhlebotomistsRoster: vi.fn().mockResolvedValue({ phlebotomists: [] }),
    getVisits: vi.fn().mockResolvedValue({ visits: [], next_cursor: null }),
  };

  const mockOrders = [
    {
      order_id: 'order-1',
      booking_ref: 'BK-1001',
      status: 'confirmed',
      payment_status: 'pending',
      slot: {
        slot_key: '0700-0800',
        starts_at: '2026-10-19T07:00:00Z',
        ends_at: '2026-10-19T08:00:00Z',
      },
      address: {
        house: '12',
        street: 'MG Road',
        area: 'Indiranagar',
        pincode: '560038',
        landmark: null,
        access_notes: null,
      },
      patients: [
        {
          patient_id: 'p1',
          patient_code: 'PT-01',
          name: 'John Doe',
          gender: 'male',
          date_of_birth: '1990-01-01',
          relation: 'Self',
          test_names: ['Complete Blood Count'],
        },
      ],
      assigned_phlebotomist: null,
    },
  ];

  beforeEach(async () => {
    mockBookingsService = {
      getOrders: vi.fn().mockResolvedValue(mockOrders),
    };

    mockStaffState = {
      roles: signal(['booking_dispatch']),
      hasRole: vi.fn().mockReturnValue(true),
    };

    await TestBed.configureTestingModule({
      imports: [BookingListComponent],
      providers: [
        { provide: BookingsService, useValue: mockBookingsService },
        { provide: StaffStateService, useValue: mockStaffState },
        { provide: DispatchService, useValue: mockDispatchService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(BookingListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  const host = () => fixture.nativeElement as HTMLElement;
  const buttonByText = (text: string) =>
    Array.from(host().querySelectorAll('button')).find(
      (b) => (b.textContent ?? '').trim() === text,
    ) as HTMLButtonElement | undefined;
  const menu = () => host().querySelector<HTMLElement>('[data-testid="booking-menu"]');
  const menuLabels = () =>
    Array.from(menu()?.querySelectorAll('[role="menuitem"]') ?? []).map((b) =>
      (b.textContent ?? '').trim(),
    );
  /** Opens the ⋯ menu of the first booking and gives the words in it. */
  const openMenu = (): string[] => {
    host().querySelector<HTMLButtonElement>('[data-testid="booking-menu-btn"]')!.click();
    fixture.detectChanges();
    return menuLabels();
  };
  const showBooking = async (changes: Record<string, unknown>) => {
    mockBookingsService.getOrders.mockResolvedValue([{ ...mockOrders[0], ...changes }]);
    await component.loadOrders();
    component.closeMenu();
    fixture.detectChanges();
  };

  it('initializes with IST today date and loads orders', async () => {
    await fixture.whenStable();
    fixture.detectChanges();
    expect(mockBookingsService.getOrders).toHaveBeenCalled();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('BK-1001');
    expect(el.textContent).toContain('John Doe');
    expect(el.textContent).toContain('Complete Blood Count');
    expect(el.textContent).toContain('Indiranagar');
    expect(el.textContent).toContain('560038');
  });

  it('shows payment in plain words, and the phlebotomist and the lab in their own columns', async () => {
    mockBookingsService.getOrders.mockResolvedValue([
      {
        ...mockOrders[0],
        status: 'phlebotomist_assigned',
        payment_status: 'due_at_collection',
        assigned_phlebotomist: { id: 'ph-1', name: 'Ravi bhaskar' },
        assigned_lab: {
          id: 'lab-1',
          code: 'forum_labs',
          name: 'Forum Labs',
          kind: 'own',
          active: true,
        },
      },
    ]);
    component.loadOrders();
    await fixture.whenStable();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const headers = Array.from(el.querySelectorAll('thead th')).map((th) => th.textContent?.trim());
    // 10 columns: the fixed widths in the stylesheet are set for exactly 10 (another one squeezes Actions).
    expect(headers).toEqual([
      'Booking Ref',
      'Time',
      'Patient(s)',
      'Tests',
      'Area',
      'Amount',
      'Status',
      'Assigned',
      'Lab',
      'Actions',
    ]);
    const payment = el.querySelector<HTMLElement>('[data-testid="booking-payment-status"]');
    expect(payment?.textContent?.trim()).toBe('At visit');
    expect(payment?.title).toBe('Pay at collection');
    expect(el.textContent).not.toContain('due_at_collection');
    expect(el.textContent).toContain('Ravi bhaskar');
    expect(el.querySelector('[data-testid="booking-assigned-lab"]')?.textContent).toContain(
      'Forum Labs',
    );
  });

  it('opens the same assign window as Dispatch, filled with this booking and its India day', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-10-18T06:00:00Z') });
    onTestFinished(() => void vi.useRealTimers());
    mockDispatchService.getPhlebotomistsRoster.mockClear();
    component.openAssign({
      ...mockOrders[0],
      // 23:30 UTC is already the next morning in India.
      slot: {
        slot_key: '0500-0600',
        starts_at: '2026-10-18T23:30:00Z',
        ends_at: '2026-10-19T00:30:00Z',
      },
      assigned_phlebotomist: { id: 'ph-1', name: 'Ravi' },
    } as never);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const dialog = (fixture.nativeElement as HTMLElement).querySelector(
      'app-assign-phlebotomist-modal',
    )!;
    expect(dialog.textContent).toContain('BK-1001');
    expect(dialog.textContent).toContain('John Doe');
    expect(dialog.textContent).toContain('Ravi');
    expect(mockDispatchService.getPhlebotomistsRoster).toHaveBeenCalledWith('2026-10-19');
  });

  it('navigates dates with next and previous day buttons', async () => {
    const initialDate = component.selectedDate();
    await component.nextDay();
    expect(component.selectedDate()).not.toEqual(initialDate);
    expect(mockBookingsService.getOrders).toHaveBeenCalledTimes(2);

    await component.previousDay();
    expect(component.selectedDate()).toEqual(initialDate);
    expect(mockBookingsService.getOrders).toHaveBeenCalledTimes(3);
  });

  it('filters by status chip selection', async () => {
    await component.setStatusFilter('confirmed');
    expect(component.selectedStatus()).toBe('confirmed');
    expect(mockBookingsService.getOrders).toHaveBeenCalledWith(
      component.selectedDate(),
      'confirmed',
    );

    await component.setStatusFilter('all');
    expect(component.selectedStatus()).toBe('all');
    expect(mockBookingsService.getOrders).toHaveBeenCalledWith(component.selectedDate(), 'all');
  });

  it('the Assigned chip filters on the canonical phlebotomist_assigned status (WR-14)', async () => {
    const assigned = {
      ...mockOrders[0],
      order_id: 'order-2',
      booking_ref: 'BK-1002',
      status: 'phlebotomist_assigned',
      assigned_phlebotomist: { id: 'phlebo-1', name: 'Ravi Kumar' },
    };
    mockBookingsService.getOrders.mockResolvedValue([assigned]);
    await fixture.whenStable();
    fixture.detectChanges();

    const chip = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button')).find(
      (b) => (b.textContent ?? '').trim() === 'Assigned',
    ) as HTMLButtonElement | undefined;
    expect(chip).toBeDefined();
    chip!.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(mockBookingsService.getOrders).toHaveBeenLastCalledWith(
      component.selectedDate(),
      'phlebotomist_assigned',
    );
    expect(component.statusOptions.map((o) => o.key)).not.toContain('assigned');
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('BK-1002');
  });

  it('renders empty state when no orders match', async () => {
    mockBookingsService.getOrders.mockResolvedValue([]);
    await component.loadOrders();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('No bookings found');
  });

  describe('receive at lab honours 200 refusals (WR-13)', () => {
    const collected = () => ({ ...mockOrders[0], status: 'collected', total_paise: 89900 });

    it('shows the refusal and no success text when the API answers event_not_allowed', async () => {
      mockBookingsService.recordEvent = vi
        .fn()
        .mockResolvedValue({ kind: 'event_not_allowed', reason: 'wrong_status' });

      await component.markReceivedAtLab(collected() as any);

      expect(component.successMessage()).toBe('');
      expect(component.errorMessage()).toContain('refresh');
      expect(mockBookingsService.getOrders).toHaveBeenCalledTimes(2); // reloaded
    });

    it('tells staff to use the Samples screen when the booking has sample tubes (use_tube_scan)', async () => {
      mockBookingsService.recordEvent = vi
        .fn()
        .mockResolvedValue({ kind: 'event_not_allowed', reason: 'use_tube_scan' });

      await component.markReceivedAtLab(collected() as any);

      expect(component.errorMessage()).toContain('Samples screen');
      expect(component.errorMessage()).not.toContain('refresh the list');
    });

    it('shows the success text only for a recorded event', async () => {
      mockBookingsService.recordEvent = vi.fn().mockResolvedValue({ kind: 'event_recorded' });

      await component.markReceivedAtLab(collected() as any);

      expect(component.successMessage()).toContain('marked as received at lab');
      expect(component.errorMessage()).toBe('');
    });
  });

  describe('Assign is offered only until the sample is collected', () => {
    for (const status of ['confirmed', 'phlebotomist_assigned']) {
      it(`Assign is the main button while the booking is ${status}`, async () => {
        await showBooking({ status });
        expect(buttonByText('Assign')).toBeDefined();
        expect(openMenu()).not.toContain('Assign');
      });
    }

    for (const status of ['on_the_way', 'arrived']) {
      it(`Assign is in the menu while the phlebotomist is ${status}`, async () => {
        await showBooking({ status });
        expect(buttonByText('Assign')).toBeUndefined();
        expect(openMenu()).toContain('Assign');
      });
    }

    for (const status of [
      'collected',
      'received_by_lab',
      'processing',
      'report_ready',
      'cancelled',
      'collection_failed',
    ]) {
      it(`hides Assign once the booking is ${status}`, async () => {
        await showBooking({ status });
        expect(openMenu()).not.toContain('Assign');
        expect(buttonByText('Assign')).toBeUndefined();
      });
    }
  });

  describe('receive at lab needs a confirmation click (WR-22)', () => {
    beforeEach(async () => {
      mockBookingsService.getOrders.mockResolvedValue([
        { ...mockOrders[0], status: 'collected', total_paise: 89900 },
      ]);
      mockBookingsService.recordEvent = vi.fn().mockResolvedValue({ kind: 'event_recorded' });
      await component.loadOrders();
      fixture.detectChanges();
    });

    it('the first click only asks; Cancel records nothing', async () => {
      buttonByText('Receive')!.click();
      fixture.detectChanges();
      expect(mockBookingsService.recordEvent).not.toHaveBeenCalled();

      buttonByText('Cancel')!.click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(mockBookingsService.recordEvent).not.toHaveBeenCalled();
      expect(buttonByText('Receive')).toBeDefined();
    });

    it('Confirm records received_by_lab once', async () => {
      buttonByText('Receive')!.click();
      fixture.detectChanges();
      buttonByText('Confirm')!.click();
      await fixture.whenStable();

      expect(mockBookingsService.recordEvent).toHaveBeenCalledTimes(1);
      expect(mockBookingsService.recordEvent).toHaveBeenCalledWith('order-1', {
        kind: 'received_by_lab',
      });
    });
  });

  describe('cancel booking (dispatch, support and super admin)', () => {
    const show = async (status: string) => {
      mockBookingsService.recordEvent = vi.fn().mockResolvedValue({ kind: 'event_recorded' });
      await showBooking({ status });
    };

    for (const status of [
      'confirmed',
      'phlebotomist_assigned',
      'on_the_way',
      'arrived',
      'collection_failed',
      'recollection_required',
    ]) {
      it(`offers Cancel booking while the booking is ${status}`, async () => {
        await show(status);
        expect(openMenu()).toContain('Cancel booking');
      });
    }

    for (const status of [
      'collected',
      'received_by_lab',
      'processing',
      'report_ready',
      'cancelled',
    ]) {
      it(`does not offer Cancel booking once the booking is ${status}`, async () => {
        await show(status);
        expect(openMenu()).toEqual(expect.not.arrayContaining(['Cancel booking']));
      });
    }

    it('says how the money goes back, before and after cancelling a paid booking (audit H6)', async () => {
      const paid = {
        ...mockOrders[0],
        status: 'recollection_required',
        payment_status: 'paid',
      } as any;
      expect(component.cancelRefundNote({ ...paid, payment_status: 'due_at_collection' })).toBe('');
      expect(component.cancelRefundNote({ ...paid, payu_transaction_id: 'flp1' })).toContain(
        'refunded automatically',
      );
      mockBookingsService.getOrders.mockResolvedValue([paid]);
      mockBookingsService.recordEvent = vi.fn().mockResolvedValue({ kind: 'event_recorded' });
      await component.loadOrders();
      component.startCancelConfirm('order-1');
      fixture.detectChanges();
      expect(
        fixture.nativeElement.querySelector('[data-testid="cancel-refund-note"]')?.textContent,
      ).toContain('record the refund under Finance');
      await component.cancelBooking(paid);
      expect(component.successMessage()).toContain('record the refund under Finance');
    });

    it.each([
      [39_900, '₹399.00 of the online payment is refunded automatically'],
      [0, 'Nothing is refunded automatically: check this booking under Finance, Refunds'],
    ])(
      'after cancelling it names the %i paise that the server really sent back (audit M1)',
      async (refund_paise, text) => {
        const order = {
          ...mockOrders[0],
          status: 'recollection_required',
          payment_status: 'paid',
          payu_transaction_id: 'flp1',
        } as any;
        mockBookingsService.recordEvent = vi
          .fn()
          .mockResolvedValue({ kind: 'event_recorded', refund_paise });
        await component.cancelBooking(order);
        expect(component.successMessage()).toContain(text);
      },
    );

    it('is hidden for a role that may not cancel (for example a phlebotomist)', async () => {
      mockStaffState.hasRole.mockReturnValue(false);
      await show('phlebotomist_assigned');
      expect(openMenu()).toEqual(['Details']);
    });

    it('the first click only asks; Keep records nothing', async () => {
      await show('phlebotomist_assigned');
      openMenu();
      buttonByText('Cancel booking')!.click();
      fixture.detectChanges();
      expect(mockBookingsService.recordEvent).not.toHaveBeenCalled();
      buttonByText('Keep')!.click();
      fixture.detectChanges();
      expect(mockBookingsService.recordEvent).not.toHaveBeenCalled();
      expect(host().querySelector('[role="dialog"]')).toBeNull();
      expect(openMenu()).toContain('Cancel booking');
    });

    it('Yes, cancel records one cancelled event and shows the success text', async () => {
      await show('phlebotomist_assigned');
      openMenu();
      buttonByText('Cancel booking')!.click();
      fixture.detectChanges();
      buttonByText('Yes, cancel')!.click();
      await fixture.whenStable();
      expect(mockBookingsService.recordEvent).toHaveBeenCalledTimes(1);
      expect(mockBookingsService.recordEvent).toHaveBeenCalledWith('order-1', {
        kind: 'cancelled',
      });
      expect(component.successMessage()).toContain('cancelled');
    });

    it('shows the refusal and no success text when the API answers event_not_allowed', async () => {
      await show('phlebotomist_assigned');
      mockBookingsService.recordEvent = vi
        .fn()
        .mockResolvedValue({ kind: 'event_not_allowed', reason: 'wrong_status' });
      await component.cancelBooking({ ...mockOrders[0], status: 'phlebotomist_assigned' } as any);
      expect(component.successMessage()).toBe('');
      expect(component.errorMessage()).not.toBe('');
    });

    it('sends reason_code when staff picks a cancellation reason', async () => {
      await show('phlebotomist_assigned');
      component.startCancelConfirm('order-1');
      component.pendingCancelReason.set('customer_requested');
      fixture.detectChanges();
      buttonByText('Yes, cancel')!.click();
      await fixture.whenStable();
      expect(mockBookingsService.recordEvent).toHaveBeenCalledWith('order-1', {
        kind: 'cancelled',
        reason_code: 'customer_requested',
      });
    });
  });

  it('opens on the day and booking Dispatch links to, and ignores a date that is not one', () => {
    const openWith = (params: Record<string, string>) => {
      (component as any).route = { snapshot: { queryParamMap: new Map(Object.entries(params)) } };
      component.ngOnInit();
    };
    openWith({ date: '2026-10-17', search: 'FL-2026-0900' });
    expect(component.selectedDate()).toBe('2026-10-17');
    expect(component.searchQuery()).toBe('FL-2026-0900');
    expect(mockBookingsService.getOrders).toHaveBeenLastCalledWith(
      expect.objectContaining({ date: '2026-10-17', search: 'FL-2026-0900' }),
    );
    openWith({ date: 'tomorrow' });
    expect(component.selectedDate()).toBe('2026-10-17');
  });

  describe('new collection time (audit H5)', () => {
    const button = () =>
      fixture.nativeElement.querySelector(
        '[data-testid="change-slot-btn"]',
      ) as HTMLButtonElement | null;
    const show = (status: string) => showBooking({ status });

    it('offers Change time before the visit and New time after a failed one or a rejected sample', async () => {
      for (const [status, label] of [
        ['confirmed', 'Change time'],
        ['phlebotomist_assigned', 'Change time'],
        ['collection_failed', 'New time'],
        ['recollection_required', 'New time'],
      ] as const) {
        await show(status);
        openMenu();
        expect(button()?.textContent?.trim(), status).toBe(label);
      }
      for (const status of ['on_the_way', 'collected', 'processing', 'report_ready', 'cancelled']) {
        await show(status);
        openMenu();
        expect(button(), status).toBeNull();
      }
    });

    it('opens the dialog for that booking, and shows its message after the reload', async () => {
      await show('confirmed');
      mockBookingsService.getOpenSlots = vi.fn().mockResolvedValue([]);
      openMenu();
      button()!.click();
      fixture.detectChanges();
      expect(component.changeSlotBooking()).toMatchObject({
        order_id: 'order-1',
        status: 'confirmed',
      });
      expect(component.changeSlotVisible()).toBe(true);
      mockBookingsService.getOrders.mockClear();
      await component.onSlotChanged('Moved.');
      expect(mockBookingsService.getOrders).toHaveBeenCalledTimes(1);
      expect(component.successMessage()).toBe('Moved.');
    });

    it('comes first when a phlebotomist is assigned to a booking whose day is over', async () => {
      mockBookingsService.getOpenSlots = vi.fn().mockResolvedValue([]);
      component.openAssign({ ...mockOrders[0], status: 'confirmed' } as never);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      const dialog = (fixture.nativeElement as HTMLElement).querySelector(
        'app-assign-phlebotomist-modal',
      )!;
      expect(dialog.querySelector('[data-testid="day-is-over"]')).not.toBeNull();
      expect(dialog.querySelector('select')).toBeNull();

      fixture.debugElement
        .query(By.directive(AssignPhlebotomistModalComponent))
        .componentInstance.slotChanged.emit('BK-1001 is now booked for another day.');
      await fixture.whenStable();
      expect(component.successMessage()).toBe('BK-1001 is now booked for another day.');
    });
  });

  describe('one line per booking', () => {
    it.each([
      ['2026-10-19T09:30:00Z', '2026-10-19T10:30:00Z', '3 – 4 PM'],
      ['2026-10-19T05:30:00Z', '2026-10-19T06:30:00Z', '11 AM – 12 PM'],
      ['2026-10-19T01:00:00Z', '2026-10-19T02:15:00Z', '6:30 – 7:45 AM'],
    ])('shows the slot %s in India time as short text', (starts_at, ends_at, text) => {
      expect(component.slotText({ slot_key: 'x', starts_at, ends_at } as never)).toBe(text);
    });

    it('leaves out .00 but never the paise', () => {
      expect(component.rowAmount({ total_paise: 69_000 } as never)).toBe('690');
      expect(component.rowAmount({ total_paise: 69_050 } as never)).toBe('690.50');
    });

    it('marks a visit nobody goes to yet, but not a cancelled booking', async () => {
      await showBooking({ status: 'confirmed' });
      expect(host().querySelector('tbody')?.textContent).toContain('Not assigned');
      await showBooking({ status: 'cancelled', cancel_reason_code: 'customer_requested' });
      expect(host().querySelector('tbody')?.textContent).not.toContain('Not assigned');
      const status = host().querySelector<HTMLElement>('.booking-status');
      expect(status?.title).toMatch(/^Cancelled\. Reason: ./);
    });

    it('opens the details from the booking number and from the menu', async () => {
      await showBooking({});
      host().querySelector<HTMLButtonElement>('[data-testid="booking-ref"]')!.click();
      expect(component.selectedOrderId()).toBe('order-1');
      expect(component.detailDrawerVisible()).toBe(true);

      component.detailDrawerVisible.set(false);
      openMenu();
      buttonByText('Details')!.click();
      fixture.detectChanges();
      expect(component.detailDrawerVisible()).toBe(true);
      expect(menu()).toBeNull();
    });

    it('keeps the menu outside the scrolling list and moves in it with the keyboard', async () => {
      await showBooking({ status: 'confirmed' });
      const button = host().querySelector<HTMLButtonElement>('[data-testid="booking-menu-btn"]')!;
      document.body.appendChild(host());
      expect(openMenu()).toEqual(['Details', 'Choose lab', 'Change time', 'Cancel booking']);
      expect(button.getAttribute('aria-expanded')).toBe('true');
      expect(menu()!.closest('.bookings-area')).toBeNull();
      await Promise.resolve();
      expect(document.activeElement?.textContent?.trim()).toBe('Details');

      const press = (key: string) => {
        menu()!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
        fixture.detectChanges();
      };
      press('ArrowUp');
      expect(document.activeElement?.textContent?.trim()).toBe('Cancel booking');
      press('ArrowDown');
      expect(document.activeElement?.textContent?.trim()).toBe('Details');
      press('Escape');
      expect(menu()).toBeNull();
      expect(document.activeElement).toBe(button);

      openMenu();
      host().querySelector<HTMLElement>('[data-testid="booking-menu-backdrop"]')!.click();
      fixture.detectChanges();
      expect(menu()).toBeNull();
    });

    it('opens the menu above its button when there is no room below', async () => {
      await showBooking({ status: 'confirmed' });
      const button = host().querySelector<HTMLButtonElement>('[data-testid="booking-menu-btn"]')!;
      const box = (top: number) =>
        vi.spyOn(button, 'getBoundingClientRect').mockReturnValue(new DOMRect(900, top, 28, 28));
      box(100);
      openMenu();
      expect(component.menuPlace()).toMatchObject({ top: 132, bottom: null });
      component.closeMenu();
      box(window.innerHeight - 40);
      openMenu();
      expect(component.menuPlace()).toMatchObject({ top: null, bottom: 44 });
    });
  });

  it('exposes all 13 canonical statuses and supports search/date range filtering', async () => {
    const keys = component.statusOptions.map((o) => o.key);
    expect(keys).toContain('all');
    expect(keys).toContain('report_ready');
    expect(keys).toContain('cancelled');
    expect(keys).toContain('refunded');
    expect(keys.length).toBe(14);

    component.searchQuery.set('BK-1001');
    await component.applyFilters();
    expect(mockBookingsService.getOrders).toHaveBeenLastCalledWith({
      date: component.selectedDate(),
      from: undefined,
      to: undefined,
      status: 'all',
      search: 'BK-1001',
    });

    await component.toggleDateRange();
    expect(component.useDateRange()).toBe(true);
    expect(mockBookingsService.getOrders).toHaveBeenLastCalledWith({
      date: undefined,
      from: component.fromDate(),
      to: component.toDate(),
      status: 'all',
      search: 'BK-1001',
    });
  });

  describe('search in all dates (audit M11)', () => {
    const find = (testId: string) => host().querySelector<HTMLElement>(`[data-testid="${testId}"]`);
    const lastCall = () => mockBookingsService.getOrders.mock.calls.at(-1)![0];
    const settle = async () => {
      await fixture.whenStable();
      fixture.detectChanges();
    };

    beforeEach(settle);

    it('offers all dates when the chosen day has no match, and then names the day of each booking', async () => {
      expect(find('booking-day')).toBeNull();
      mockBookingsService.getOrders.mockResolvedValue([]);
      component.searchQuery.set('98765 43210');
      await component.applyFilters();
      fixture.detectChanges();
      expect(lastCall()).toMatchObject({ date: component.selectedDate(), search: '98765 43210' });

      mockBookingsService.getOrders.mockResolvedValue(mockOrders);
      find('widen-search')!.click();
      await settle();
      expect(lastCall()).toEqual({ allDates: true, status: 'all', search: '98765 43210' });
      expect(find('booking-day')!.textContent).toContain('19 Oct 26');
      expect(find('all-dates-note')!.textContent).toContain('newest first');
      expect(find('all-dates-note')!.textContent).not.toContain('Only the newest');
    });

    it('says when older matches can be missing, and when nothing matches on any date', async () => {
      component.searchQuery.set('Asha');
      mockBookingsService.getOrders.mockResolvedValue(
        Array.from({ length: 100 }, (_, n) => ({ ...mockOrders[0], order_id: `order-${n}` })),
      );
      await component.setAllDates(true);
      fixture.detectChanges();
      expect(find('all-dates-note')!.textContent).toContain('Only the newest 100 are shown');

      mockBookingsService.getOrders.mockResolvedValue([]);
      await component.applyFilters();
      fixture.detectChanges();
      expect(host().textContent).toContain('No booking matches this search on any date.');
      expect(find('widen-search')).toBeNull();
    });

    it('asks for more than two letters before it looks everywhere', async () => {
      mockBookingsService.getOrders.mockClear();
      component.searchQuery.set('As');
      await component.setAllDates(true);
      expect(mockBookingsService.getOrders).not.toHaveBeenCalled();
      expect(component.errorMessage()).toContain('at least 3');
    });

    it('goes back to the day that staff choose', async () => {
      component.searchQuery.set('Asha');
      await component.setAllDates(true);
      await component.nextDay();
      expect(component.allDates()).toBe(false);
      expect(lastCall()).toMatchObject({ date: component.selectedDate(), search: 'Asha' });
      fixture.detectChanges();
      expect(find('booking-day')).toBeNull();
    });
  });

  it('lets only dispatch assign a phlebotomist: support staff may look', () => {
    const open = { ...mockOrders[0]!, status: 'confirmed' };
    mockStaffState.hasRole.mockImplementation((...roles: string[]) =>
      roles.includes('booking_dispatch'),
    );
    expect(component.canAssign(open as never)).toBe(true);
    mockStaffState.hasRole.mockImplementation((...roles: string[]) => roles.includes('support'));
    expect(component.canAssign(open as never)).toBe(false);
  });
});
