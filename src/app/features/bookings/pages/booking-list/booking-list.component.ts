import {
  Component,
  ElementRef,
  HostListener,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import {
  BookingsService,
  CANCELLATION_REASON_OPTIONS,
  StaffOrderListItemDto,
  canChangeSlot,
  cancelReasonLabel,
  getIstTodayString,
  needsNewCollection,
  shiftDate,
  ORDER_STATUS_LABELS,
  OrderStatus,
  SEARCH_ALL_DATES_LIMIT,
  SEARCH_ALL_DATES_MIN_LENGTH,
  eventRefusalText,
  isRecorded,
  orderStatusLabel,
  paymentStatusLabel,
} from '../../services/bookings.service';
import { todayIstDayKey } from '../../../../shared/utils/ist-date';
import { formatPaise } from '../../../../shared/utils/money';
import { StaffStateService } from '../../../../core/state/staff-state.service';
import { isAssignableStatus } from '../../../dispatch/assignable-status';
import { AddPersonModalComponent } from '../../../field/add-person-modal.component';
import { AssignLabModalComponent } from '../../components/assign-lab-modal/assign-lab-modal.component';
import {
  AssignPhlebotomistModalComponent,
  AssignableVisit,
} from '../../../dispatch/assign-phlebotomist-modal.component';
import {
  ChangeSlotBooking,
  ChangeSlotModalComponent,
} from '../../components/change-slot-modal/change-slot-modal.component';
import { BookingDetailDrawerComponent } from '../../components/booking-detail-drawer/booking-detail-drawer.component';
import { errorText } from '../../../../core/api/error-text';
import { UiDialogComponent } from '../../../../shared/ui';

export interface StatusFilterOption {
  key: string;
  label: string;
}

/** One line of the ⋯ menu of a booking. */
export interface BookingMenuItem {
  key: string;
  label: string;
  icon: string;
  danger?: boolean;
  run: (order: StaffOrderListItemDto) => void;
}

const MENU_ROW_PX = 36;

const SLOT_TIME = new Intl.DateTimeFormat('en-US', {
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: 'Asia/Kolkata',
});

const SLOT_DAY = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: '2-digit',
  timeZone: 'Asia/Kolkata',
});

@Component({
  selector: 'app-booking-list',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    AssignLabModalComponent,
    AssignPhlebotomistModalComponent,
    BookingDetailDrawerComponent,
    AddPersonModalComponent,
    ChangeSlotModalComponent,
    UiDialogComponent,
  ],
  templateUrl: './booking-list.component.html',
  styleUrl: './booking-list.component.scss',
})
export class BookingListComponent implements OnInit {
  private readonly bookingsService = inject(BookingsService);
  readonly staffState = inject(StaffStateService);
  private readonly route = inject(ActivatedRoute, { optional: true });

  readonly selectedDate = signal<string>(getIstTodayString());
  readonly useDateRange = signal<boolean>(false);
  readonly fromDate = signal<string>(getIstTodayString());
  readonly toDate = signal<string>(getIstTodayString());
  readonly searchQuery = signal<string>('');
  /** The search looks at every date, not only the chosen ones. */
  readonly allDates = signal<boolean>(false);
  /** The rows on the screen are not all of one day, so each one names its day. */
  readonly showsDays = signal<boolean>(false);
  /** The rows on the screen come from a search in every date. */
  readonly showsAllDates = signal<boolean>(false);
  /** The server gave as many rows as it ever does: older matches can be missing. */
  readonly mayHaveMore = computed(
    () => this.showsAllDates() && this.orders().length >= SEARCH_ALL_DATES_LIMIT,
  );
  readonly selectedStatus = signal<string>('all');
  readonly orders = signal<StaffOrderListItemDto[]>([]);
  readonly isLoading = signal<boolean>(false);
  readonly errorMessage = signal<string>('');
  readonly successMessage = signal<string>('');

  readonly assignDialogVisible = signal<boolean>(false);
  readonly assigningVisit = signal<AssignableVisit | null>(null);
  /** The India date of that visit: whose day the roster and the visit counts are for. */
  readonly assigningDate = signal<string>('');
  readonly labModalVisible = signal<boolean>(false);
  readonly labAssignOrderId = signal<string | null>(null);

  /** The order whose receive-at-lab is waiting for a confirmation click (WR-22). */
  readonly confirmingReceiveOrderId = signal<string | null>(null);
  readonly confirmingCancelOrderId = signal<string | null>(null);
  readonly pendingCancelReason = signal<string>('');

  readonly detailDrawerVisible = signal<boolean>(false);
  readonly selectedOrderId = signal<string | null>(null);

  readonly cancelReasons = CANCELLATION_REASON_OPTIONS;
  readonly cancelReasonText = cancelReasonLabel;
  readonly formatAmount = formatPaise;

  // Keys are canonical OrderStatus values (the API filters on them unchanged), WR-14.
  private static readonly FILTER_STATUSES: readonly OrderStatus[] = Object.keys(
    ORDER_STATUS_LABELS,
  ) as OrderStatus[];

  readonly statusOptions: StatusFilterOption[] = [
    { key: 'all', label: 'All' },
    ...BookingListComponent.FILTER_STATUSES.map((key) => ({
      key,
      label: ORDER_STATUS_LABELS[key],
    })),
  ];

  readonly statusLabel = orderStatusLabel;

  ngOnInit(): void {
    // Dispatch links here with the booking's own day and reference, to act on one of an earlier day.
    const params = this.route?.snapshot?.queryParamMap;
    const date = params?.get('date');
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) this.selectedDate.set(date);
    this.searchQuery.set((params?.get('search') ?? '').slice(0, 80));
    void this.loadOrders();
  }

  async loadOrders(): Promise<void> {
    const query = this.searchQuery().trim();
    const everyDate = this.allDates() && query.length > 0;
    if (everyDate && query.length < SEARCH_ALL_DATES_MIN_LENGTH) {
      this.errorMessage.set('Type at least 3 letters or digits to search in all dates.');
      return;
    }
    if (this.useDateRange() && !everyDate) {
      const from = this.fromDate();
      const to = this.toDate();
      if (!from || !to) {
        this.errorMessage.set('Please select both From and To dates.');
        return;
      }
      if (from > to) {
        this.errorMessage.set('From date cannot be after To date.');
        return;
      }
      const diffDays =
        Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) +
        1;
      if (diffDays > 31) {
        this.errorMessage.set('Date range cannot exceed 31 days.');
        return;
      }
    }

    this.isLoading.set(true);
    this.errorMessage.set('');
    try {
      const data = everyDate
        ? await this.bookingsService.getOrders({
            allDates: true,
            status: this.selectedStatus(),
            search: query,
          })
        : this.useDateRange() || query.length > 0
          ? await this.bookingsService.getOrders({
              date: this.useDateRange() ? undefined : this.selectedDate(),
              from: this.useDateRange() ? this.fromDate() : undefined,
              to: this.useDateRange() ? this.toDate() : undefined,
              status: this.selectedStatus(),
              search: query || undefined,
            })
          : await this.bookingsService.getOrders(this.selectedDate(), this.selectedStatus());
      this.orders.set(data);
      this.showsAllDates.set(everyDate);
      this.showsDays.set(everyDate || this.useDateRange());
    } catch (err: unknown) {
      const message = errorText(err, 'Failed to load bookings');
      this.errorMessage.set(message);
    } finally {
      this.isLoading.set(false);
    }
  }

  async setAllDates(on: boolean): Promise<void> {
    this.allDates.set(on);
    // Without a search text the page keeps showing the chosen dates, so there is nothing new to load.
    if (this.searchQuery().trim()) await this.loadOrders();
  }

  async toggleDateRange(): Promise<void> {
    this.allDates.set(false);
    const next = !this.useDateRange();
    this.useDateRange.set(next);
    if (next) {
      this.fromDate.set(shiftDate(this.selectedDate(), -6));
      this.toDate.set(this.selectedDate());
    }
    await this.loadOrders();
  }

  async applyFilters(): Promise<void> {
    await this.loadOrders();
  }

  async clearSearch(): Promise<void> {
    this.searchQuery.set('');
    await this.loadOrders();
  }

  readonly cancellingOrder = computed(() => this.findOrder(this.confirmingCancelOrderId()));
  readonly receivingOrder = computed(() => this.findOrder(this.confirmingReceiveOrderId()));

  private findOrder(orderId: string | null): StaffOrderListItemDto | null {
    return (orderId && this.orders().find((o) => o.order_id === orderId)) || null;
  }

  startCancelConfirm(orderId: string): void {
    this.pendingCancelReason.set('');
    this.confirmingCancelOrderId.set(orderId);
  }

  dismissCancelConfirm(): void {
    this.pendingCancelReason.set('');
    this.confirmingCancelOrderId.set(null);
  }

  private csvCell(value: unknown): string {
    const str = value == null ? '' : String(value);
    const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
  }

  exportCsv(): void {
    const rows = this.orders();
    if (rows.length === 0) return;
    const header = [
      'Booking Ref',
      'Status',
      'Cancel Reason',
      'Payment Status',
      'Amount (INR)',
      'Slot Start',
      'Patients',
      'Tests',
      'Area',
      'Pincode',
      'Phlebotomist',
    ];
    const lines = [
      header.map((h) => this.csvCell(h)).join(','),
      ...rows.map((order) =>
        [
          order.booking_ref,
          this.statusLabel(order.status),
          order.cancel_reason_code ? this.cancelReasonText(order.cancel_reason_code) : '',
          order.payment_status,
          formatPaise(order.total_paise ?? 0),
          order.slot.starts_at,
          this.getPatientNames(order),
          this.getTestNames(order),
          order.address.area,
          order.address.pincode,
          order.assigned_phlebotomist?.name ?? 'Unassigned',
        ]
          .map((cell) => this.csvCell(cell))
          .join(','),
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const label = this.showsAllDates()
      ? 'search'
      : this.useDateRange()
        ? `${this.fromDate()}_to_${this.toDate()}`
        : this.selectedDate();
    link.download = `forum-bookings-${label}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async previousDay(): Promise<void> {
    this.allDates.set(false);
    this.selectedDate.set(shiftDate(this.selectedDate(), -1));
    await this.loadOrders();
  }

  async nextDay(): Promise<void> {
    this.allDates.set(false);
    this.selectedDate.set(shiftDate(this.selectedDate(), 1));
    await this.loadOrders();
  }

  async onDateChange(newDate: string): Promise<void> {
    if (newDate) {
      this.allDates.set(false);
      this.selectedDate.set(newDate);
      await this.loadOrders();
    }
  }

  async setStatusFilter(status: string): Promise<void> {
    this.selectedStatus.set(status);
    await this.loadOrders();
  }

  /** The slot in India time, as short as a list needs it: "3 – 4 PM", "11 AM – 12 PM". */
  slotText(slot: StaffOrderListItemDto['slot']): string {
    const [from, to] = [slot.starts_at, slot.ends_at].map((iso) => {
      const [time, half] = SLOT_TIME.format(new Date(iso)).toUpperCase().split(/\s/);
      return { time: time.replace(':00', ''), half };
    });
    return from.half === to.half
      ? `${from.time} – ${to.time} ${to.half}`
      : `${from.time} ${from.half} – ${to.time} ${to.half}`;
  }

  /** The India day of the slot: "3 Nov 26". */
  slotDay(slot: StaffOrderListItemDto['slot']): string {
    return SLOT_DAY.format(new Date(slot.starts_at));
  }

  /** Whole rupees without ".00". */
  rowAmount(order: StaffOrderListItemDto): string {
    return formatPaise(order.total_paise || 0).replace(/\.00$/, '');
  }

  /** The payment state in one or two words; the full words are in the tooltip and in Details. */
  shortPaymentLabel(status: string | null | undefined): string {
    if (status === 'due_at_collection') return 'At visit';
    if (status === 'payment_pending' || status === 'pending') return 'Pending';
    if (status === 'partially_refunded') return 'Part refund';
    return paymentStatusLabel(status);
  }

  statusTitle(order: StaffOrderListItemDto): string {
    const label = this.statusLabel(order.status);
    const cancelled = order.status === 'cancelled' || order.status === 'refunded';
    return cancelled && order.cancel_reason_code
      ? `${label}. Reason: ${cancelReasonLabel(order.cancel_reason_code)}`
      : label;
  }

  labName(order: StaffOrderListItemDto): string {
    const inactive = order.assigned_lab?.active === false ? ' (Inactive)' : '';
    return `${order.assigned_lab?.name || 'Forum Labs'}${inactive}`;
  }

  /** A paid or payable visit that nobody goes to yet. */
  needsPhlebotomist(status: string): boolean {
    return isAssignableStatus(status);
  }

  /** The one next step that gets its own button in the row; every other action is in the menu. */
  mainAction(order: StaffOrderListItemDto): 'receive' | 'new_time' | 'assign' | null {
    if (this.canMarkReceivedAtLab(order)) return 'receive';
    if (needsNewCollection(order.status) && this.canGiveNewTime(order)) return 'new_time';
    const beforeTheVisit = ['confirmed', 'phlebotomist_assigned'].includes(order.status);
    return beforeTheVisit && this.canAssign(order) ? 'assign' : null;
  }

  readonly menuFor = signal<StaffOrderListItemDto | null>(null);
  readonly menuPlace = signal<{ right: number; top: number | null; bottom: number | null }>({
    right: 0,
    top: 0,
    bottom: null,
  });
  private readonly menu = viewChild<ElementRef<HTMLElement>>('menu');
  private menuButton: HTMLElement | null = null;

  readonly menuItems = computed<BookingMenuItem[]>(() => {
    const order = this.menuFor();
    if (!order) return [];
    const main = this.mainAction(order);
    const items: BookingMenuItem[] = [
      { key: 'details', label: 'Details', icon: 'pi pi-eye', run: (o) => this.openDetail(o) },
    ];
    if (main !== 'assign' && this.canAssign(order)) {
      items.push({
        key: 'assign',
        label: 'Assign',
        icon: 'pi pi-user',
        run: (o) => this.openAssign(o),
      });
    }
    if (this.canAssignLab(order)) {
      items.push({
        key: 'assign-lab-btn',
        label: 'Choose lab',
        icon: 'pi pi-building',
        run: (o) => this.openAssignLab(o),
      });
    }
    if (this.canAddPerson(order)) {
      items.push({
        key: 'add-person-booking',
        label: 'Add person',
        icon: 'pi pi-user-plus',
        run: (o) => this.openAddPerson(o),
      });
    }
    if (main !== 'new_time' && this.canGiveNewTime(order)) {
      items.push({
        key: 'change-slot-btn',
        label: 'Change time',
        icon: 'pi pi-clock',
        run: (o) => this.openChangeSlot(o),
      });
    }
    if (this.canCancel(order)) {
      items.push({
        key: 'cancel-booking',
        label: 'Cancel booking',
        icon: 'pi pi-times-circle',
        danger: true,
        run: (o) => this.startCancelConfirm(o.order_id),
      });
    }
    return items;
  });

  constructor() {
    effect(() => {
      const menu = this.menu();
      if (menu) queueMicrotask(() => this.menuButtons(menu.nativeElement)[0]?.focus());
    });
  }

  private menuButtons(menu: HTMLElement): HTMLElement[] {
    return Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]'));
  }

  /** Opens the menu under its button, or above it when there is no room below. */
  openMenu(order: StaffOrderListItemDto, event: Event): void {
    const button = event.currentTarget as HTMLElement;
    this.menuButton = button;
    this.menuFor.set(order);
    const box = button.getBoundingClientRect();
    const height = this.menuItems().length * MENU_ROW_PX + 14;
    const opensUp = box.bottom + 4 + height > window.innerHeight && box.top > height;
    this.menuPlace.set({
      right: Math.max(8, document.documentElement.clientWidth - box.right),
      top: opensUp ? null : box.bottom + 4,
      bottom: opensUp ? window.innerHeight - box.top + 4 : null,
    });
  }

  @HostListener('window:resize')
  closeMenu(): void {
    this.menuFor.set(null);
  }

  runMenuItem(item: BookingMenuItem, order: StaffOrderListItemDto): void {
    this.closeMenu();
    item.run(order);
  }

  onMenuKey(event: KeyboardEvent): void {
    const buttons = this.menuButtons(event.currentTarget as HTMLElement);
    const at = buttons.indexOf(document.activeElement as HTMLElement);
    const next: Record<string, number> = {
      ArrowDown: (at + 1) % buttons.length,
      ArrowUp: (at - 1 + buttons.length) % buttons.length,
      Home: 0,
      End: buttons.length - 1,
    };
    if (event.key in next) {
      event.preventDefault();
      buttons[next[event.key]]?.focus();
    } else if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault();
      event.stopPropagation();
      this.closeMenu();
      this.menuButton?.focus();
    }
  }

  getPatientNames(order: StaffOrderListItemDto): string {
    return order.patients.map((p) => p.name).join(', ') || '—';
  }

  getTestNames(order: StaffOrderListItemDto): string {
    const tests = new Set<string>();
    for (const p of order.patients) {
      for (const t of p.test_names) {
        tests.add(t);
      }
    }
    return Array.from(tests).join(', ') || '—';
  }

  openAssign(order: StaffOrderListItemDto): void {
    this.assigningDate.set(todayIstDayKey(new Date(order.slot.starts_at)));
    this.assigningVisit.set({
      order_id: order.order_id,
      booking_ref: order.booking_ref,
      slot_starts_at: order.slot.starts_at,
      slot_ends_at: order.slot.ends_at,
      address: order.address,
      patients: order.patients.map((p) => ({ first_name: p.name })),
      assignee: order.assigned_phlebotomist && {
        member_id: order.assigned_phlebotomist.id,
        display_name: order.assigned_phlebotomist.name,
      },
    });
    this.assignDialogVisible.set(true);
  }

  openDetail(order: StaffOrderListItemDto): void {
    this.selectedOrderId.set(order.order_id);
    this.detailDrawerVisible.set(true);
  }

  async onAssigned(): Promise<void> {
    this.successMessage.set('Phlebotomist assigned successfully.');
    await this.loadOrders();
  }

  readonly addPersonOrderId = signal<string | null>(null);
  readonly addPersonVisible = signal(false);

  /** Dispatch can add another person to a visit that has a phlebotomist, until the sample is collected. */
  canAddPerson(order: StaffOrderListItemDto): boolean {
    return (
      ['phlebotomist_assigned', 'on_the_way', 'arrived'].includes(order.status) &&
      this.staffState.hasRole('booking_dispatch')
    );
  }

  openAddPerson(order: StaffOrderListItemDto): void {
    this.addPersonOrderId.set(order.order_id);
    this.addPersonVisible.set(true);
  }

  async onPersonAdded(): Promise<void> {
    this.successMessage.set('A new booking was added to this visit.');
    await this.loadOrders();
  }

  readonly changeSlotVisible = signal(false);
  readonly changeSlotBooking = signal<ChangeSlotBooking | null>(null);
  readonly needsNewCollection = needsNewCollection;

  canGiveNewTime(order: StaffOrderListItemDto): boolean {
    return canChangeSlot(order.status) && this.isDispatchOrSupport();
  }

  openChangeSlot(order: StaffOrderListItemDto): void {
    this.changeSlotBooking.set({
      order_id: order.order_id,
      booking_ref: order.booking_ref,
      status: order.status,
      pincode: order.address.pincode,
      slot_starts_at: order.slot.starts_at,
    });
    this.changeSlotVisible.set(true);
  }

  async onSlotChanged(message: string): Promise<void> {
    this.successMessage.set(message);
    await this.loadOrders();
  }

  private isDispatchOrSupport(): boolean {
    return (
      this.staffState.hasRole('booking_dispatch') ||
      this.staffState.hasRole('support') ||
      this.staffState.hasRole('super_admin')
    );
  }

  readonly paymentLabel = paymentStatusLabel;

  canAssignLab(order: StaffOrderListItemDto): boolean {
    if (!this.staffState.hasRole('booking_dispatch')) return false;
    return ![
      'cancelled',
      'refunded',
      'payment_pending',
      'received_by_lab',
      'processing',
      'report_ready',
      'recollection_required',
    ].includes(order.status);
  }

  openAssignLab(order: StaffOrderListItemDto): void {
    this.labAssignOrderId.set(order.order_id);
    this.labModalVisible.set(true);
  }

  async onLabAssigned(): Promise<void> {
    this.successMessage.set('Lab assignment updated.');
    await this.loadOrders();
  }

  /** A dispatcher can (re)assign only until the sample is collected: the server refuses it after that. */
  canAssign(order: StaffOrderListItemDto): boolean {
    return this.staffState.hasRole('booking_dispatch') && isAssignableStatus(order.status);
  }

  /**
   * Dispatch and support (and the super admin) can cancel a booking from confirmed up to the arrival, and while it
   * waits for a new collection: the server's rule (staff cancel). One whose sample is at work cannot be cancelled.
   */
  canCancel(order: StaffOrderListItemDto): boolean {
    const cancellable = [
      'confirmed',
      'phlebotomist_assigned',
      'on_the_way',
      'arrived',
      'collection_failed',
      'recollection_required',
    ];
    return cancellable.includes(order.status) && this.isDispatchOrSupport();
  }

  /** What happens to money already paid when this booking is cancelled; empty when nothing was paid. */
  cancelRefundNote(order: StaffOrderListItemDto): string {
    if (order.payment_status !== 'paid') return '';
    return order.payu_transaction_id
      ? 'What is left of the online payment is refunded automatically.'
      : 'This booking was paid in cash or UPI: record the refund under Finance, Refunds.';
  }

  /** After the cancel: the amount that the server really sent back, or that somebody has to look. */
  private cancelledText(order: StaffOrderListItemDto, refundPaise: number | undefined): string {
    if (refundPaise === undefined) return this.cancelRefundNote(order);
    return refundPaise > 0
      ? `₹${formatPaise(refundPaise)} of the online payment is refunded automatically.`
      : 'Nothing is refunded automatically: check this booking under Finance, Refunds.';
  }

  async cancelBooking(order: StaffOrderListItemDto): Promise<void> {
    const reasonCode = this.pendingCancelReason().trim();
    this.confirmingCancelOrderId.set(null);
    this.pendingCancelReason.set('');
    if (!this.canCancel(order)) {
      return;
    }

    try {
      this.isLoading.set(true);
      const payload = reasonCode
        ? { kind: 'cancelled', reason_code: reasonCode }
        : { kind: 'cancelled' };
      const res = await this.bookingsService.recordEvent(order.order_id, payload);
      await this.loadOrders();
      // After the reload: loadOrders clears the error line.
      if (isRecorded(res)) {
        this.successMessage.set(
          [`Booking ${order.booking_ref} cancelled.`, this.cancelledText(order, res.refund_paise)]
            .filter(Boolean)
            .join(' '),
        );
      } else {
        this.successMessage.set('');
        this.errorMessage.set(eventRefusalText(res));
      }
    } catch (err: unknown) {
      this.errorMessage.set(errorText(err, 'Failed to cancel the booking'));
    } finally {
      this.isLoading.set(false);
    }
  }

  canMarkReceivedAtLab(order: StaffOrderListItemDto): boolean {
    const isCollected = order.status === 'collected';
    const isDispatchOrAdmin =
      this.staffState.hasRole('booking_dispatch') || this.staffState.hasRole('super_admin');
    return isCollected && isDispatchOrAdmin;
  }

  async markReceivedAtLab(order: StaffOrderListItemDto): Promise<void> {
    this.confirmingReceiveOrderId.set(null);
    if (!this.canMarkReceivedAtLab(order)) {
      return;
    }

    try {
      this.isLoading.set(true);
      const res = await this.bookingsService.recordEvent(order.order_id, {
        kind: 'received_by_lab',
      });
      await this.loadOrders();
      // After the reload: loadOrders clears the error line.
      if (isRecorded(res)) {
        this.successMessage.set(`Order ${order.booking_ref} marked as received at lab.`);
      } else {
        this.successMessage.set('');
        this.errorMessage.set(eventRefusalText(res));
      }
    } catch (err: unknown) {
      const message = errorText(err, 'Failed to record received at lab');
      this.errorMessage.set(message);
    } finally {
      this.isLoading.set(false);
    }
  }

  getStatusClass(status: string): string {
    switch (status) {
      case 'confirmed':
        return 'bg-blue-50 text-blue-700 border-blue-200';
      case 'phlebotomist_assigned':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      case 'on_the_way':
      case 'arrived':
        return 'bg-purple-50 text-purple-700 border-purple-200';
      case 'collected':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'received_by_lab':
        return 'bg-teal-50 text-teal-700 border-teal-200';
      case 'cancelled':
        return 'bg-red-50 text-red-700 border-red-200';
      default:
        return 'bg-surface-100 text-surface-700 border-surface-200';
    }
  }
}
