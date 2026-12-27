import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { AssignPhlebotomistModalComponent } from './assign-phlebotomist-modal.component';
import { DispatchTodayComponent, getIstTodayString } from './dispatch-today.component';
import { DispatchService, DispatchTodayResult } from './dispatch.service';

describe('DispatchTodayComponent', () => {
  let fixture: ComponentFixture<DispatchTodayComponent>;
  let component: DispatchTodayComponent;
  let mockDispatchService: any;

  const mockTodayData: DispatchTodayResult = {
    kind: 'dispatch_today',
    date: '2026-10-20',
    unassigned: [
      {
        order_id: '11111111-1111-4111-8111-111111111111',
        booking_ref: 'FL-2026-1001',
        status: 'confirmed',
        payment_status: 'pending',
        total_paise: 75000,
        slot_starts_at: '2026-10-20T02:30:00Z', // 08:00 IST
        slot_ends_at: '2026-10-20T03:30:00Z', // 09:00 IST
        address: {
          house: 'No 45',
          street: '12th Main',
          area: 'Koramangala',
          landmark: 'Near Park',
          pincode: '560034',
          access_notes: null,
        },
        patients: [{ first_name: 'Ananya', patient_code: 'PT-01' }],
        assignee: null,
        needs_phlebotomist: true,
        is_late: false,
        attempt: 1,
        accepted_at: null,
      },
    ],
    late: [
      {
        order_id: '22222222-2222-4222-8222-222222222222',
        booking_ref: 'FL-2026-1002',
        status: 'phlebotomist_assigned',
        payment_status: 'pending',
        total_paise: 95000,
        slot_starts_at: '2026-10-20T01:30:00Z', // 07:00 IST
        slot_ends_at: '2026-10-20T02:30:00Z', // 08:00 IST
        address: {
          house: 'Flat 302',
          street: 'Outer Ring Rd',
          area: 'HSR Layout',
          landmark: null,
          pincode: '560102',
          access_notes: null,
        },
        patients: [{ first_name: 'Vikram', patient_code: 'PT-02' }],
        assignee: {
          member_id: 'mem-99',
          user_id: 'usr-99',
          display_name: 'Ramesh Phlebo',
          status: 'active',
          roles: ['phlebotomist'],
        },
        needs_phlebotomist: false,
        is_late: true,
        attempt: 1,
        accepted_at: '2026-10-20T01:35:00Z',
      },
    ],
    unreceived: [],
    phlebotomists: [
      {
        member_id: 'mem-99',
        user_id: 'usr-99',
        display_name: 'Ramesh Phlebo',
        status: 'active',
        roles: ['phlebotomist'],
      },
      {
        member_id: 'mem-100',
        user_id: 'usr-100',
        display_name: 'Suresh Phlebo',
        status: 'active',
        roles: ['phlebotomist'],
      },
    ],
    counts: {
      unassigned: 1,
      late: 1,
      unreceived: 0,
    },
  };

  beforeEach(async () => {
    mockDispatchService = {
      getTodayMetrics: vi.fn().mockResolvedValue(mockTodayData),
      getPhlebotomistsRoster: vi.fn().mockResolvedValue({
        kind: 'dispatch_phlebotomists',
        date: '2026-10-20',
        phlebotomists: [
          {
            member: {
              member_id: 'mem-99',
              user_id: 'usr-99',
              display_name: 'Ramesh Phlebo',
              status: 'active',
              roles: ['phlebotomist'],
            },
            is_available: true,
            active_workload: 1,
          },
        ],
      }),
      assignPhlebotomist: vi.fn().mockResolvedValue({
        kind: 'event_recorded',
        order_id: '11111111-1111-4111-8111-111111111111',
        event_id: 'evt-1',
        status_after: 'phlebotomist_assigned',
      }),
    };

    await TestBed.configureTestingModule({
      imports: [DispatchTodayComponent],
      providers: [provideRouter([]), { provide: DispatchService, useValue: mockDispatchService }],
    }).compileComponents();

    fixture = TestBed.createComponent(DispatchTodayComponent);
    component = fixture.componentInstance;
    await component.loadToday();
    fixture.detectChanges();
  });

  it('renders operational metric cards with correct counts', () => {
    const el = fixture.nativeElement as HTMLElement;
    const unassignedCount = el.querySelector('[data-testid="unassigned-metric-count"]');
    const lateCount = el.querySelector('[data-testid="late-metric-count"]');
    const unreceivedCount = el.querySelector('[data-testid="unreceived-metric-count"]');
    const phlebosCount = el.querySelector('[data-testid="phlebos-metric-count"]');

    expect(unassignedCount?.textContent?.trim()).toBe('1');
    expect(lateCount?.textContent?.trim()).toBe('1');
    expect(unreceivedCount?.textContent?.trim()).toBe('0');
    expect(phlebosCount?.textContent?.trim()).toBe('2');
  });

  it('counts who is on duty now, and says when a start or end of duty waits for the office', async () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="duty-requests-banner"]')).toBeNull();

    mockDispatchService.getTodayMetrics.mockResolvedValue({
      ...mockTodayData,
      counts: { ...mockTodayData.counts, on_duty: 0, duty_requests: 2 },
    });
    await component.loadToday();
    fixture.detectChanges();
    const tile = el.querySelector('[data-testid="phlebos-metric-count"]')!.closest('a')!;
    expect(tile.textContent?.replace(/\s+/g, ' ').trim()).toBe('Phlebotomists On Duty 0 of 2');
    const banner = el.querySelector('[data-testid="duty-requests-banner"]')!;
    expect(banner.textContent).toContain('starts or ends of duty wait');
    expect(banner.querySelector('a')?.getAttribute('href')).toBe('/phlebotomists/work');
  });

  it('says when somebody has more money to hand in than the limit', async () => {
    const el = fixture.nativeElement as HTMLElement;
    const banner = () => el.querySelector('[data-testid="cash-limit-banner"]');
    for (const [over_cash_limit, words] of [
      [undefined, null],
      [0, null],
      [1, '1 person has more money to hand in than the limit.'],
      [3, '3 people have more money to hand in than the limit.'],
    ] as const) {
      mockDispatchService.getTodayMetrics.mockResolvedValue({
        ...mockTodayData,
        counts: { ...mockTodayData.counts, over_cash_limit },
      });
      await component.loadToday();
      fixture.detectChanges();
      if (words) expect(banner()?.textContent?.replace(/\s+/g, ' ')).toContain(words);
      else expect(banner()).toBeNull();
    }
    expect(banner()!.querySelector('a')!.getAttribute('href')).toBe('/phlebotomists/work');
  });

  it('displays booking_ref, patient first name, area, and display_name without UUIDs', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('FL-2026-1001');
    expect(el.textContent).toContain('Ananya');
    expect(el.textContent).toContain('Koramangala');
    expect(el.textContent).not.toContain('11111111-1111-4111-8111-111111111111');

    // Switch to late tab
    component.activeTab.set('late');
    fixture.detectChanges();
    expect(el.textContent).toContain('FL-2026-1002');
    expect(el.textContent).toContain('Vikram');
    expect(el.textContent).toContain('HSR Layout');
    expect(el.textContent).toContain('Ramesh Phlebo');
    expect(el.textContent).not.toContain('22222222-2222-4222-8222-222222222222');
    expect(el.textContent).not.toContain('usr-99');
  });

  it('opens assignment modal when clicking assign button', async () => {
    const assignBtn = fixture.nativeElement.querySelector(
      '[data-testid="assign-visit-btn"]',
    ) as HTMLButtonElement;
    expect(assignBtn).toBeTruthy();
    assignBtn.click();
    fixture.detectChanges();

    expect(component.assignModalVisible()).toBe(true);
    expect(component.assigningVisit()?.booking_ref).toBe('FL-2026-1001');
  });

  it('hides the assign button for a visit that is already collected', () => {
    const base = component.todayData()!.unassigned[0]!;
    expect(component.canAssign({ ...base, status: 'confirmed' })).toBe(true);
    expect(component.canAssign({ ...base, status: 'arrived' })).toBe(true);
    expect(component.canAssign({ ...base, status: 'collected' })).toBe(false);
    expect(component.canAssign({ ...base, status: 'received_by_lab' })).toBe(false);
  });

  describe('work left by earlier days and bookings waiting for a new date (audit H5, H7)', () => {
    const el = () => fixture.nativeElement as HTMLElement;
    const query = <T extends HTMLElement>(id: string) =>
      el().querySelector<T>(`[data-testid="${id}"]`);

    beforeEach(async () => {
      const base = mockTodayData.unassigned[0]!;
      mockDispatchService.getTodayMetrics.mockResolvedValue({
        ...mockTodayData,
        late: [
          {
            ...mockTodayData.late[0]!,
            status: 'on_the_way',
            slot_starts_at: '2026-10-18T01:30:00Z',
          },
        ],
        needs_new_date: [
          {
            ...base,
            booking_ref: 'FL-2026-0900',
            status: 'recollection_required',
            slot_starts_at: '2026-10-17T02:30:00Z',
          },
        ],
        counts: { ...mockTodayData.counts, needs_new_date: 1 },
      });
      await component.loadToday();
      fixture.detectChanges();
    });

    it('lists them with their own day, a link to the booking, and New collection', () => {
      expect(query('needs-new-date-metric-count')?.textContent?.trim()).toBe('1');
      expect(query('dispatch-other-day')).toBeNull();
      query<HTMLButtonElement>('tab-needs-new-date')!.click();
      fixture.detectChanges();
      expect(query('dispatch-other-day')?.textContent).toContain('Oct 17, 2026');
      expect(query<HTMLAnchorElement>('dispatch-booking-link')?.getAttribute('href')).toBe(
        '/bookings?date=2026-10-17&search=FL-2026-0900',
      );
      expect(query('assign-visit-btn')).toBeNull();
      const change = query<HTMLButtonElement>('dispatch-change-slot-btn')!;
      expect(change.textContent?.trim()).toBe('New collection');
      change.click();
      expect(component.changeSlotVisible()).toBe(true);
      expect(component.changeSlotBooking()).toMatchObject({
        booking_ref: 'FL-2026-0900',
        pincode: '560034',
      });
    });

    it('records a late visit that never ended as not collected, then shows where to book the new one', async () => {
      component.activeTab.set('late');
      fixture.detectChanges();
      expect(query('dispatch-change-slot-btn')).toBeNull();
      query<HTMLButtonElement>('dispatch-not-collected-btn')!.click();
      expect(component.notCollectedVisible()).toBe(true);
      expect(component.notCollectedVisit()?.booking_ref).toBe('FL-2026-1002');
      await component.onNotCollected();
      expect(component.activeTab()).toBe('needs_new_date');
    });
  });

  it('reloads after the assign window, and says when it only gave a new time', async () => {
    const assignWindow = fixture.debugElement.query(By.directive(AssignPhlebotomistModalComponent))
      .componentInstance as AssignPhlebotomistModalComponent;
    mockDispatchService.getTodayMetrics.mockClear();
    assignWindow.slotChanged.emit(
      'FL-2026-1001 is now booked for tomorrow. Assign a phlebotomist.',
    );
    await fixture.whenStable();
    fixture.detectChanges();
    expect(mockDispatchService.getTodayMetrics).toHaveBeenCalledTimes(1);
    const text = () => (fixture.nativeElement as HTMLElement).textContent;
    expect(text()).toContain('FL-2026-1001 is now booked for tomorrow. Assign a phlebotomist.');

    assignWindow.assigned.emit();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(mockDispatchService.getTodayMetrics).toHaveBeenCalledTimes(2);
    expect(text()).not.toContain('Assign a phlebotomist.');
  });

  describe('IST date boundary logic (Asia/Kolkata)', () => {
    it('computes 2026-10-20 at 18:29 UTC (23:59 IST)', () => {
      const d = new Date('2026-10-20T18:29:00Z');
      expect(getIstTodayString(d)).toBe('2026-10-20');
    });

    it('computes 2026-10-21 at 18:30 UTC (00:00 IST next day)', () => {
      const d = new Date('2026-10-20T18:30:00Z');
      expect(getIstTodayString(d)).toBe('2026-10-21');
    });
  });

  it('lists not-received orders on inactive labs and allows moving them to another lab (F4)', async () => {
    mockDispatchService.getTodayMetrics.mockResolvedValueOnce({
      ...mockTodayData,
      inactive_lab_orders: [
        {
          ...mockTodayData.unassigned[0]!,
          order_id: '33333333-3333-4333-8333-333333333333',
          booking_ref: 'FL-2026-9999',
          status: 'collected',
          assigned_lab: {
            id: 'lab-old',
            code: 'old_lab',
            name: 'Old Partner Lab',
            kind: 'partner',
            active: false,
          },
        },
      ],
      counts: { ...mockTodayData.counts, inactive_lab: 1 },
    });

    await component.loadToday();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="inactive-lab-dispatch-banner"]')?.textContent).toContain(
      '1 not-received order(s) are currently assigned to an inactive lab',
    );
    (el.querySelector('[data-testid="tab-inactive-lab"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(el.textContent).toContain('FL-2026-9999');
    expect(el.textContent).toContain('Old Partner Lab (Inactive)');
    const moveBtn = el.querySelector(
      '[data-testid="dispatch-assign-lab-btn"]',
    ) as HTMLButtonElement;
    expect(moveBtn.textContent?.trim()).toBe('Move Lab');
    moveBtn.click();
    fixture.detectChanges();
    expect(component.assignLabModalVisible()).toBe(true);
    expect(component.assigningLabOrderId()).toBe('33333333-3333-4333-8333-333333333333');
  });

  describe("tomorrow's visits", () => {
    const query = <T extends HTMLElement>(id: string) =>
      (fixture.nativeElement as HTMLElement).querySelector<T>(`[data-testid="${id}"]`);
    const tomorrowVisit = (accepted_at: string | null, assigned = true) => ({
      ...(assigned ? mockTodayData.late[0]! : mockTodayData.unassigned[0]!),
      order_id: `33333333-3333-4333-8333-33333333333${assigned ? (accepted_at ? 1 : 2) : 3}`,
      booking_ref: assigned ? (accepted_at ? 'FL-2026-2001' : 'FL-2026-2002') : 'FL-2026-2003',
      slot_starts_at: '2026-10-21T02:30:00Z',
      slot_ends_at: '2026-10-21T03:30:00Z',
      is_late: false,
      accepted_at,
    });

    beforeEach(async () => {
      mockDispatchService.getTodayMetrics.mockResolvedValue({
        ...mockTodayData,
        tomorrow_date: '2026-10-21',
        tomorrow: [
          tomorrowVisit('2026-10-20T10:00:00Z'),
          tomorrowVisit(null),
          tomorrowVisit(null, false),
        ],
        counts: { ...mockTodayData.counts, tomorrow: 3, tomorrow_unassigned: 1 },
      });
      await component.loadToday();
      fixture.detectChanges();
    });

    it('counts them, and says how many have no phlebotomist', () => {
      expect(query('tomorrow-metric-count')?.textContent?.trim()).toBe('3');
      expect(query('tomorrow-unassigned')?.textContent?.trim()).toBe('1 without a phlebotomist');
    });

    it('lists them with whether the phlebotomist accepted', () => {
      query('tab-tomorrow')!.click();
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      expect(el.textContent).toContain('FL-2026-2001');
      expect(el.textContent).toContain('FL-2026-2003');
      expect(
        [...el.querySelectorAll('[data-testid="dispatch-accepted"]')].map((x) =>
          x.textContent?.trim(),
        ),
      ).toEqual(['Accepted', 'Not accepted yet']);
    });

    it('stays hidden while the server does not send them', async () => {
      mockDispatchService.getTodayMetrics.mockResolvedValue(mockTodayData);
      await component.loadToday();
      fixture.detectChanges();
      expect(query('tab-tomorrow')).toBeNull();
      expect(query('tomorrow-metric-count')).toBeNull();
    });
  });
});
