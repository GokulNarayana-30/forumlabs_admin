import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  BookingsService,
  StaffOrderListItemDto,
  cancelReasonLabel,
  getIstTodayString,
  shiftIsoDate,
} from '../bookings/services/bookings.service';
import { StaffStateService } from '../../core/state/staff-state.service';
import { formatPaise } from '../../shared/utils/money';

interface CancelReasonCount {
  code: string;
  label: string;
  count: number;
}

@Component({
  selector: 'app-overview',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './overview.component.html',
})
export class OverviewComponent implements OnInit {
  private readonly bookingsService = inject(BookingsService);
  private readonly staffState = inject(StaffStateService);

  readonly selectedDate = signal<string>(getIstTodayString());
  readonly orders = signal<StaffOrderListItemDto[]>([]);
  readonly isLoading = signal<boolean>(false);
  readonly errorMessage = signal<string>('');

  readonly totalCount = computed(() => this.orders().length);

  readonly fulfilledCount = computed(
    () => this.orders().filter((o) => o.status === 'report_ready').length,
  );

  readonly cancelledCount = computed(
    () => this.orders().filter((o) => o.status === 'cancelled').length,
  );

  readonly refundedCount = computed(
    () => this.orders().filter((o) => o.status === 'refunded').length,
  );

  readonly needsAttentionCount = computed(
    () =>
      this.orders().filter(
        (o) =>
          o.status === 'collection_failed' ||
          o.status === 'recollection_required' ||
          o.status === 'payment_pending' ||
          o.status === 'payment_review',
      ).length,
  );

  readonly inProgressCount = computed(() => {
    const terminal = new Set(['report_ready', 'cancelled', 'refunded', 'payment_failed']);
    const attention = new Set([
      'collection_failed',
      'recollection_required',
      'payment_pending',
      'payment_review',
    ]);
    return this.orders().filter((o) => !terminal.has(o.status) && !attention.has(o.status)).length;
  });

  readonly unassignedConfirmedCount = computed(
    () => this.orders().filter((o) => o.status === 'confirmed' && !o.assigned_phlebotomist).length,
  );

  readonly activeStatuses = computed(() => {
    const counts = new Map<string, number>();
    for (const order of this.orders()) {
      counts.set(order.status, (counts.get(order.status) ?? 0) + 1);
    }
    return Array.from(counts.entries()).map(([status, count]) => ({ status, count }));
  });

  readonly cancelReasonBreakdown = computed<CancelReasonCount[]>(() => {
    const counts = new Map<string, number>();
    for (const order of this.orders()) {
      if (order.status !== 'cancelled' && order.status !== 'refunded') continue;
      const code = order.cancel_reason_code ?? 'unspecified';
      counts.set(code, (counts.get(code) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([code, count]) => ({
        code,
        label: code === 'unspecified' ? 'Not specified' : cancelReasonLabel(code),
        count,
      }))
      .sort((a, b) => b.count - a.count);
  });

  readonly grossOrderValueText = computed(() => {
    const paise = this.orders()
      .filter(
        (o) => o.status !== 'cancelled' && o.status !== 'refunded' && o.status !== 'payment_failed',
      )
      .reduce((sum, o) => sum + (o.total_paise ?? 0), 0);
    return formatPaise(paise);
  });

  readonly paidOrderValueText = computed(() => {
    const paise = this.orders()
      .filter(
        (o) =>
          o.status !== 'cancelled' &&
          o.status !== 'refunded' &&
          o.status !== 'payment_failed' &&
          o.payment_status === 'paid',
      )
      .reduce((sum, o) => sum + (o.total_paise ?? 0), 0);
    return formatPaise(paise);
  });

  readonly canSeeFinance = computed(
    () => this.staffState.hasRole('finance') || this.staffState.hasRole('super_admin'),
  );
  /** The Refunds page opens only for someone who holds the finance role, a Super admin included. */
  readonly canSeeRefunds = computed(() => this.staffState.roles().includes('finance'));
  readonly canSeeReports = computed(
    () =>
      this.staffState.hasRole('lab_staff') ||
      this.staffState.hasRole('report_approver') ||
      this.staffState.hasRole('super_admin'),
  );
  readonly canSeeTickets = computed(
    () => this.staffState.hasRole('support') || this.staffState.hasRole('super_admin'),
  );

  ngOnInit(): void {
    void this.loadOverview();
  }

  async loadOverview(): Promise<void> {
    this.isLoading.set(true);
    this.errorMessage.set('');
    try {
      const items = await this.bookingsService.getOrders(this.selectedDate(), 'all');
      this.orders.set(items);
    } catch {
      this.errorMessage.set('Could not load overview metrics. Please try again.');
    } finally {
      this.isLoading.set(false);
    }
  }

  previousDay(): void {
    this.selectedDate.set(shiftIsoDate(this.selectedDate(), -1));
    void this.loadOverview();
  }

  nextDay(): void {
    this.selectedDate.set(shiftIsoDate(this.selectedDate(), 1));
    void this.loadOverview();
  }

  goToday(): void {
    this.selectedDate.set(getIstTodayString());
    void this.loadOverview();
  }

  onDateChange(value: string): void {
    if (!value) return;
    this.selectedDate.set(value);
    void this.loadOverview();
  }

  statusLabel(status: string): string {
    return status.replace(/_/g, ' ');
  }
}
