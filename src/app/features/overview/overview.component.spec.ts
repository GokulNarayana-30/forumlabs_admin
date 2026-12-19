import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { OverviewComponent } from './overview.component';
import { BookingsService, StaffOrderListItemDto } from '../bookings/services/bookings.service';
import { StaffStateService } from '../../core/state/staff-state.service';

describe('OverviewComponent', () => {
  let fixture: ComponentFixture<OverviewComponent>;
  let component: OverviewComponent;
  let mockBookingsService: { getOrders: ReturnType<typeof vi.fn> };
  let mockStaffState: { hasRole: ReturnType<typeof vi.fn>; roles: ReturnType<typeof signal> };

  const baseOrder: StaffOrderListItemDto = {
    order_id: 'ord-1',
    booking_ref: 'FL-2026-0001',
    status: 'confirmed',
    payment_status: 'pending',
    total_paise: 100000,
    slot: {
      slot_key: '0700-0800',
      starts_at: '2026-10-20T01:30:00Z',
      ends_at: '2026-10-20T02:30:00Z',
    },
    address: {
      house: '12',
      street: 'MG Road',
      area: 'Indiranagar',
      pincode: '560038',
      landmark: null,
      access_notes: null,
    },
    patients: [],
    assigned_phlebotomist: null,
  };

  beforeEach(async () => {
    mockBookingsService = {
      getOrders: vi.fn().mockResolvedValue([
        { ...baseOrder, order_id: 'o1', status: 'report_ready', payment_status: 'paid' },
        { ...baseOrder, order_id: 'o2', status: 'confirmed', payment_status: 'pending' },
        { ...baseOrder, order_id: 'o3', status: 'collection_failed', payment_status: 'pending' },
        {
          ...baseOrder,
          order_id: 'o4',
          status: 'cancelled',
          cancel_reason_code: 'customer_requested',
        },
        {
          ...baseOrder,
          order_id: 'o5',
          status: 'refunded',
          cancel_reason_code: 'duplicate_booking',
        },
      ]),
    };

    mockStaffState = {
      roles: signal(['super_admin']),
      hasRole: vi.fn().mockReturnValue(true),
    };

    await TestBed.configureTestingModule({
      imports: [OverviewComponent],
      providers: [
        provideRouter([]),
        { provide: BookingsService, useValue: mockBookingsService },
        { provide: StaffStateService, useValue: mockStaffState },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OverviewComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('computes KPI counts and cancel reason breakdown from orders', () => {
    expect(component.totalCount()).toBe(5);
    expect(component.fulfilledCount()).toBe(1);
    expect(component.inProgressCount()).toBe(1);
    expect(component.unassignedConfirmedCount()).toBe(1);
    expect(component.needsAttentionCount()).toBe(1);
    expect(component.cancelledCount()).toBe(1);
    expect(component.refundedCount()).toBe(1);
    expect(component.cancelReasonBreakdown()).toEqual([
      { code: 'customer_requested', label: 'Customer requested cancellation', count: 1 },
      { code: 'duplicate_booking', label: 'Duplicate booking', count: 1 },
    ]);
  });

  it('links to Refunds only for a holder of the finance role, as that page does', () => {
    const el = fixture.nativeElement as HTMLElement;
    const refunds = () => el.querySelector('a[href="/finance/refunds"]');
    expect(refunds()).toBeNull();
    // A Super admin still sees the booking totals.
    expect(el.textContent).toContain('Active Booking Value');

    mockStaffState.roles.set(['super_admin', 'finance']);
    fixture.detectChanges();
    expect(refunds()).not.toBeNull();
  });
});
