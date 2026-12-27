import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, ActivatedRoute, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ApiClientError } from '../../../core/api/api-client.service';
import { CouponEditorComponent, rupeesToPaise, paiseToRupees } from './coupon-editor.component';
import { CouponsService, StaffCouponDetailDto } from './coupons.service';

describe('CouponEditorComponent & Currency Helpers', () => {
  describe('rupeesToPaise and paiseToRupees', () => {
    it('correctly converts decimal rupee strings to integer paise', () => {
      expect(rupeesToPaise('10.01')).toBe(1001);
      expect(rupeesToPaise('0.1')).toBe(10);
      expect(rupeesToPaise('100')).toBe(10000);
      expect(rupeesToPaise('0')).toBe(0);
      expect(rupeesToPaise('21474836.47')).toBe(2147483647);
    });

    it('takes well written commas, Indian or not', () => {
      expect(rupeesToPaise('1,000')).toBe(100000);
      expect(rupeesToPaise(' 1,500.50 ')).toBe(150050);
      expect(rupeesToPaise('1,00,000')).toBe(10000000);
    });

    it.each(['1.001', '-50', '1e5', '99999999999', '21474836.48', '1,5', '1,00', ',500', 'free'])(
      'rejects %s',
      (input) => {
        expect(() => rupeesToPaise(input)).toThrow();
      },
    );

    it('converts integer paise back to display rupee string', () => {
      expect(paiseToRupees(1001)).toBe('10.01');
      expect(paiseToRupees(10000)).toBe('100');
      expect(paiseToRupees(10)).toBe('0.10');
      expect(paiseToRupees(null)).toBe('');
    });
  });

  describe('Component', () => {
    let component: CouponEditorComponent;
    let fixture: ComponentFixture<CouponEditorComponent>;
    let service: {
      getCoupon: ReturnType<typeof vi.fn>;
      createCoupon: ReturnType<typeof vi.fn>;
      updateCoupon: ReturnType<typeof vi.fn>;
      getCatalog: ReturnType<typeof vi.fn>;
    };
    let router: Router;
    let routeId: string | null;

    const stored: StaffCouponDetailDto = {
      id: 'cpn-test-1',
      code: 'ORIGINAL100',
      title: 'Original Title',
      description: 'Original Description',
      kind: 'flat',
      value: 10000,
      max_discount_paise: null,
      min_amount_paise: 50000,
      valid_from: null,
      valid_until: '2099-06-30T18:29:59.000Z',
      applies_all: true,
      applies_item_ids: [],
      applies_category_ids: [],
      per_user_limit: 1,
      total_redemption_limit: 500,
      active: true,
      position: 0,
      redemption_count: 5,
      created_at: '2026-05-01T00:00:00.000Z',
      updated_at: '2026-05-01T00:00:00.000Z',
      updated_by: 'user-1',
    };
    const catalog = {
      categories: [
        { id: 'cat-heart', name: 'Heart' },
        { id: 'cat-kidney', name: 'Kidney' },
      ],
      items: [
        { id: 't-lipid', name: 'Lipid profile', kind: 'test', category_ids: ['cat-heart'] },
        { id: 't-cbc', name: 'CBC', kind: 'test', category_ids: [] },
      ],
    };

    const page = () => fixture.nativeElement as HTMLElement;
    const text = (testId: string) =>
      page().querySelector(`[data-testid="${testId}"]`)?.textContent?.replace(/\s+/g, ' ').trim();
    const box = (id: string) => page().querySelector<HTMLInputElement>(`#${id}`)!;

    const type = (id: string, value: string) => {
      box(id).value = value;
      box(id).dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const pick = (group: string, second: boolean) => {
      page().querySelectorAll<HTMLInputElement>(`input[name="${group}"]`)[Number(second)].click();
      fixture.detectChanges();
    };

    /** Opens the page: empty for a new coupon, or with a stored one. */
    async function open(coupon: Partial<StaffCouponDetailDto> | null = null) {
      routeId = coupon && stored.id;
      service.getCoupon.mockReturnValue(of({ ...stored, ...coupon }));
      fixture = TestBed.createComponent(CouponEditorComponent);
      component = fixture.componentInstance;
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    }

    /** A new coupon that only misses what the test is about. */
    async function openFilled(patch: Partial<CouponEditorComponent['form']> = {}) {
      await open();
      Object.assign(component.form, {
        code: 'NEWYEAR50',
        title: 'New Year',
        description: 'Rs 50 off',
        value: '50',
        ...patch,
      });
    }

    function save(): unknown {
      component.saveCoupon();
      fixture.detectChanges();
      return (component.couponId ? service.updateCoupon : service.createCoupon).mock.lastCall?.at(
        -1,
      );
    }

    beforeEach(async () => {
      service = {
        getCoupon: vi.fn(),
        createCoupon: vi.fn().mockReturnValue(of(stored)),
        updateCoupon: vi.fn().mockReturnValue(of(stored)),
        getCatalog: vi.fn().mockReturnValue(of(catalog)),
      };
      await TestBed.configureTestingModule({
        imports: [CouponEditorComponent],
        providers: [
          provideRouter([]),
          { provide: CouponsService, useValue: service },
          {
            provide: ActivatedRoute,
            useValue: { snapshot: { paramMap: { get: () => routeId } } },
          },
        ],
      }).compileComponents();
      router = TestBed.inject(Router);
      vi.spyOn(router, 'navigate').mockResolvedValue(true);
    });

    it('normalizes coupon code to uppercase and alphanumeric', async () => {
      await open();
      component.form.code = 'monsoon_50!';
      component.onCodeInput();
      expect(component.form.code).toBe('MONSOON50');
    });

    it('creates a coupon with only the needed fields and goes back to the list', async () => {
      await openFilled();
      expect(save()).toEqual({
        code: 'NEWYEAR50',
        title: 'New Year',
        description: 'Rs 50 off',
        kind: 'flat',
        value: 5000,
        maxDiscountPaise: null,
        minAmountPaise: 0,
        validFrom: null,
        validUntil: null,
        appliesAll: true,
        appliesItemIds: [],
        appliesCategoryIds: [],
        perUserLimit: 1,
        totalRedemptionLimit: null,
      });
      expect(router.navigate).toHaveBeenCalledWith(['..'], { relativeTo: expect.anything() });
    });

    it('keeps everything that was not touched, and does not send the pause', async () => {
      await open({
        valid_from: '2026-11-01T10:00:42.123Z',
        valid_until: '2099-11-02T10:00:59.000Z',
        applies_all: false,
        applies_item_ids: ['pkg-old', 't-cbc'],
        applies_category_ids: ['cat-heart'],
        active: false,
      });
      const body = save();
      expect(body).toEqual({
        title: 'Original Title',
        description: 'Original Description',
        kind: 'flat',
        value: 10000,
        maxDiscountPaise: null,
        minAmountPaise: 50000,
        validFrom: '2026-11-01T10:00:42.123Z',
        validUntil: '2099-11-02T10:00:59.000Z',
        appliesAll: false,
        appliesItemIds: ['pkg-old', 't-cbc'],
        appliesCategoryIds: ['cat-heart'],
        perUserLimit: 1,
        totalRedemptionLimit: 500,
      });
    });

    describe('dates', () => {
      it('a day without a time counts as the whole day', async () => {
        await openFilled({ from_day: '2099-01-10', until_day: '2099-01-31' });
        expect(save()).toMatchObject({
          validFrom: '2099-01-10T00:00:00+05:30',
          validUntil: '2099-01-31T23:59:59+05:30',
        });
      });

      it('shows stored times as Indian time and sends a changed one with its offset', async () => {
        await open({
          valid_from: '2026-11-01T10:00:42.123Z',
          valid_until: '2099-12-31T18:29:59.000Z',
        });
        expect(component.form).toMatchObject({
          from_day: '2026-11-01',
          from_time: '15:30',
          until_day: '2099-12-31',
          until_time: '',
        });
        component.form.from_time = '16:00';
        expect(save()).toMatchObject({
          validFrom: '2026-11-01T16:00:00+05:30',
          validUntil: '2099-12-31T18:29:59.000Z',
        });
      });

      it('an emptied last day means no end', async () => {
        await open({});
        component.form.until_day = '';
        expect(save()).toMatchObject({ validUntil: null });
      });

      it.each([
        [{ from_time: '10:00' }, 'Start time: choose the first day too.'],
        [{ until_time: '10:00' }, 'End time: choose the last day too.'],
        [
          { from_day: '2099-02-01', until_day: '2099-01-31' },
          'Last day: the coupon must end after it starts.',
        ],
        [{ until_day: '2026-01-31' }, 'Last day: this time has already passed.'],
      ])('refuses %j', async (dates, problem) => {
        await openFilled(dates);
        expect(save()).toBeUndefined();
        expect(text('save-error')).toBe(problem);
      });

      it('refuses a half-typed day: the browser gives it as empty, which would mean no end', async () => {
        await openFilled();
        Object.defineProperty(box('coupon-until-day'), 'validity', { value: { badInput: true } });
        expect(save()).toBeUndefined();
        expect(text('save-error')).toBe('Last day: finish it or clear it.');
      });

      it('a new last day for an ended coupon is the whole day, not the minute it was ended', async () => {
        await open({ valid_until: '2026-12-27T03:57:12.345Z', active: false });
        expect(component.form.until_time).toBe('09:27');
        type('coupon-until-day', '2099-12-31');
        expect(save()).toMatchObject({ validUntil: '2099-12-31T23:59:59+05:30' });
      });

      it('a new last day for a running coupon keeps its time', async () => {
        await open({ valid_until: '2099-06-30T04:30:00.000Z' });
        type('coupon-until-day', '2099-12-31');
        expect(save()).toMatchObject({ validUntil: '2099-12-31T10:00:00+05:30' });
      });

      it('lets staff correct the text of an ended coupon without a new end', async () => {
        await open({ valid_until: '2026-06-30T18:29:59.000Z' });
        component.form.title = 'Corrected';
        expect(save()).toMatchObject({
          title: 'Corrected',
          validUntil: '2026-06-30T18:29:59.000Z',
        });
      });
    });

    describe('numbers', () => {
      it.each(['100.9', '20oops', '1e2', '0', '101', '-2', ''])(
        'rejects the whole invalid percent %s and never previews a truncated discount',
        async (input) => {
          await openFilled({ kind: 'percent', value: input });
          expect(save()).toBeUndefined();
          const problem = 'Discount percent: enter a whole number from 1 to 100.';
          expect(text('preview-discount')).toBe(problem);
          expect(text('save-error')).toBe(problem);
        },
      );

      it.each(['1', '20', '100'])('previews and sends the same percent %s', async (input) => {
        await openFilled({ kind: 'percent', value: input, max_discount: '1,500' });
        expect(save()).toMatchObject({
          kind: 'percent',
          value: Number(input),
          maxDiscountPaise: 150000,
        });
        expect(text('preview-discount')).toBe(`${input}% OFF (up to ₹1,500)`);
      });

      it('an empty limit means no limit, and commas are fine', async () => {
        await openFilled({ per_user_limit: '', total_limit: '1,000' });
        expect(save()).toMatchObject({ perUserLimit: null, totalRedemptionLimit: 1000 });
      });

      it.each([
        [{ value: '0' }, 'Discount amount: enter the rupees to take off.'],
        [{ value: 'free' }, 'Discount amount: enter rupees, for example 500 or 1,500.50.'],
        [{ min_amount: '1.234' }, 'Min order: enter rupees, for example 500 or 1,500.50.'],
        [
          { kind: 'percent' as const, value: '10', max_discount: '0' },
          'Max discount: enter more than 0, or leave it empty for no maximum.',
        ],
        [
          { per_user_limit: '0' },
          'Uses per customer: enter a whole number from 1, or leave it empty for no limit.',
        ],
        [
          { total_limit: '1.5' },
          'Uses in all: enter a whole number from 1, or leave it empty for no limit.',
        ],
      ])('names the field for %j', async (patch, problem) => {
        await openFilled(patch);
        expect(save()).toBeUndefined();
        expect(text('save-error')).toBe(problem);
      });
    });

    describe('what it covers', () => {
      it('needs at least one choice when it is not for all', async () => {
        await openFilled({ applies_all: false });
        expect(save()).toBeUndefined();
        expect(text('save-error')).toContain('choose at least one test, package or category');
      });

      it('sends a ticked category together with the tests, and neither when it is for all', async () => {
        await openFilled({ item_ids: ['t-cbc'] });
        pick('applies_all', true);
        page().querySelector<HTMLInputElement>('app-coupon-scope input[type="checkbox"]')!.click();
        expect(save()).toMatchObject({
          appliesAll: false,
          appliesItemIds: ['t-cbc'],
          appliesCategoryIds: ['cat-heart'],
        });
        pick('applies_all', false);
        expect(save()).toMatchObject({
          appliesAll: true,
          appliesItemIds: [],
          appliesCategoryIds: [],
        });
      });

      it('warns when nothing chosen is sold, and says when the names could not be loaded', async () => {
        await open({ applies_all: false, applies_item_ids: ['pkg-old'] });
        expect(text('nobody')).toContain('Nobody can use this coupon');
        service.getCatalog.mockReturnValue(throwError(() => new Error('offline')));
        component.catalog.set(null);
        component.loadCatalog();
        fixture.detectChanges();
        expect(text('nobody')).toBeUndefined();
        expect(page().textContent).toContain('The tests could not be loaded.');
      });
    });

    describe('what will change', () => {
      it('shows old and new in plain words, and only names a changed text', async () => {
        await open({});
        expect(text('changes')).toContain('Nothing yet.');
        type('coupon-value', '150');
        type('coupon-until-day', '2099-07-31');
        type('coupon-total', '');
        type('coupon-title', 'Confidential Patient Special');
        type('coupon-description', 'Secret promo text');
        pick('applies_all', true);
        expect(text('changes')).toContain('choose at least one test');
        page().querySelector<HTMLInputElement>('app-coupon-scope input[type="checkbox"]')!.click();
        fixture.detectChanges();
        const rows = [...page().querySelectorAll('[data-testid="changes"] > div')];
        expect(rows.map((row) => [...row.children].map((c) => c.textContent!.trim()))).toEqual([
          ['Title', 'New text'],
          ['Description', 'New text'],
          ['Discount', '₹100 OFF', '₹150 OFF'],
          ['Valid', 'Until 30 Jun 2099', 'Until 31 Jul 2099'],
          ['Covers', 'All tests and packages', 'Heart'],
          ['Uses in all', '500', 'No limit'],
        ]);
        expect(page().innerHTML).not.toContain('Confidential Patient Special');
        expect(page().innerHTML).not.toContain('Secret promo text');
      });

      it('names the problem instead of a wrong preview', async () => {
        await open({ min_amount_paise: 100000 });
        expect(page().textContent).toContain('Min order ₹1,000');
        type('coupon-value', '1.234');
        expect(text('changes')).toContain('Discount amount: enter rupees');
      });
    });

    it.each<[string, Partial<StaffCouponDetailDto>, string | undefined]>([
      ['running', {}, undefined],
      ['paused', { active: false }, 'press Resume in the list'],
      ['used up', { redemption_count: 500 }, 'raise "Uses in all"'],
      ['past its end', { valid_until: '2026-06-30T18:29:59.000Z' }, 'later end date and save.'],
      [
        'ended by staff',
        { valid_until: '2026-06-30T18:29:59.000Z', active: false },
        'later end date, save, then press Resume in the list.',
      ],
    ])('a coupon that is %s says what to do', async (_state, coupon, note) => {
      await open(coupon);
      if (note) expect(text('state-note')).toContain(note);
      else expect(text('state-note')).toBeUndefined();
    });

    it('shows no form when the coupon cannot be loaded, and tries again', async () => {
      await open({});
      service.getCoupon.mockReturnValue(throwError(() => new Error('offline')));
      component.loadCoupon(stored.id);
      fixture.detectChanges();
      expect(text('load-error')).toContain('The coupon could not be loaded.');
      expect(box('coupon-code')).toBeNull();
      expect(page().textContent).not.toContain('Update Coupon');
      service.getCoupon.mockReturnValue(of(stored));
      page().querySelector<HTMLButtonElement>('[data-testid="load-error"] button')!.click();
      fixture.detectChanges();
      expect(box('coupon-code')).not.toBeNull();
    });

    it.each([
      [
        new ApiClientError(422, 'validation_failed', 'A field is not valid.', {
          fields: [{ path: 'applies_item_ids' }, { path: 'valid_until' }],
        }),
        'The server did not accept: Tests and packages, Last day.',
      ],
      [
        new ApiClientError(409, 'coupon_code_exists', 'A coupon with this code already exists.'),
        'A coupon with this code already exists.',
      ],
      [new Error('offline'), 'The coupon could not be saved.'],
    ])('keeps the form and says what the server refused (%s)', async (error, message) => {
      await openFilled();
      service.createCoupon.mockReturnValue(throwError(() => error));
      save();
      expect(text('save-error')).toBe(message);
      expect(component.saving()).toBe(false);
      expect(router.navigate).not.toHaveBeenCalled();
    });

    it('gives every box a label', async () => {
      await open();
      pick('kind', true);
      pick('applies_all', true);
      const boxes = [...page().querySelectorAll<HTMLInputElement>('input, textarea')];
      // 16 of the page and 3 of the picker.
      expect(boxes.length).toBe(19);
      expect(boxes.filter((b) => !b.labels?.length).map((b) => b.id || b.name)).toEqual([]);
    });
  });
});
