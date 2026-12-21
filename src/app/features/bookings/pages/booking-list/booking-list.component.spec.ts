import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BookingListComponent } from './booking-list.component';
import { BookingsService } from '../../services/bookings.service';
import { StaffStateService } from '../../../../core/state/staff-state.service';
import { signal } from '@angular/core';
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

  it('shows payment in plain words and the phlebotomist and lab together under Assigned', async () => {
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
    // 9 columns: the fixed widths in the stylesheet are set for exactly 9 (a 10th squeezed Actions).
    expect(headers).toEqual([
      'Booking Ref',
      'Patient(s)',
      'Tests',
      'Slot Time',
      'Area / Pincode',
      'Amount / Payment',
      'Status',
      'Assigned',
      'Actions',
    ]);
    expect(el.querySelector('[data-testid="booking-payment-status"]')?.textContent?.trim()).toBe(
      'Pay at collection',
    );
    expect(el.textContent).not.toContain('due_at_collection');
    expect(el.textContent).toContain('Ravi bhaskar');
    expect(el.querySelector('[data-testid="booking-assigned-lab"]')?.textContent).toContain(
      'Forum Labs',
    );
  });

  it('opens the same assign window as Dispatch, filled with this booking and its India day', async () => {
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
    const assignButton = () =>
      Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button')).find(
        (b) => (b.textContent ?? '').trim() === 'Assign',
      );

    for (const status of ['confirmed', 'phlebotomist_assigned', 'on_the_way', 'arrived']) {
      it(`shows Assign while the booking is ${status}`, async () => {
        mockBookingsService.getOrders.mockResolvedValue([{ ...mockOrders[0], status }]);
        await component.loadOrders();
        fixture.detectChanges();
        expect(assignButton()).toBeDefined();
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
        mockBookingsService.getOrders.mockResolvedValue([{ ...mockOrders[0], status }]);
        await component.loadOrders();
        fixture.detectChanges();
        expect(assignButton()).toBeUndefined();
      });
    }
  });

  describe('receive at lab needs a confirmation click (WR-22)', () => {
    const buttonByText = (text: string) =>
      Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button')).find(
        (b) => (b.textContent ?? '').trim() === text,
      ) as HTMLButtonElement | undefined;

    beforeEach(async () => {
      mockBookingsService.getOrders.mockResolvedValue([
        { ...mockOrders[0], status: 'collected', total_paise: 89900 },
      ]);
      mockBookingsService.recordEvent = vi.fn().mockResolvedValue({ kind: 'event_recorded' });
      await component.loadOrders();
      fixture.detectChanges();
    });

    it('the first click only asks; Cancel records nothing', async () => {
      buttonByText('Receive at Lab')!.click();
      fixture.detectChanges();
      expect(mockBookingsService.recordEvent).not.toHaveBeenCalled();

      buttonByText('Cancel')!.click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(mockBookingsService.recordEvent).not.toHaveBeenCalled();
      expect(buttonByText('Receive at Lab')).toBeDefined();
    });

    it('Confirm records received_by_lab once', async () => {
      buttonByText('Receive at Lab')!.click();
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
    const buttonByText = (text: string) =>
      Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button')).find(
        (b) => (b.textContent ?? '').trim() === text,
      ) as HTMLButtonElement | undefined;
    const show = async (status: string) => {
      mockBookingsService.getOrders.mockResolvedValue([{ ...mockOrders[0], status }]);
      mockBookingsService.recordEvent = vi.fn().mockResolvedValue({ kind: 'event_recorded' });
      await component.loadOrders();
      fixture.detectChanges();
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
        expect(buttonByText('Cancel booking')).toBeDefined();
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
        expect(buttonByText('Cancel booking')).toBeUndefined();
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
      expect(buttonByText('Cancel booking')).toBeUndefined();
    });

    it('the first click only asks; Keep records nothing', async () => {
      await show('phlebotomist_assigned');
      buttonByText('Cancel booking')!.click();
      fixture.detectChanges();
      expect(mockBookingsService.recordEvent).not.toHaveBeenCalled();
      buttonByText('Keep')!.click();
      fixture.detectChanges();
      expect(mockBookingsService.recordEvent).not.toHaveBeenCalled();
      expect(buttonByText('Cancel booking')).toBeDefined();
    });

    it('Yes, cancel records one cancelled event and shows the success text', async () => {
      await show('phlebotomist_assigned');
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
    async function show(status: string): Promise<void> {
      mockBookingsService.getOrders.mockResolvedValue([{ ...mockOrders[0], status }]);
      await component.loadOrders();
      fixture.detectChanges();
    }

    it('offers Change time before the visit and New collection after a failed one or a rejected sample', async () => {
      for (const [status, label] of [
        ['confirmed', 'Change time'],
        ['phlebotomist_assigned', 'Change time'],
        ['collection_failed', 'New collection'],
        ['recollection_required', 'New collection'],
      ] as const) {
        await show(status);
        expect(button()?.textContent?.trim(), status).toBe(label);
      }
      for (const status of ['on_the_way', 'collected', 'processing', 'report_ready', 'cancelled']) {
        await show(status);
        expect(button(), status).toBeNull();
      }
    });

    it('opens the dialog for that booking, and shows its message after the reload', async () => {
      await show('confirmed');
      mockBookingsService.getOpenSlots = vi.fn().mockResolvedValue([]);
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
