import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnInit,
  Output,
  SimpleChanges,
  inject,
  signal,
} from '@angular/core';
import { CommonModule, formatDate } from '@angular/common';
import {
  BookingsService,
  StaffOrderSample,
  StaffOrderTimelineEvent,
  StaffOrderView,
  cancelReasonLabel,
  codeLabel,
  orderEventLabel,
  reportStatusLabel,
  sampleStep,
} from '../../services/bookings.service';
import { errorText } from '../../../../core/api/error-text';
import { formatPaise } from '../../../../shared/utils/money';
import { StaffStateService } from '../../../../core/state/staff-state.service';
import { OrderDoctorTagComponent } from '../../../doctors/order-doctor-tag.component';
import { AssignLabModalComponent } from '../assign-lab-modal/assign-lab-modal.component';

@Component({
  selector: 'app-booking-detail-drawer',
  standalone: true,
  imports: [CommonModule, OrderDoctorTagComponent, AssignLabModalComponent],
  templateUrl: './booking-detail-drawer.component.html',
})
export class BookingDetailDrawerComponent implements OnInit, OnChanges {
  private readonly bookingsService = inject(BookingsService);
  private readonly staffState = inject(StaffStateService, { optional: true });

  @Input() orderId: string | null = null;
  @Input() visible = false;
  @Output() readonly visibleChange = new EventEmitter<boolean>();
  @Output() readonly labAssigned = new EventEmitter<void>();

  readonly order = signal<StaffOrderView | null>(null);
  readonly isLoading = signal<boolean>(false);
  readonly errorMessage = signal<string>('');
  readonly assignLabModalVisible = signal<boolean>(false);
  readonly cancelReasonText = cancelReasonLabel;
  readonly eventLabel = orderEventLabel;
  readonly codeText = codeLabel;
  readonly step = sampleStep;
  readonly reportStatus = reportStatusLabel;

  orderCancelReason(ord: StaffOrderView): string | null {
    if (ord.cancel_reason_code) return ord.cancel_reason_code;
    const cancelEv = [...(ord.events ?? [])]
      .reverse()
      .find((ev) => ev.kind === 'cancelled' && ev.reason_code);
    return cancelEv?.reason_code ?? null;
  }

  async ngOnInit(): Promise<void> {
    if (this.visible && this.orderId) {
      await this.loadDetail();
    }
  }

  async ngOnChanges(changes: SimpleChanges): Promise<void> {
    if (changes['visible'] && this.visible && this.orderId) {
      await this.loadDetail();
    } else if (changes['orderId'] && this.visible && this.orderId) {
      await this.loadDetail();
    }
  }

  async loadDetail(): Promise<void> {
    if (!this.orderId) return;
    this.isLoading.set(true);
    this.errorMessage.set('');
    try {
      const data = await this.bookingsService.getOrderDetail(this.orderId);
      this.order.set(data);
    } catch (err: unknown) {
      const message = errorText(err, 'Failed to load booking details');
      this.errorMessage.set(message);
    } finally {
      this.isLoading.set(false);
    }
  }

  close(): void {
    this.visible = false;
    this.visibleChange.emit(false);
  }

  /** Who did it, by name: "Meena", "Customer" or "System", never an id. */
  actorText(event: StaffOrderTimelineEvent): string {
    return event.actor_name || codeLabel(event.actor_type);
  }

  /** Whether the phlebotomist has accepted; once the visit started it no longer matters. */
  acceptanceText(order: StaffOrderView): string {
    if (!order.phlebotomist || order.status !== 'phlebotomist_assigned') return '';
    const at = order.phlebotomist.accepted_at;
    return at
      ? `Accepted ${formatDate(at, 'dd MMM, hh:mm a', 'en-US', '+0530')}`
      : 'Has not accepted yet';
  }

  /** This person's samples, newest attempt first; null when there are none to show. */
  samplesOf(order: StaffOrderView, patientId: string): StaffOrderSample[] | null {
    const samples = (order.samples ?? []).filter((sample) => sample.patient_id === patientId);
    return samples.length > 0 ? samples.sort((a, b) => b.attempt - a.attempt) : null;
  }

  /** A report can exist from the moment a sample is collected. */
  showReportStatus(order: StaffOrderView): boolean {
    return ['collected', 'received_by_lab', 'processing', 'report_ready'].includes(order.status);
  }

  /** The prescribing doctor is set by dispatch: the server refuses everybody else. */
  canSeeDoctor(): boolean {
    return !this.staffState || this.staffState.hasRole('booking_dispatch');
  }

  paymentStatus(order: StaffOrderView): string {
    if (order.payment_status === 'payment_pending') return 'Online payment pending';
    if (order.payment_status === 'due_at_collection') return 'Pay at collection';
    if (order.payment_status === 'paid')
      return order.payu_transaction_id ? 'Paid online (PayU)' : 'Paid';
    return 'Status unavailable';
  }

  /**
   * What goes back and why: a part, the whole payment, or one too many (the booking stands). One line
   * for each, because they can stand at different points.
   */
  refundLines(order: StaffOrderView): string[] {
    const parts = order.refund_parts?.length
      ? order.refund_parts
      : [
          {
            status: order.refund_status,
            paise: order.refund_paise,
            extra_payment: order.refund_of_extra_payment,
          },
        ];
    return parts.flatMap(({ status, paise, extra_payment }) => {
      const text = this.refundStatus(status);
      if (!text) return [];
      if (!paise) return [text];
      return [`${text}: ₹${formatPaise(paise)}${extra_payment ? ' of an extra payment' : ''}`];
    });
  }

  private refundStatus(status: StaffOrderView['refund_status']): string | null {
    switch (status) {
      case 'pending':
      case 'submitted':
        return 'Refund in progress';
      case 'failed':
        return 'Refund failed';
      case 'settled':
        return 'Refunded';
      case 'manual_settled':
        return 'Bank refund recorded';
      default:
        return null;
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

  canManageLab(order: StaffOrderView): boolean {
    if (this.staffState && !this.staffState.hasRole('booking_dispatch')) return false;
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

  async onLabAssigned(): Promise<void> {
    await this.loadDetail();
    this.labAssigned.emit();
  }
}
