import { marketingErrorMessage, refusedFields } from '../marketing-errors';
import { formatInr } from '../inr';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { UiButtonComponent } from '../../../shared/ui/ui-button.component';
import { UiTagComponent } from '../../../shared/ui/ui-tag.component';
import { UiDialogComponent } from '../../../shared/ui/ui-dialog.component';
import {
  COUPON_STATES,
  CouponState,
  couponCovers,
  couponDates,
  couponDiscount,
  couponState,
  coversNothing,
} from './coupon-state';
import { CouponCatalog, CouponsService, StaffCouponSummaryDto } from './coupons.service';

@Component({
  selector: 'app-coupons-list',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    FormsModule,
    UiButtonComponent,
    UiTagComponent,
    UiDialogComponent,
  ],
  templateUrl: './coupons-list.component.html',
})
export class CouponsListComponent implements OnInit {
  private readonly couponsService = inject(CouponsService);

  readonly loadError = signal<string | null>(null);
  readonly actionError = signal<string | null>(null);
  private retryAction: (() => void) | null = null;

  retryFailedAction(): void {
    this.retryAction?.();
  }

  readonly coupons = signal<StaffCouponSummaryDto[]>([]);
  readonly catalog = signal<CouponCatalog | null>(null);
  readonly loading = signal<boolean>(true);
  readonly searchQuery = signal<string>('');
  readonly statusFilter = signal<string>('all');
  readonly actionLoadingId = signal<string | null>(null);
  readonly couponToEnd = signal<StaffCouponSummaryDto | null>(null);

  protected readonly states = COUPON_STATES;
  protected readonly couponState = couponState;
  protected readonly couponDates = couponDates;
  protected readonly couponDiscount = couponDiscount;
  protected readonly couponCovers = couponCovers;
  protected readonly coversNothing = coversNothing;

  readonly filteredCoupons = computed(() => {
    const query = this.searchQuery().toLowerCase().trim();
    const filter = this.statusFilter();
    let items = this.coupons();

    if (query) {
      items = items.filter(
        (c) =>
          c.code.toLowerCase().includes(query) ||
          c.title.toLowerCase().includes(query) ||
          c.description.toLowerCase().includes(query),
      );
    }

    if (filter !== 'all') {
      items = items.filter((c) => couponState(c) === filter);
    }

    return items;
  });

  ngOnInit(): void {
    this.loadCoupons();
    // Only for the names of what a coupon covers: the list works without them.
    this.couponsService.getCatalog().subscribe({
      next: (catalog) => this.catalog.set(catalog),
      error: () => undefined,
    });
  }

  loadCoupons(): void {
    this.loadError.set(null);
    this.loading.set(true);
    this.couponsService.listCoupons().subscribe({
      next: (res) => {
        // Ended ones go last. Only here, so that a row does not jump away under the pointer.
        const ended = (c: StaffCouponSummaryDto) => Number(couponState(c) === 'ended');
        this.coupons.set([...res.coupons].sort((a, b) => ended(a) - ended(b)));
        this.loading.set(false);
      },
      error: (err) => {
        this.loadError.set(marketingErrorMessage(err, 'Failed to load coupons.'));
        this.loading.set(false);
      },
    });
  }

  stateTag(state: CouponState) {
    return COUPON_STATES.find((s) => s.state === state)!;
  }

  formatMinOrder(minAmountPaise: number): string {
    return minAmountPaise ? `Min ${formatInr(minAmountPaise)}` : 'None';
  }

  formatUses(c: StaffCouponSummaryDto): { total: string; perCustomer: string } {
    return {
      total: c.total_redemption_limit
        ? `${c.redemption_count} of ${c.total_redemption_limit} used`
        : `${c.redemption_count} used`,
      perCustomer: c.per_user_limit ? `${c.per_user_limit} per customer` : 'No limit per customer',
    };
  }

  toggleActive(c: StaffCouponSummaryDto): void {
    if (this.actionLoadingId() !== null) return;
    this.actionError.set(null);
    this.retryAction = () => {
      const current = this.coupons().find((item) => item.id === c.id);
      if (current) this.toggleActive(current);
    };
    this.actionLoadingId.set(c.id);
    const op = c.active
      ? this.couponsService.pauseCoupon(c.id)
      : this.couponsService.resumeCoupon(c.id);

    op.subscribe({
      next: (updated) => {
        this.coupons.update((list) =>
          list.map((item) => (item.id === c.id ? { ...item, ...updated } : item)),
        );
        this.actionLoadingId.set(null);
      },
      error: (err) => {
        this.actionError.set(this.refusal(err, c));
        this.actionLoadingId.set(null);
      },
    });
  }

  /** The only date a button can be refused for is an end that passed while the list was open. */
  private refusal(err: unknown, c: StaffCouponSummaryDto): string {
    return refusedFields(err).includes('valid_until')
      ? `${c.code} has ended. To use it again, edit it and give it a later end date.`
      : marketingErrorMessage(err, `${c.code} could not be changed.`);
  }

  promptEndCoupon(c: StaffCouponSummaryDto): void {
    this.actionError.set(null);
    this.couponToEnd.set(c);
  }

  cancelEndCoupon(): void {
    this.couponToEnd.set(null);
  }

  confirmEndCoupon(): void {
    const c = this.couponToEnd();
    if (!c || this.actionLoadingId() !== null) return;
    this.actionError.set(null);
    this.retryAction = () => {
      this.couponToEnd.set(c);
      this.confirmEndCoupon();
    };
    this.actionLoadingId.set(c.id);
    this.couponsService.endCoupon(c.id).subscribe({
      next: (updated) => {
        this.coupons.update((list) =>
          list.map((item) => (item.id === c.id ? { ...item, ...updated } : item)),
        );
        this.couponToEnd.set(null);
        this.actionLoadingId.set(null);
      },
      error: (err) => {
        this.actionError.set(this.refusal(err, c));
        this.actionLoadingId.set(null);
      },
    });
  }
}
