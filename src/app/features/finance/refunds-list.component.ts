import { Component, ElementRef, OnInit, ViewChild, signal, inject, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  RefundsService,
  RefundOrderLookupResult,
  MoneyToGiveBack,
  Refund,
  RefundRecovery,
  isUncertainError,
} from './refunds.service';
import { paymentStatusLabel } from '../bookings/services/bookings.service';
import { paiseToRupees } from './cash-close.service';
import { RecordRefundModalComponent } from './record-refund-modal.component';
import { errorText } from '../../core/api/error-text';
import { StaffStateService } from '../../core/state/staff-state.service';

@Component({
  selector: 'app-refunds-list',
  standalone: true,
  imports: [CommonModule, FormsModule, RecordRefundModalComponent],
  templateUrl: './refunds-list.component.html',
})
export class RefundsListComponent implements OnInit {
  readonly paymentText = paymentStatusLabel;
  private readonly refundsService = inject(RefundsService);
  private readonly staff = inject(StaffStateService);
  readonly isFinance = computed(() => this.staff.roles().includes('finance'));
  readonly recoveryBusy = signal(false);
  readonly confirmingBank = signal<Refund | null>(null);
  readonly recoveryMessage = signal('');
  private readonly unresolvedRecovery = new Map<string, RefundRecovery>();

  readonly bookingRefInput = signal<string>('');
  readonly isLookingUp = signal<boolean>(false);
  readonly lookupError = signal<string>('');
  readonly currentOrder = signal<RefundOrderLookupResult | null>(null);

  readonly isRefundModalVisible = signal<boolean>(false);
  readonly recentRefunds = signal<Refund[]>([]);
  readonly isLoadingRefunds = signal<boolean>(false);
  readonly isLoadingMore = signal<boolean>(false);
  readonly nextCursor = signal<string | null>(null);
  readonly fromDate = signal<string>('');
  readonly toDate = signal<string>('');
  readonly refundsError = signal<string>('');
  readonly successMessage = signal<string>('');

  /** Cancelled bookings whose money is still here; nothing else tells finance about them (audit JRN-3). */
  readonly toGiveBack = signal<MoneyToGiveBack[]>([]);
  readonly toGiveBackCount = signal<number>(0);
  readonly toGiveBackError = signal<string>('');
  @ViewChild('lookupCard') private lookupCard?: ElementRef<HTMLElement>;

  async ngOnInit(): Promise<void> {
    await Promise.all([this.loadRecentRefunds(), this.loadToGiveBack()]);
  }

  async loadToGiveBack(): Promise<void> {
    if (!this.isFinance()) return;
    try {
      const res = await this.refundsService.listMoneyToGiveBack();
      this.toGiveBack.set(res.bookings);
      this.toGiveBackCount.set(res.total_count);
      this.toGiveBackError.set('');
    } catch (err: unknown) {
      this.toGiveBackError.set(
        errorText(err, 'Failed to load the cancelled bookings with money to give back'),
      );
    }
  }

  /** Opens the booking in the lookup, where the refund is recorded. */
  async openToGiveBack(booking: MoneyToGiveBack): Promise<void> {
    this.bookingRefInput.set(booking.booking_ref);
    this.lookupCard?.nativeElement.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
    await this.lookupOrder();
  }

  paidBy(booking: MoneyToGiveBack): string {
    const methods = { cash: 'Cash', upi: 'UPI', payu: 'Online (PayU)' };
    return booking.payment_method ? methods[booking.payment_method] : '—';
  }

  async loadRecentRefunds(): Promise<void> {
    this.isLoadingRefunds.set(true);
    this.refundsError.set('');

    try {
      const res = await this.refundsService.listRefunds({
        from: this.fromDate() || undefined,
        to: this.toDate() || undefined,
        limit: 50,
      });
      this.recentRefunds.set(res.refunds);
      this.nextCursor.set(res.next_cursor ?? null);
    } catch (err: unknown) {
      this.refundsError.set(errorText(err, 'Failed to load recent refunds'));
    } finally {
      this.isLoadingRefunds.set(false);
    }
  }

  async loadMoreRefunds(): Promise<void> {
    const cursor = this.nextCursor();
    if (!cursor || this.isLoadingMore()) return;
    this.isLoadingMore.set(true);
    this.refundsError.set('');
    try {
      const res = await this.refundsService.listRefunds({
        from: this.fromDate() || undefined,
        to: this.toDate() || undefined,
        limit: 50,
        cursor,
      });
      this.recentRefunds.update((prev) => [...prev, ...res.refunds]);
      this.nextCursor.set(res.next_cursor ?? null);
    } catch (err: unknown) {
      this.refundsError.set(errorText(err, 'Failed to load more refunds'));
    } finally {
      this.isLoadingMore.set(false);
    }
  }

  async clearDateFilter(): Promise<void> {
    this.fromDate.set('');
    this.toDate.set('');
    await this.loadRecentRefunds();
  }

  async lookupOrder(): Promise<void> {
    const ref = this.bookingRefInput().trim();
    if (!ref) {
      this.lookupError.set('Please enter a booking reference');
      return;
    }

    this.isLookingUp.set(true);
    this.lookupError.set('');
    this.currentOrder.set(null);
    this.successMessage.set('');

    try {
      const res = await this.refundsService.lookupOrder(ref);
      this.currentOrder.set(res);
    } catch (err: unknown) {
      this.lookupError.set(errorText(err, 'Order lookup failed'));
    } finally {
      this.isLookingUp.set(false);
    }
  }

  openRecordRefund(): void {
    const order = this.currentOrder();
    if (order && this.isRefundable(order)) this.isRefundModalVisible.set(true);
  }

  onRefundRecorded(refund: Refund): void {
    const alreadyListed = this.recentRefunds().some((r) => r.refund_id === refund.refund_id);
    const order = this.currentOrder();
    if (!alreadyListed && order && order.order_id === refund.order_id) {
      this.currentOrder.set({
        ...order,
        refunded_paise:
          refund.ledger_id === null
            ? order.refunded_paise
            : order.refunded_paise + refund.amount_paise,
        remaining_paise: Math.max(0, order.remaining_paise - refund.amount_paise),
      });
    }

    this.recentRefunds.update((list) => [
      refund,
      ...list.filter((r) => r.refund_id !== refund.refund_id),
    ]);
    if (order?.order_id === refund.order_id) {
      void this.refundsService
        .lookupOrder(order.booking_ref)
        .then((fresh) => {
          if (this.currentOrder()?.order_id === fresh.order_id) this.currentOrder.set(fresh);
        })
        .catch(() =>
          this.lookupError.set('Refresh the booking to verify its current refund balance.'),
        );
    }
    this.successMessage.set(
      refund.ledger_id === null
        ? `PayU refund of ${this.formatPaise(refund.amount_paise)} reserved and pending.`
        : `Refund of ${this.formatPaise(refund.amount_paise)} recorded successfully.`,
    );
    void this.loadToGiveBack();
  }

  isRefundable(order: RefundOrderLookupResult): boolean {
    return this.isFinance() && order.payment_status === 'paid' && order.remaining_paise > 0;
  }

  canRecover(refund: Refund, action: RefundRecovery): boolean {
    const unresolved = this.unresolvedRecovery.get(refund.refund_id);
    return (
      this.isFinance() &&
      refund.method === 'payu' &&
      refund.status === 'failed' &&
      (!unresolved || unresolved === action) &&
      (action === 'retry' ? refund.can_retry === true : refund.can_manual_bank === true)
    );
  }

  confirmBank(refund: Refund): void {
    if (!this.recoveryBusy() && this.canRecover(refund, 'manual-bank'))
      this.confirmingBank.set(refund);
  }

  async recover(refund: Refund, action: RefundRecovery): Promise<void> {
    if (this.recoveryBusy() || !this.canRecover(refund, action)) return;
    if (action === 'manual-bank' && this.confirmingBank()?.refund_id !== refund.refund_id) return;
    this.confirmingBank.set(null);
    this.recoveryBusy.set(true);
    this.recoveryMessage.set('');
    try {
      const result = await this.refundsService.recoverRefund(refund.refund_id, action);
      this.unresolvedRecovery.delete(refund.refund_id);
      this.recoveryMessage.set(
        result.kind === 'refund_not_allowed'
          ? result.reason === 'payu_still_processing'
            ? 'PayU is processing this refund after all, so nothing was changed. Do not pay it by bank as well.'
            : 'PayU could not confirm that this refund failed, so nothing was changed. Try again in a few minutes.'
          : 'Refund action accepted. Check the updated refund status below.',
      );
      await Promise.all([this.loadRecentRefunds(), this.loadToGiveBack()]);
      if (this.currentOrder()?.order_id === refund.order_id) await this.lookupOrder();
    } catch (error) {
      if (isUncertainError(error)) {
        this.unresolvedRecovery.set(refund.refund_id, action);
        this.recoveryMessage.set('Could not verify the action. Refresh or retry the same action.');
      } else {
        this.unresolvedRecovery.delete(refund.refund_id);
        this.recoveryMessage.set('Refund action refused. Refresh before trying again.');
        await this.loadRecentRefunds();
      }
    } finally {
      this.recoveryBusy.set(false);
    }
  }

  refundStatus(refund: Refund): string {
    switch (refund.status) {
      case 'pending':
        return 'Pending';
      case 'submitted':
        return 'Awaiting PayU';
      case 'failed':
        return 'Failed';
      case 'released':
        return 'Released';
      case 'settled':
        return 'Refunded';
      case 'manual_settled':
        return 'Bank payout recorded';
      default:
        return refund.method === 'cash' || refund.method === 'upi'
          ? 'Recorded'
          : 'Status unavailable';
    }
  }

  formatPaise(paise: number): string {
    return `₹${paiseToRupees(paise)}`;
  }

  formatDate(isoDate: string): string {
    if (!isoDate) return '-';
    try {
      const d = new Date(isoDate);
      return new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(d);
    } catch {
      return isoDate;
    }
  }
}
