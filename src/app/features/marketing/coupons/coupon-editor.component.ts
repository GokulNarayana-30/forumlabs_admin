import { Component, ElementRef, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { UiButtonComponent } from '../../../shared/ui/ui-button.component';
import { formatInr } from '../inr';
import { instantToIstInput } from '../ist-datetime';
import { marketingErrorMessage, refusedFields } from '../marketing-errors';
import { CouponScopeComponent } from './coupon-scope.component';
import {
  couponCovers,
  couponDates,
  couponDiscount,
  couponState,
  coversNothing,
} from './coupon-state';
import {
  CouponCatalog,
  CouponsService,
  StaffCouponDetailDto,
  StaffCouponSummaryDto,
  UpdateCouponDto,
} from './coupons.service';

/** Takes out the commas of a well written number ("1,500", "1,00,000"); anything else stays as typed. */
function withoutCommas(text: string): string {
  const typed = text.trim();
  return /^\d{1,3}(,\d{2,3})*,\d{3}(\.\d*)?$/.test(typed) ? typed.replaceAll(',', '') : typed;
}

export function rupeesToPaise(input: string): number {
  const text = withoutCommas(input);
  if (!text) return 0;
  // Reject exponent, NaN, negative, or more than two decimal places
  if (!/^\d+(\.\d{1,2})?$/.test(text)) throw new Error('Not an amount in rupees');
  const [whole, fraction = ''] = text.split('.');
  const paise = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (paise > MAX_INT) throw new Error('More than the server can keep');
  return paise;
}

export function paiseToRupees(paise: number | null | undefined): string {
  if (paise == null) return '';
  const whole = Math.floor(paise / 100);
  const frac = paise % 100;
  if (frac === 0) return whole.toString();
  return `${whole}.${frac.toString().padStart(2, '0')}`;
}

/** The largest amount in paise, and the largest count, that the server keeps. */
const MAX_INT = 2147483647;
const DAY_STARTS = '00:00:00';
const DAY_ENDS = '23:59:59';

/** What each field is called on this page, by the server's name for it. */
const LABELS: Record<string, string> = {
  code: 'Coupon code',
  title: 'Title',
  description: 'Description',
  value: 'Discount',
  max_discount_paise: 'Max discount',
  min_amount_paise: 'Min order',
  valid_from: 'First day',
  valid_until: 'Last day',
  applies_all: 'What it covers',
  applies_item_ids: 'Tests and packages',
  applies_category_ids: 'Categories',
  per_user_limit: 'Uses per customer',
  total_redemption_limit: 'Uses in all',
};

export interface CouponFormState {
  code: string;
  title: string;
  description: string;
  kind: 'flat' | 'percent';
  /** Rupees for a flat coupon, a whole percent for the other kind. */
  value: string;
  max_discount: string;
  min_amount: string;
  /** Empty means no limit. */
  per_user_limit: string;
  total_limit: string;
  /** IST. An empty time means the start of the first day and the end of the last day. */
  from_day: string;
  from_time: string;
  until_day: string;
  until_time: string;
  applies_all: boolean;
  item_ids: string[];
  category_ids: string[];
}

/** What an editor can change, in the server's own shape, so that old and new are easy to compare. */
type CouponValues = Omit<StaffCouponSummaryDto, 'id' | 'active' | 'position' | 'redemption_count'>;

/** A stored time as a day and a time box. The time stays empty when it is the start (or the end) of the day. */
function toBoxes(instant: string | null, wholeDay: string): { day: string; time: string } {
  const [day, time = ''] = instantToIstInput(instant).split('T');
  return { day, time: wholeDay.startsWith(time) ? '' : time };
}

@Component({
  selector: 'app-coupon-editor',
  standalone: true,
  imports: [RouterModule, FormsModule, UiButtonComponent, CouponScopeComponent],
  templateUrl: './coupon-editor.component.html',
})
export class CouponEditorComponent implements OnInit {
  private readonly couponsService = inject(CouponsService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly page = inject<ElementRef<HTMLElement>>(ElementRef);

  couponId: string | null = null;
  readonly existingCoupon = signal<StaffCouponDetailDto | null>(null);
  readonly catalog = signal<CouponCatalog | null>(null);

  readonly loading = signal<boolean>(false);
  readonly loadFailed = signal<boolean>(false);
  readonly catalogFailed = signal<boolean>(false);
  readonly saving = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);

  form: CouponFormState = {
    code: '',
    title: '',
    description: '',
    kind: 'flat',
    value: '',
    max_discount: '',
    min_amount: '',
    per_user_limit: '1',
    total_limit: '',
    from_day: '',
    from_time: '',
    until_day: '',
    until_time: '',
    applies_all: true,
    item_ids: [],
    category_ids: [],
  };

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (id && id !== 'new') {
      this.couponId = id;
      this.loadCoupon(id);
    }
    this.loadCatalog();
  }

  loadCatalog(): void {
    this.catalogFailed.set(false);
    this.couponsService.getCatalog().subscribe({
      next: (catalog) => this.catalog.set(catalog),
      error: () => this.catalogFailed.set(true),
    });
  }

  loadCoupon(id: string): void {
    this.loadFailed.set(false);
    this.loading.set(true);
    this.couponsService.getCoupon(id).subscribe({
      next: (coupon) => {
        this.existingCoupon.set(coupon);
        const from = toBoxes(coupon.valid_from, DAY_STARTS);
        const until = toBoxes(coupon.valid_until, DAY_ENDS);
        this.form = {
          code: coupon.code,
          title: coupon.title,
          description: coupon.description,
          kind: coupon.kind,
          value: coupon.kind === 'flat' ? paiseToRupees(coupon.value) : String(coupon.value),
          max_discount: paiseToRupees(coupon.max_discount_paise),
          min_amount: coupon.min_amount_paise ? paiseToRupees(coupon.min_amount_paise) : '',
          per_user_limit: String(coupon.per_user_limit ?? ''),
          total_limit: String(coupon.total_redemption_limit ?? ''),
          from_day: from.day,
          from_time: from.time,
          until_day: until.day,
          until_time: until.time,
          applies_all: coupon.applies_all,
          item_ids: coupon.applies_item_ids,
          category_ids: coupon.applies_category_ids,
        };
        this.loading.set(false);
      },
      error: () => {
        this.loadFailed.set(true);
        this.loading.set(false);
      },
    });
  }

  onCodeInput(): void {
    this.form.code = this.form.code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  /** An ended coupon shows the minute somebody ended it. A new last day means that whole day. */
  onLastDay(): void {
    const stored = this.existingCoupon();
    if (stored && couponState(stored) === 'ended') this.form.until_time = '';
  }

  /** The coupon as it would be saved, or the first thing to put right. */
  check(): { values?: CouponValues; problem?: string } {
    try {
      return { values: this.read() };
    } catch (error) {
      return { problem: (error as Error).message };
    }
  }

  /** The discount and the minimum in words, each with what is still wrong with it instead. */
  preview(): { discount: string; minimum: string } {
    const say = (words: () => string) => {
      try {
        return words();
      } catch (error) {
        return (error as Error).message;
      }
    };
    return {
      discount: say(() => couponDiscount(this.readDiscount())),
      minimum: say(() => {
        const paise = this.readAmount('Min order', this.form.min_amount);
        return paise ? `Min order ${formatInr(paise)}` : 'No minimum order';
      }),
    };
  }

  private read(): CouponValues {
    const f = this.form;
    if (!/^[A-Z0-9]{3,32}$/.test(f.code)) {
      throw new Error('Coupon code: 3 to 32 capital letters and numbers.');
    }
    if (!f.title.trim()) throw new Error('Title is required.');
    if (!f.description.trim()) throw new Error('Description is required.');

    const stored = this.existingCoupon();
    if (f.from_time && !f.from_day) throw new Error('Start time: choose the first day too.');
    if (f.until_time && !f.until_day) throw new Error('End time: choose the last day too.');
    const from = this.readDate(f.from_day, f.from_time, DAY_STARTS, stored?.valid_from);
    const until = this.readDate(f.until_day, f.until_time, DAY_ENDS, stored?.valid_until);
    if (from && until && Date.parse(from) >= Date.parse(until)) {
      throw new Error('Last day: the coupon must end after it starts.');
    }
    // An old end may stay as it is, for example to correct the text of an ended coupon.
    if (until && until !== stored?.valid_until && Date.parse(until) <= Date.now()) {
      throw new Error('Last day: this time has already passed.');
    }
    if (!f.applies_all && f.item_ids.length + f.category_ids.length === 0) {
      throw new Error('What it covers: choose at least one test, package or category.');
    }

    return {
      code: f.code,
      title: f.title.trim(),
      description: f.description.trim(),
      ...this.readDiscount(),
      min_amount_paise: this.readAmount('Min order', f.min_amount),
      valid_from: from,
      valid_until: until,
      applies_all: f.applies_all,
      applies_item_ids: f.applies_all ? [] : f.item_ids,
      applies_category_ids: f.applies_all ? [] : f.category_ids,
      per_user_limit: this.readLimit('Uses per customer', f.per_user_limit),
      total_redemption_limit: this.readLimit('Uses in all', f.total_limit),
    };
  }

  private readDiscount(): Pick<CouponValues, 'kind' | 'value' | 'max_discount_paise'> {
    const { kind, value, max_discount } = this.form;
    if (kind === 'flat') {
      const paise = this.readAmount('Discount amount', value);
      if (paise === 0) throw new Error('Discount amount: enter the rupees to take off.');
      return { kind, value: paise, max_discount_paise: null };
    }
    const percent = /^\d+$/.test(value.trim()) ? Number(value) : 0;
    if (percent < 1 || percent > 100) {
      throw new Error('Discount percent: enter a whole number from 1 to 100.');
    }
    const cap = this.readAmount('Max discount', max_discount);
    if (max_discount.trim() && cap === 0) {
      throw new Error('Max discount: enter more than 0, or leave it empty for no maximum.');
    }
    return { kind, value: percent, max_discount_paise: cap || null };
  }

  private readAmount(label: string, text: string): number {
    try {
      return rupeesToPaise(text);
    } catch {
      throw new Error(`${label}: enter rupees, for example 500 or 1,500.50.`);
    }
  }

  private readLimit(label: string, text: string): number | null {
    const typed = withoutCommas(text);
    if (!typed) return null;
    const count = /^\d+$/.test(typed) ? Number(typed) : 0;
    if (count < 1 || count > MAX_INT) {
      throw new Error(`${label}: enter a whole number from 1, or leave it empty for no limit.`);
    }
    return count;
  }

  /** A date nobody touched goes back exactly as it is stored, with its seconds. */
  private readDate(
    day: string,
    time: string,
    wholeDay: string,
    stored: string | null = null,
  ): string | null {
    if (!day) return null;
    const shown = toBoxes(stored, wholeDay);
    if (stored && day === shown.day && time === shown.time) return stored;
    return `${day}T${time ? `${time}:00` : wholeDay}+05:30`;
  }

  /** What Save would change, in the words of this page. Texts are named only, as in the audit log. */
  changes(next: CouponValues): { label: string; from?: string; to?: string }[] {
    const old = this.existingCoupon();
    if (!old) return [];
    const row = (label: string, say: (coupon: CouponValues) => string) => ({
      label,
      from: say(old),
      to: say(next),
    });
    const limit = (count: number | null) => (count === null ? 'No limit' : String(count));
    return [
      ...(old.title === next.title ? [] : [{ label: 'Title' }]),
      ...(old.description === next.description ? [] : [{ label: 'Description' }]),
      ...[
        row('Discount', couponDiscount),
        row('Min order', (c) => (c.min_amount_paise ? formatInr(c.min_amount_paise) : 'None')),
        row('Valid', (c) => couponDates(c.valid_from, c.valid_until)),
        row('Covers', (c) => couponCovers(c, this.catalog(), Infinity)),
        row('Uses per customer', (c) => limit(c.per_user_limit)),
        row('Uses in all', (c) => limit(c.total_redemption_limit)),
      ].filter(({ from, to }) => from !== to),
    ];
  }

  /** Why customers cannot use the stored coupon now, and what to do about it. */
  stateNote(): string | null {
    const coupon = this.existingCoupon();
    if (!coupon) return null;
    switch (couponState(coupon)) {
      case 'ended':
        return coupon.active
          ? 'This coupon has ended. To use it again, give it a later end date and save.'
          : 'This coupon has ended. To use it again, give it a later end date, save, then press Resume in the list.';
      case 'paused':
        return 'This coupon is paused. Saving does not start it again: press Resume in the list.';
      case 'used_up':
        return 'All its uses are taken. To let more customers use it, raise "Uses in all".';
      default:
        return null;
    }
  }

  nobodyCanUseIt(): boolean {
    const f = this.form;
    if (f.item_ids.length + f.category_ids.length === 0) return false;
    return coversNothing(
      {
        applies_all: f.applies_all,
        applies_item_ids: f.item_ids,
        applies_category_ids: f.category_ids,
      },
      this.catalog(),
    );
  }

  saveCoupon(): void {
    this.errorMessage.set(null);
    const { values, problem } = this.check();
    const wrong = this.halfTyped() ?? problem;
    if (wrong || !values) {
      this.errorMessage.set(wrong ?? null);
      return;
    }

    // Not `active`: a save must not undo a pause that somebody else has just made.
    const body = {
      title: values.title,
      description: values.description,
      kind: values.kind,
      value: values.value,
      maxDiscountPaise: values.max_discount_paise,
      minAmountPaise: values.min_amount_paise,
      validFrom: values.valid_from,
      validUntil: values.valid_until,
      appliesAll: values.applies_all,
      appliesItemIds: values.applies_item_ids,
      appliesCategoryIds: values.applies_category_ids,
      perUserLimit: values.per_user_limit,
      totalRedemptionLimit: values.total_redemption_limit,
    } satisfies UpdateCouponDto;

    this.saving.set(true);
    const request = this.couponId
      ? this.couponsService.updateCoupon(this.couponId, body)
      : this.couponsService.createCoupon({ code: values.code, ...body });
    request.subscribe({
      next: () => {
        this.saving.set(false);
        this.backToList();
      },
      error: (err) => {
        this.saving.set(false);
        const fields = refusedFields(err).map((path) => LABELS[path] ?? path);
        this.errorMessage.set(
          fields.length > 0
            ? `The server did not accept: ${[...new Set(fields)].join(', ')}.`
            : marketingErrorMessage(err, 'The coupon could not be saved.'),
        );
      },
    });
  }

  /** A browser gives a half-typed day or time as empty, which would quietly save "no end". */
  private halfTyped(): string | undefined {
    const input = [...this.page.nativeElement.querySelectorAll('input')].find(
      (box) => box.validity?.badInput,
    );
    return input && `${input.labels?.[0]?.textContent?.trim()}: finish it or clear it.`;
  }

  backToList(): void {
    this.router.navigate(['..'], { relativeTo: this.route });
  }
}
