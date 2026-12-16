import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AssignLabModalComponent } from './assign-lab-modal.component';
import {
  BookingsService,
  type OrderLabAssignmentOptionsResult,
} from '../../services/bookings.service';

describe('AssignLabModalComponent', () => {
  let fixture: ComponentFixture<AssignLabModalComponent>;
  let component: AssignLabModalComponent;
  let mockBookingsService: {
    getLabAssignmentOptions: ReturnType<typeof vi.fn>;
    assignOrderLab: ReturnType<typeof vi.fn>;
  };

  const baseOptions: OrderLabAssignmentOptionsResult = {
    kind: 'order_lab_assignment_options',
    order_id: 'ord-1',
    booking_ref: 'FL-2099-100001',
    attempt: 1,
    can_assign: true,
    lock_reason: null,
    pricing_ist_date: '2026-12-14',
    current_lab: { id: 'lab-own', code: 'forum_labs', name: 'Forum Labs', kind: 'own' },
    history: [],
    labs: [
      {
        lab: { id: 'lab-own', code: 'forum_labs', name: 'Forum Labs', kind: 'own' },
        is_current: true,
        eligible: true,
        estimated_total_paise: null,
        missing_tests: [],
      },
      {
        lab: { id: 'lab-a', code: 'metro_diag', name: 'Metro Diagnostics', kind: 'partner' },
        is_current: false,
        eligible: true,
        estimated_total_paise: 45000,
        missing_tests: [],
      },
      {
        lab: { id: 'lab-b', code: 'city_labs', name: 'City Labs', kind: 'partner' },
        is_current: false,
        eligible: false,
        estimated_total_paise: null,
        missing_tests: [
          {
            catalog_item_id: 'tst-hba1c',
            code: 'HBA1C',
            name: 'HbA1c',
            reason: 'missing',
            parent_package_name: 'Wellness Package',
          },
        ],
      },
    ],
  };

  beforeEach(async () => {
    mockBookingsService = {
      getLabAssignmentOptions: vi.fn().mockResolvedValue(baseOptions),
      assignOrderLab: vi.fn().mockResolvedValue({
        kind: 'order_lab_assigned',
        order_id: 'ord-1',
        attempt: 1,
        changed: true,
        assigned_lab: {
          id: 'lab-a',
          code: 'metro_diag',
          name: 'Metro Diagnostics',
          kind: 'partner',
        },
        assignment: null,
        estimated_total_paise: 45000,
      }),
    };

    await TestBed.configureTestingModule({
      imports: [AssignLabModalComponent],
      providers: [{ provide: BookingsService, useValue: mockBookingsService }],
    }).compileComponents();

    fixture = TestBed.createComponent(AssignLabModalComponent);
    component = fixture.componentInstance;
  });

  async function openModal() {
    fixture.componentRef.setInput('orderId', 'ord-1');
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('loads options on open and lists missing test details on ineligible partner labs', async () => {
    await openModal();

    expect(mockBookingsService.getLabAssignmentOptions).toHaveBeenCalledWith('ord-1');
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Metro Diagnostics');
    expect(el.textContent).toContain('₹450');
    const missingEl = el.querySelector('[data-testid="lab-option-missing-tests"]');
    expect(missingEl?.textContent).toContain('HbA1c in Wellness Package (missing)');

    const radios = el.querySelectorAll<HTMLInputElement>('input[type="radio"]');
    expect(radios[0]!.disabled).toBe(false);
    expect(radios[1]!.disabled).toBe(false);
    expect(radios[2]!.disabled).toBe(true);
  });

  it('assigns initial partner lab without requiring a reason and emits assigned', async () => {
    await openModal();
    const emitted: unknown[] = [];
    component.assigned.subscribe((lab) => emitted.push(lab));

    component.selectedLabId.set('lab-a');
    fixture.detectChanges();

    await component.submit();
    expect(mockBookingsService.assignOrderLab).toHaveBeenCalledWith('ord-1', { lab_id: 'lab-a' });
    expect(emitted).toHaveLength(1);
    expect(component.visible).toBe(false);
  });

  it('requires a reason when history already exists and order is moved to another lab', async () => {
    mockBookingsService.getLabAssignmentOptions.mockResolvedValueOnce({
      ...baseOptions,
      current_lab: { id: 'lab-a', code: 'metro_diag', name: 'Metro Diagnostics', kind: 'partner' },
      labs: baseOptions.labs.map((l) => ({
        ...l,
        is_current: l.lab.id === 'lab-a',
      })),
      history: [
        {
          id: 'h-1',
          attempt: 1,
          lab: { id: 'lab-a', code: 'metro_diag', name: 'Metro Diagnostics', kind: 'partner' },
          reason: null,
          assigned_by: 'u-1',
          assigned_by_name: 'Dispatch',
          assigned_at: '2026-12-14T04:00:00.000Z',
        },
      ],
    });

    await openModal();
    component.selectedLabId.set('lab-own');
    fixture.detectChanges();

    await component.submit();
    expect(mockBookingsService.assignOrderLab).not.toHaveBeenCalled();
    expect(component.submitError()).toContain('at least 3 characters');

    component.reasonInput.set('Reassigned back in-house');
    await component.submit();
    expect(mockBookingsService.assignOrderLab).toHaveBeenCalledWith('ord-1', {
      lab_id: 'lab-own',
      reason: 'Reassigned back in-house',
    });
  });

  it('shows lock banner and hides save action when sample tube is already received', async () => {
    mockBookingsService.getLabAssignmentOptions.mockResolvedValueOnce({
      ...baseOptions,
      can_assign: false,
      lock_reason: 'tube_received',
    });

    await openModal();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="lab-assignment-locked-banner"]')?.textContent).toContain(
      'Sample tube already received',
    );
    expect(el.querySelector('[data-testid="confirm-assign-lab-btn"]')).toBeNull();
  });

  it('shows the customer pincode, lab places, distances and one Nearest badge without pre-selecting it', async () => {
    const withPlaces: OrderLabAssignmentOptionsResult = {
      ...baseOptions,
      collection: { pincode: '500062', area: 'ECIL' },
      labs: [
        {
          ...baseOptions.labs[1]!,
          city: 'Hyderabad',
          pincode: '500064',
          distance_km: 1.4,
          distance_basis: 'pincode',
          recommended: true,
        },
        {
          ...baseOptions.labs[0]!,
          city: 'Hyderabad',
          pincode: null,
          distance_km: 8.2,
          distance_basis: 'exact',
          recommended: false,
        },
        {
          ...baseOptions.labs[2]!,
          city: null,
          pincode: '500062',
          distance_km: null,
          distance_basis: 'same_pincode',
          recommended: false,
        },
      ],
    };
    mockBookingsService.getLabAssignmentOptions.mockResolvedValue(withPlaces);
    await openModal();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="assign-lab-customer-place"]')?.textContent).toContain(
      'ECIL, 500062',
    );
    const places = Array.from(el.querySelectorAll('[data-testid="lab-option-place"]')).map((n) =>
      (n.textContent ?? '').replace(/\s+/g, ' ').trim(),
    );
    expect(places).toEqual([
      'Hyderabad, 500064 · ≈ 1.4 km (by pincode)',
      'Hyderabad · ≈ 8.2 km',
      '500062 · Same pincode',
    ]);
    const badges = el.querySelectorAll('[data-testid="lab-option-nearest"]');
    expect(badges).toHaveLength(1);
    expect(badges[0]!.closest('label')?.textContent).toContain('Metro Diagnostics');
    // The current lab stays selected; the suggestion is never picked for the admin.
    expect(component.selectedLabId()).toBe('lab-own');
    expect(el.querySelector('[data-testid="assign-lab-no-locations"]')).toBeNull();
  });

  it('asks to add lab locations when no lab has one', async () => {
    await openModal();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="assign-lab-no-locations"]')?.textContent).toContain(
      'Add a pincode or map location to your labs',
    );
    expect(el.querySelectorAll('[data-testid="lab-option-place"]')[0]?.textContent).toContain(
      'Location not set',
    );
    expect(el.querySelector('[data-testid="lab-option-nearest"]')).toBeNull();
  });
});
