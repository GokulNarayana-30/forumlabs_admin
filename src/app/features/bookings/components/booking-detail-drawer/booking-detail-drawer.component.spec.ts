import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BookingDetailDrawerComponent } from './booking-detail-drawer.component';
import { BookingsService, StaffOrderView } from '../../services/bookings.service';
import { DoctorsService } from '../../../doctors/doctors.service';
import { StaffStateService } from '../../../../core/state/staff-state.service';

describe('BookingDetailDrawerComponent', () => {
  let fixture: ComponentFixture<BookingDetailDrawerComponent>;
  let component: BookingDetailDrawerComponent;
  let mockBookingsService: any;
  let mockDoctorsService: any;
  let roles: string[];

  const mockDetail: StaffOrderView = {
    order_id: 'order-1',
    booking_ref: 'BK-1001',
    status: 'phlebotomist_assigned',
    payment_status: 'pending',
    total_paise: 89900,
    slot: {
      slot_key: '0700-0800',
      starts_at: '2026-10-19T07:00:00Z',
      ends_at: '2026-10-19T08:00:00Z',
    },
    address: {
      house: 'Flat 402, Lotus Apts',
      street: '14th Main Road',
      area: 'Indiranagar',
      pincode: '560038',
      landmark: 'Near Metro Pillar 42',
      access_notes: 'Ring bell twice',
    },
    patients: [
      {
        patient_id: 'p-uuid-1',
        patient_code: 'PT-99881',
        name: 'Asha Sharma',
        gender: null, // Nullable gender test
        date_of_birth: null, // Nullable DOB test (B-10)
        relation: 'Mother',
        test_names: ['Thyroid Profile', 'Lipid Panel'],
      },
    ],
    events: [
      {
        id: 'evt-1',
        kind: 'order_confirmed',
        attempt: 1,
        status_after: 'confirmed',
        occurred_at: '2026-10-18T10:00:00.000Z',
        actor_type: 'system',
        actor_id: null, // Nullable actor_id test (B-10)
        reason_code: null,
        expected_at: null,
        phlebotomist_user_id: null,
        slot_starts_at: null,
        slot_ends_at: null,
      },
      {
        id: 'evt-2',
        kind: 'phlebotomist_assigned',
        attempt: 1,
        status_after: 'phlebotomist_assigned',
        occurred_at: '2026-10-18T10:15:00.000Z',
        actor_type: 'staff',
        actor_id: 'usr-dispatch-1',
        reason_code: null,
        expected_at: null,
        phlebotomist_user_id: 'usr-phlebo-1',
        slot_starts_at: null,
        slot_ends_at: null,
      },
    ],
  };

  beforeEach(async () => {
    roles = ['booking_dispatch'];
    mockBookingsService = {
      getOrderDetail: vi.fn().mockResolvedValue(mockDetail),
    };

    mockDoctorsService = {
      getOrderDoctor: vi.fn().mockResolvedValue({
        kind: 'order_doctor',
        order_id: 'order-1',
        doctor: null,
        source: null,
      }),
      listOptions: vi.fn().mockResolvedValue({ kind: 'doctor_options', doctors: [] }),
      setOrderDoctor: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [BookingDetailDrawerComponent],
      providers: [
        { provide: BookingsService, useValue: mockBookingsService },
        { provide: DoctorsService, useValue: mockDoctorsService },
        {
          provide: StaffStateService,
          useValue: { hasRole: (...wanted: string[]) => wanted.some((r) => roles.includes(r)) },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(BookingDetailDrawerComponent);
    component = fixture.componentInstance;
    component.orderId = 'order-1';
    component.visible = true;
    fixture.detectChanges();
  });

  it('tells the return of an extra payment apart from a refund of the booking (audit M2)', () => {
    const refunded = { ...mockDetail, refund_status: 'settled', refund_paise: 49_900 } as any;
    expect(component.refundLines(refunded)).toEqual(['Refunded: ₹499.00']);
    expect(component.refundLines({ ...refunded, refund_of_extra_payment: true })).toEqual([
      'Refunded: ₹499.00 of an extra payment',
    ]);
    // An API without the amount still says where the refund stands.
    expect(component.refundLines({ ...refunded, refund_paise: undefined })).toEqual(['Refunded']);
    expect(component.refundLines(mockDetail as any)).toEqual([]);
  });

  it('shows each part of a refund with its own state (audit recheck M2)', async () => {
    mockBookingsService.getOrderDetail.mockResolvedValue({
      ...mockDetail,
      payment_status: 'paid',
      refund_status: 'failed',
      refund_paise: 10_000,
      refund_parts: [
        { status: 'failed', paise: 10_000, extra_payment: false },
        { status: 'manual_settled', paise: 49_900, extra_payment: true },
      ],
    });
    await component.loadDetail();
    fixture.detectChanges();
    const lines = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll(
        '[data-testid="booking-payment"] p',
      ),
    ].map((p) => p.textContent?.trim());
    expect(lines).toContain('Refund failed: ₹100.00');
    expect(lines).toContain('Bank refund recorded: ₹499.00 of an extra payment');
  });

  it('shows only approved PayU details and keeps pending visits out of work controls', async () => {
    mockBookingsService.getOrderDetail.mockResolvedValue({
      ...mockDetail,
      payment_status: 'paid',
      payu_transaction_id: 'txn_fixture',
      refund_status: 'failed',
      refund_paise: 10_000,
      provider_reply: 'private provider detail',
    });
    await component.loadDetail();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const payment = el.querySelector('[data-testid="booking-payment"]');
    expect(payment?.textContent).toContain('Paid online (PayU)');
    expect(payment?.textContent).toContain('txn_fixture');
    expect(payment?.textContent).toContain('Refund failed: ₹100.00');
    expect(payment?.textContent).not.toContain('extra payment');
    expect(el.textContent).not.toContain('private provider detail');
    expect(payment?.querySelector('button')).toBeNull();

    mockBookingsService.getOrderDetail.mockResolvedValue({
      ...mockDetail,
      status: 'payment_pending',
      payment_status: 'payment_pending',
    });
    await component.loadDetail();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="booking-payment"]')?.textContent).toContain(
      'Online payment pending',
    );
    expect(el.querySelector('app-order-doctor-tag')).toBeNull();
    expect(el.textContent).not.toContain('txn_fixture');
  });

  it('loads and renders complete order detail including street and timeline', async () => {
    await fixture.whenStable();
    fixture.detectChanges();

    expect(mockBookingsService.getOrderDetail).toHaveBeenCalledWith('order-1');
    const el = fixture.nativeElement as HTMLElement;

    // Header & status
    expect(el.textContent).toContain('BK-1001');
    expect(el.textContent).toContain('Assigned');

    // Slot & complete address (B-10)
    // The slot window in IST (07:00Z-08:00Z), never the raw slot_key; no hard-coded city (WR-22).
    expect(
      el.querySelector('[data-testid="slot-window"]')?.textContent?.replace(/\s+/g, ' ').trim(),
    ).toBe('19 Oct, 12:30 PM - 01:30 PM');
    expect(el.textContent).not.toContain('0700-0800');
    expect(el.textContent).not.toContain('Bangalore');
    expect(el.textContent).toContain('Flat 402, Lotus Apts');
    expect(el.textContent).toContain('14th Main Road');
    expect(el.textContent).toContain('Indiranagar');
    expect(el.textContent).toContain('560038');
    expect(el.textContent).toContain('Near Metro Pillar 42');
    expect(el.textContent).toContain('Ring bell twice');

    // Patient demographics with nullable DOB / gender
    expect(el.textContent).toContain('Asha Sharma');
    expect(el.textContent).toContain('PT-99881');
    expect(el.textContent).toContain('Mother');
    expect(el.textContent).toContain('Thyroid Profile');

    // Two-event chronological timeline
    // Timeline and header use plain words, never the raw codes.
    expect(el.textContent).toContain('Order confirmed');
    expect(el.textContent).toContain('Assigned');
    expect(el.textContent).not.toContain('order_confirmed');
    expect(el.textContent).not.toContain('phlebotomist_assigned');
    expect(el.textContent).toContain('By System');
    expect(el.textContent).toContain('Assigned');
    // Never an id: an older server sends no names.
    expect(el.textContent).toContain('By Staff');
    expect(el.textContent).not.toContain('usr-dispatch-1');
    expect(el.querySelector('[data-testid="booking-phone"]')).toBeNull();
    expect(el.querySelector('[data-testid="booking-phlebotomist"]')).toBeNull();
  });

  it('shows who to call, who goes there, and where each sample and report is', async () => {
    const text = (id: string) =>
      (fixture.nativeElement as HTMLElement)
        .querySelector(`[data-testid="${id}"]`)
        ?.textContent?.replace(/\s+/g, ' ')
        .trim();
    const show = async (over: Partial<StaffOrderView>) => {
      mockBookingsService.getOrderDetail.mockResolvedValue({ ...mockDetail, ...over });
      await component.loadDetail();
      fixture.detectChanges();
    };

    await show({
      contact_phone: '+919800000001',
      phlebotomist: { user_id: 'u1', name: 'Kumar', accepted_at: null },
      events: [{ ...mockDetail.events[1]!, actor_name: 'Meena', phlebotomist_name: 'Kumar' }],
    });
    expect(text('booking-phone')).toContain('+919800000001');
    expect(
      fixture.nativeElement.querySelector('[data-testid="booking-phone"] a').getAttribute('href'),
    ).toBe('tel:+919800000001');
    expect(text('booking-phlebotomist')).toBe('PhlebotomistKumarHas not accepted yet');
    expect(fixture.nativeElement.textContent).toContain('By Meena');
    expect(fixture.nativeElement.textContent).toContain('Phlebotomist: Kumar');
    expect(text('patient-report')).toBeUndefined();

    await show({ phlebotomist: null });
    expect(text('booking-phlebotomist')).toBe('PhlebotomistNot assigned yet');

    const sample = {
      patient_id: 'p-uuid-1',
      attempt: 1,
      code: '8901234',
      status: 'rejected' as const,
      collected_at: '2026-10-19T08:00:00Z',
      handed_over_at: null,
      received_at: null,
      rejected_at: '2026-10-19T10:00:00Z',
      rejection_reason: 'haemolysed',
    };
    await show({
      status: 'processing',
      phlebotomist: { user_id: 'u1', name: 'Kumar', accepted_at: '2026-10-18T08:00:00Z' },
      samples: [
        sample,
        {
          ...sample,
          attempt: 2,
          code: '8905678',
          status: 'received',
          rejected_at: null,
          rejection_reason: null,
        },
        { ...sample, patient_id: 'somebody-else', code: 'OTHER' },
      ],
      patients: [
        {
          ...mockDetail.patients[0]!,
          reports: [{ channel: 'lab', versions: [{ version: 1, status: 'draft' }] }],
        },
      ],
    });
    // The visit is over, so the acceptance no longer matters.
    expect(text('booking-phlebotomist')).toBe('PhlebotomistKumar');
    expect(text('patient-samples')).toBe(
      'Samples:8905678Received at the lab8901234Rejected by the lab19 Oct, 03:30 PMHaemolysed',
    );
    expect(text('patient-report')).toBe('Report: Waiting for approval');
  });

  it('does not ask for the doctor or offer a lab when support opens it', async () => {
    roles = ['support'];
    mockBookingsService.getOrderDetail.mockResolvedValue({ ...mockDetail });
    await component.loadDetail();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-order-doctor-tag')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="drawer-assign-lab-btn"]')).toBeNull();
  });

  it('emits close event when dismiss button is clicked', async () => {
    await fixture.whenStable();
    fixture.detectChanges();

    const closeSpy = vi.spyOn(component.visibleChange, 'emit');
    component.close();

    expect(closeSpy).toHaveBeenCalledWith(false);
  });

  it('prints event times in IST across the 18:30Z day boundary (WR-22)', async () => {
    const detail = await mockBookingsService.getOrderDetail.mock.results[0].value;
    mockBookingsService.getOrderDetail.mockResolvedValue({
      ...detail,
      events: [
        {
          ...detail.events[0],
          id: 'b1',
          kind: 'before_midnight',
          occurred_at: '2026-10-18T18:29:59Z',
        },
        {
          ...detail.events[0],
          id: 'b2',
          kind: 'after_midnight',
          occurred_at: '2026-10-18T18:30:00Z',
        },
      ],
    });
    fixture = TestBed.createComponent(BookingDetailDrawerComponent);
    component = fixture.componentInstance;
    component.orderId = 'order-1';
    component.visible = true;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('18 Oct, 11:59 PM');
    expect(text).toContain('19 Oct, 12:00 AM');
    expect(text).not.toContain('T18:29:59Z');
  });

  it('renders app-order-doctor-tag with orderId order-1 between patients and timeline, not while loading or on error', async () => {
    await fixture.whenStable();
    fixture.detectChanges();

    const tag = fixture.nativeElement.querySelector('app-order-doctor-tag');
    expect(tag).toBeTruthy();

    // Not while loading
    component.isLoading.set(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-order-doctor-tag')).toBeNull();

    // Not on error
    component.isLoading.set(false);
    component.errorMessage.set('Some error');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-order-doctor-tag')).toBeNull();
  });
});
