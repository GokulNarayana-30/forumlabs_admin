import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ApiClientError } from '../../../core/api/api-client.service';
import { CouponsListComponent } from './coupons-list.component';
import { CouponsService, StaffCouponSummaryDto } from './coupons.service';

describe('CouponsListComponent', () => {
  let component: CouponsListComponent;
  let fixture: ComponentFixture<CouponsListComponent>;
  let mockCouponsService: {
    listCoupons: ReturnType<typeof vi.fn>;
    pauseCoupon: ReturnType<typeof vi.fn>;
    resumeCoupon: ReturnType<typeof vi.fn>;
    endCoupon: ReturnType<typeof vi.fn>;
    getCatalog: ReturnType<typeof vi.fn>;
  };

  const catalog = {
    categories: [{ id: 'cat-heart', name: 'Heart' }],
    items: [
      { id: 't-lipid', name: 'Lipid profile', kind: 'test', category_ids: ['cat-heart'] },
      { id: 't-cbc', name: 'CBC', kind: 'test', category_ids: [] },
    ],
  };

  const mockCoupons: StaffCouponSummaryDto[] = [
    {
      id: 'cpn-1',
      code: 'WELCOME100',
      title: 'First Order Discount',
      description: 'Flat Rs 100 off on your first order',
      kind: 'flat',
      value: 10000,
      max_discount_paise: null,
      min_amount_paise: 50000,
      valid_from: '2026-01-01T00:00:00.000Z',
      valid_until: '2099-12-31T18:29:59.000Z',
      applies_all: true,
      applies_item_ids: [],
      applies_category_ids: [],
      per_user_limit: 1,
      total_redemption_limit: 500,
      active: true,
      position: 0,
      redemption_count: 45,
    },
    {
      id: 'cpn-2',
      code: 'HEALTH20',
      title: 'Monsoon 20% Off',
      description: 'Get 20% off all tests',
      kind: 'percent',
      value: 20,
      max_discount_paise: 50000,
      min_amount_paise: 0,
      valid_from: '2026-06-01T00:00:00.000Z',
      valid_until: '2099-07-31T18:29:59.000Z',
      applies_all: true,
      applies_item_ids: [],
      applies_category_ids: [],
      per_user_limit: null,
      total_redemption_limit: null,
      active: false,
      position: 1,
      redemption_count: 120,
    },
  ];

  beforeEach(async () => {
    mockCouponsService = {
      listCoupons: vi.fn().mockReturnValue(of({ coupons: mockCoupons })),
      pauseCoupon: vi.fn(),
      resumeCoupon: vi.fn(),
      endCoupon: vi.fn(),
      getCatalog: vi.fn().mockReturnValue(of(catalog)),
    };

    await TestBed.configureTestingModule({
      imports: [CouponsListComponent],
      providers: [provideRouter([]), { provide: CouponsService, useValue: mockCouponsService }],
    }).compileComponents();

    fixture = TestBed.createComponent(CouponsListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('loads coupons and displays formatted discounts and codes', () => {
    expect(mockCouponsService.listCoupons).toHaveBeenCalled();
    const rows = fixture.nativeElement.querySelectorAll('[data-testid="coupon-row"]');
    expect(rows.length).toBe(2);

    expect(fixture.nativeElement.textContent).toContain('WELCOME100');
    expect(fixture.nativeElement.textContent).toContain('₹100 OFF');
    expect(fixture.nativeElement.textContent).toContain('Min ₹500');

    expect(fixture.nativeElement.textContent).toContain('HEALTH20');
    expect(fixture.nativeElement.textContent).toContain('20% OFF (up to ₹500)');
  });

  it('triggers search and filters coupons', () => {
    component.searchQuery.set('WELCOME');
    fixture.detectChanges();

    const rows = fixture.nativeElement.querySelectorAll('[data-testid="coupon-row"]');
    expect(rows.length).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('WELCOME100');
    expect(fixture.nativeElement.textContent).not.toContain('HEALTH20');
  });

  it('toggles pause on active coupon', () => {
    mockCouponsService.pauseCoupon.mockReturnValue(of({ ...mockCoupons[0], active: false }));
    component.toggleActive(mockCoupons[0]);
    expect(mockCouponsService.pauseCoupon).toHaveBeenCalledWith('cpn-1');
  });

  it('displays confirmation before calling endCoupon', () => {
    mockCouponsService.endCoupon.mockReturnValue(
      of({ ...mockCoupons[0], valid_until: '2026-10-21T00:00:00.000Z' }),
    );

    // Request end opens confirmation dialog
    component.promptEndCoupon(mockCoupons[0]);
    expect(component.couponToEnd()).toBe(mockCoupons[0]);

    // Confirm end executes service call
    component.confirmEndCoupon();
    expect(mockCouponsService.endCoupon).toHaveBeenCalledWith('cpn-1');
    expect(component.couponToEnd()).toBeNull();
  });
  it('renders precise paise and Indian grouping in discounts, caps and minimums', () => {
    component.coupons.set([
      { ...mockCoupons[0], value: 50, min_amount_paise: 10050 },
      { ...mockCoupons[1], max_discount_paise: 125000000 },
    ]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('₹0.50 OFF');
    expect(fixture.nativeElement.textContent).toContain('Min ₹100.50');
    expect(fixture.nativeElement.textContent).toContain('20% OFF (up to ₹12,50,000)');
  });

  it('shows a 409 load error and retries instead of displaying an empty list', () => {
    component.coupons.set([]);
    mockCouponsService.listCoupons.mockReturnValue(
      throwError(() => new ApiClientError(409, 'failed', 'API 409')),
    );
    component.loadCoupons();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="load-error"]').textContent).toContain(
      'API 409',
    );
    expect(fixture.nativeElement.textContent).not.toContain('No coupons found');
    mockCouponsService.listCoupons.mockReturnValue(of({ coupons: mockCoupons }));
    fixture.nativeElement.querySelector('[data-testid="load-error"] button').click();
    fixture.detectChanges();
    expect(mockCouponsService.listCoupons).toHaveBeenCalledTimes(3);
    expect(fixture.nativeElement.querySelector('[data-testid="load-error"]')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('[data-testid="coupon-row"]').length).toBe(2);
  });
  it('retains rows on a 409 action error and retries the failed pause', () => {
    mockCouponsService.pauseCoupon.mockReturnValue(
      throwError(() => new ApiClientError(409, 'failed', 'API 409')),
    );
    component.toggleActive(mockCoupons[0]);
    fixture.detectChanges();
    expect(component.coupons()).toEqual(mockCoupons);
    expect(fixture.nativeElement.querySelectorAll('[data-testid="coupon-row"]').length).toBe(2);
    expect(
      fixture.nativeElement.querySelector('[data-testid="action-error"]').textContent,
    ).toContain('API 409');
    mockCouponsService.pauseCoupon.mockReturnValue(of({ ...mockCoupons[0], active: false }));
    fixture.nativeElement.querySelector('[data-testid="action-error"] button').click();
    fixture.detectChanges();
    expect(mockCouponsService.pauseCoupon.mock.calls).toEqual([
      [mockCoupons[0].id],
      [mockCoupons[0].id],
    ]);
    expect(component.coupons()[0].active).toBe(false);
    expect(fixture.nativeElement.querySelector('[data-testid="action-error"]')).toBeNull();
  });

  it('shows a 422 load error and retries instead of displaying an empty list', () => {
    component.coupons.set([]);
    mockCouponsService.listCoupons.mockReturnValue(
      throwError(() => new ApiClientError(422, 'failed', 'API 422')),
    );
    component.loadCoupons();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="load-error"]').textContent).toContain(
      'API 422',
    );
    expect(fixture.nativeElement.textContent).not.toContain('No coupons found');
    mockCouponsService.listCoupons.mockReturnValue(of({ coupons: mockCoupons }));
    fixture.nativeElement.querySelector('[data-testid="load-error"] button').click();
    fixture.detectChanges();
    expect(mockCouponsService.listCoupons).toHaveBeenCalledTimes(3);
    expect(fixture.nativeElement.querySelector('[data-testid="load-error"]')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('[data-testid="coupon-row"]').length).toBe(2);
  });
  it('retains rows on a 422 action error and retries the failed pause', () => {
    mockCouponsService.pauseCoupon.mockReturnValue(
      throwError(() => new ApiClientError(422, 'failed', 'API 422')),
    );
    component.toggleActive(mockCoupons[0]);
    fixture.detectChanges();
    expect(component.coupons()).toEqual(mockCoupons);
    expect(fixture.nativeElement.querySelectorAll('[data-testid="coupon-row"]').length).toBe(2);
    expect(
      fixture.nativeElement.querySelector('[data-testid="action-error"]').textContent,
    ).toContain('API 422');
    mockCouponsService.pauseCoupon.mockReturnValue(of({ ...mockCoupons[0], active: false }));
    fixture.nativeElement.querySelector('[data-testid="action-error"] button').click();
    fixture.detectChanges();
    expect(mockCouponsService.pauseCoupon.mock.calls).toEqual([
      [mockCoupons[0].id],
      [mockCoupons[0].id],
    ]);
    expect(component.coupons()[0].active).toBe(false);
    expect(fixture.nativeElement.querySelector('[data-testid="action-error"]')).toBeNull();
  });

  it('shows a 503 load error and retries instead of displaying an empty list', () => {
    component.coupons.set([]);
    mockCouponsService.listCoupons.mockReturnValue(
      throwError(() => new ApiClientError(503, 'failed', 'API 503')),
    );
    component.loadCoupons();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="load-error"]').textContent).toContain(
      'Marketing is temporarily unavailable. Try again shortly.',
    );
    expect(fixture.nativeElement.textContent).not.toContain('No coupons found');
    mockCouponsService.listCoupons.mockReturnValue(of({ coupons: mockCoupons }));
    fixture.nativeElement.querySelector('[data-testid="load-error"] button').click();
    fixture.detectChanges();
    expect(mockCouponsService.listCoupons).toHaveBeenCalledTimes(3);
    expect(fixture.nativeElement.querySelector('[data-testid="load-error"]')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('[data-testid="coupon-row"]').length).toBe(2);
  });
  it('retains rows on a 503 action error and retries the failed pause', () => {
    mockCouponsService.pauseCoupon.mockReturnValue(
      throwError(() => new ApiClientError(503, 'failed', 'API 503')),
    );
    component.toggleActive(mockCoupons[0]);
    fixture.detectChanges();
    expect(component.coupons()).toEqual(mockCoupons);
    expect(fixture.nativeElement.querySelectorAll('[data-testid="coupon-row"]').length).toBe(2);
    expect(
      fixture.nativeElement.querySelector('[data-testid="action-error"]').textContent,
    ).toContain('Marketing is temporarily unavailable. Try again shortly.');
    mockCouponsService.pauseCoupon.mockReturnValue(of({ ...mockCoupons[0], active: false }));
    fixture.nativeElement.querySelector('[data-testid="action-error"] button').click();
    fixture.detectChanges();
    expect(mockCouponsService.pauseCoupon.mock.calls).toEqual([
      [mockCoupons[0].id],
      [mockCoupons[0].id],
    ]);
    expect(component.coupons()[0].active).toBe(false);
    expect(fixture.nativeElement.querySelector('[data-testid="action-error"]')).toBeNull();
  });

  it('keeps existing rows when reloading fails', () => {
    mockCouponsService.listCoupons.mockReturnValue(throwError(() => new Error('offline')));
    component.loadCoupons();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('[data-testid="coupon-row"]').length).toBe(2);
    expect(fixture.nativeElement.querySelector('[data-testid="load-error"]')).not.toBeNull();
  });
  it('retries a failed resume with the same id', () => {
    mockCouponsService.resumeCoupon.mockReturnValue(
      throwError(() => new ApiClientError(422, 'invalid', 'Cannot resume')),
    );
    component.toggleActive(mockCoupons[1]);
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('[data-testid="action-error"]').textContent,
    ).toContain('Cannot resume');
    mockCouponsService.resumeCoupon.mockReturnValue(of({ ...mockCoupons[1], active: true }));
    fixture.nativeElement.querySelector('[data-testid="action-error"] button').click();
    fixture.detectChanges();
    expect(mockCouponsService.resumeCoupon.mock.calls).toEqual([
      [mockCoupons[1].id],
      [mockCoupons[1].id],
    ]);
    expect(component.coupons()[1].active).toBe(true);
  });

  it('retains rows and confirmation on failed end, then retries the same coupon', () => {
    mockCouponsService.endCoupon.mockReturnValue(
      throwError(() => new ApiClientError(409, 'conflict', 'Cannot end')),
    );
    component.promptEndCoupon(mockCoupons[0]);
    component.confirmEndCoupon();
    fixture.detectChanges();
    expect(component.coupons()).toEqual(mockCoupons);
    expect(component.couponToEnd()).toBe(mockCoupons[0]);
    expect(
      fixture.nativeElement.querySelector('[data-testid="action-error"]').textContent,
    ).toContain('Cannot end');
    mockCouponsService.endCoupon.mockReturnValue(
      of({ ...mockCoupons[0], valid_until: '2026-10-21T00:00:00Z' }),
    );
    component.cancelEndCoupon();
    fixture.detectChanges();
    fixture.nativeElement.querySelector('[data-testid="action-error"] button').click();
    fixture.detectChanges();
    expect(mockCouponsService.endCoupon.mock.calls).toEqual([['cpn-1'], ['cpn-1']]);
    expect(component.couponToEnd()).toBeNull();
    expect(component.coupons()[0].valid_until).toBe('2026-10-21T00:00:00Z');
  });

  describe('what a row says and offers', () => {
    const PAST = '2026-06-30T18:29:59.000Z';
    const LATER = '2099-01-01T04:30:00.000Z';
    const show = (...coupons: Partial<StaffCouponSummaryDto>[]) => {
      mockCouponsService.listCoupons.mockReturnValue(
        of({ coupons: coupons.map((c, i) => ({ ...mockCoupons[0], id: `c-${i}`, ...c })) }),
      );
      component.loadCoupons();
      fixture.detectChanges();
    };
    const rows = (): HTMLElement[] => [
      ...fixture.nativeElement.querySelectorAll('[data-testid="coupon-row"]'),
    ];
    const buttons = (row: HTMLElement) =>
      [...row.querySelectorAll('button')].map((b) => b.textContent!.trim());
    const press = (root: HTMLElement, label: string) => {
      [...root.querySelectorAll('button')].find((b) => b.textContent!.trim() === label)!.click();
      fixture.detectChanges();
    };

    it.each<[string, Partial<StaffCouponSummaryDto>, string[]]>([
      ['Active', {}, ['Edit', 'Pause', 'End']],
      ['Starts later', { valid_from: LATER }, ['Edit', 'Pause', 'End']],
      ['Paused', { active: false }, ['Edit', 'Resume', 'End']],
      ['Used up', { redemption_count: 500 }, ['Edit', 'Pause', 'End']],
      ['Ended', { valid_until: PAST }, ['Edit']],
      ['Ended', { valid_until: PAST, active: false }, ['Edit']],
    ])('%s: only the buttons that work then', (label, coupon, expected) => {
      show(coupon);
      expect(rows()[0].querySelector('ui-tag')!.textContent!.trim()).toBe(label);
      expect(buttons(rows()[0])).toEqual(expected);
    });

    it('puts ended coupons last when the list loads, and leaves a row in its place when it ends', () => {
      show({ code: 'OLD', valid_until: PAST }, { code: 'FIRST' }, { code: 'SECOND' });
      const codes = () => rows().map((r) => r.querySelector('td')!.textContent!.trim());
      expect(codes()).toEqual(['FIRST', 'SECOND', 'OLD']);

      mockCouponsService.endCoupon.mockReturnValue(
        of({ ...component.coupons()[0], active: false, valid_until: PAST }),
      );
      press(rows()[0], 'End');
      press(fixture.nativeElement.querySelector('[role="dialog"]'), 'End coupon');
      expect(codes()).toEqual(['FIRST', 'SECOND', 'OLD']);
      expect(buttons(rows()[0])).toEqual(['Edit']);
      expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();
    });

    it('filters by the state a row shows: an ended coupon is not among the paused ones', () => {
      show(
        { code: 'STOPPED', active: false, valid_until: PAST },
        { code: 'RESTING', active: false },
        { code: 'RUNNING' },
      );
      const options = [...fixture.nativeElement.querySelectorAll('option')].map((o) =>
        o.textContent!.trim(),
      );
      expect(options).toEqual(['All', 'Active', 'Starts later', 'Paused', 'Used up', 'Ended']);
      const left = (state: string) => {
        component.statusFilter.set(state);
        return component.filteredCoupons().map((c) => c.code);
      };
      expect(left('paused')).toEqual(['RESTING']);
      expect(left('ended')).toEqual(['STOPPED']);
      expect(left('active')).toEqual(['RUNNING']);
      expect(left('all').length).toBe(3);
    });

    it('says how often, until when, and for what', () => {
      show(
        { redemption_count: 45, valid_from: null },
        { per_user_limit: null, total_redemption_limit: null, valid_from: null, valid_until: null },
        { applies_all: false, applies_category_ids: ['cat-heart'], applies_item_ids: ['t-cbc'] },
      );
      expect(rows()[0].textContent).toContain('45 of 500 used');
      expect(rows()[0].textContent).toContain('1 per customer');
      expect(rows()[0].textContent).toContain('Until 31 Dec 2099');
      expect(rows()[0].textContent).toContain('All tests and packages');
      expect(rows()[1].textContent).toContain('45 used');
      expect(rows()[1].textContent).toContain('No limit per customer');
      expect(rows()[1].textContent).toContain('Always valid');
      expect(rows()[2].textContent).toContain('Heart and CBC');
    });

    it('warns about a coupon that nobody can use, but not about an ended one', () => {
      const gone = { applies_all: false, applies_item_ids: ['pkg-old'] };
      show(gone, { ...gone, valid_until: PAST });
      expect(rows()[0].textContent).toContain('Nobody can use it');
      expect(rows()[1].textContent).not.toContain('Nobody can use it');
    });

    it('works without the names when the tests cannot be loaded', () => {
      mockCouponsService.getCatalog.mockReturnValue(throwError(() => new Error('offline')));
      component.catalog.set(null);
      component.ngOnInit();
      show({ applies_all: false, applies_item_ids: ['pkg-old'] });
      expect(rows()[0].textContent).toContain('Some tests only');
      expect(rows()[0].textContent).not.toContain('Nobody can use it');
      expect(fixture.nativeElement.querySelector('[data-testid="load-error"]')).toBeNull();
    });

    it('says what to do when a coupon ended between loading the list and Resume', () => {
      show({ code: 'LATE', active: false });
      mockCouponsService.resumeCoupon.mockReturnValue(
        throwError(
          () =>
            new ApiClientError(422, 'validation_failed', 'A field is not valid.', {
              fields: [{ path: 'valid_until' }],
            }),
        ),
      );
      press(rows()[0], 'Resume');
      expect(
        fixture.nativeElement.querySelector('[data-testid="action-error"]').textContent,
      ).toContain('LATE has ended. To use it again, edit it and give it a later end date.');
    });

    it('shows a failed End inside its window, and a new window starts clean', () => {
      show({ code: 'ONE' }, { code: 'TWO' });
      mockCouponsService.endCoupon.mockReturnValue(
        throwError(() => new ApiClientError(409, 'conflict', 'Cannot end')),
      );
      press(rows()[0], 'End');
      const dialog = () => fixture.nativeElement.querySelector('[role="dialog"]') as HTMLElement;
      expect(dialog().textContent).toContain('ONE');
      press(dialog(), 'End coupon');
      expect(dialog().textContent).toContain('Cannot end');
      expect(fixture.nativeElement.querySelectorAll('[data-testid="action-error"]').length).toBe(1);
      press(dialog(), 'Cancel');
      press(rows()[1], 'End');
      expect(dialog().textContent).toContain('TWO');
      expect(dialog().textContent).not.toContain('Cannot end');
    });
  });
});
