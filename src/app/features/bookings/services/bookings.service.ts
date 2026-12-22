import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../../core/api/api-client.service';

export function getIstTodayString(): string {
  const now = new Date();
  const istOffsetMs = 19_800_000; // 5.5 hours in ms
  const istDate = new Date(now.getTime() + istOffsetMs);
  return istDate.toISOString().slice(0, 10);
}

export function shiftDate(dateStr: string, days: number): string {
  const d = new Date(dateStr + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const shiftIsoDate = shiftDate;

export const CANCELLATION_REASON_OPTIONS: ReadonlyArray<{ code: string; label: string }> = [
  { code: 'customer_requested', label: 'Customer requested cancellation' },
  { code: 'duplicate_booking', label: 'Duplicate booking' },
  { code: 'operational_issue', label: 'Operational / lab issue' },
  { code: 'payment_issue', label: 'Payment issue' },
  { code: 'changed_plans', label: 'Customer changed plans' },
  { code: 'booked_by_mistake', label: 'Booked by mistake' },
  { code: 'slot_not_suitable', label: 'Slot not suitable' },
  { code: 'found_another_lab', label: 'Found another lab' },
  { code: 'price_issue', label: 'Price issue' },
  { code: 'doctor_advised', label: 'Doctor advised' },
  { code: 'other', label: 'Other reason' },
];

export function cancelReasonLabel(code: string | null | undefined): string {
  if (!code) return 'Not specified';
  const match = CANCELLATION_REASON_OPTIONS.find((opt) => opt.code === code);
  if (match) return match.label;
  return code.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export interface GetStaffOrdersOptions {
  date?: string;
  from?: string;
  to?: string;
  status?: string;
  search?: string;
  /** Search in every date instead of the chosen ones: the newest bookings first, at most SEARCH_ALL_DATES_LIMIT. */
  allDates?: boolean;
  assignedToMe?: boolean;
}

/** What the server answers at most for a search in every date, and the fewest letters it takes. */
export const SEARCH_ALL_DATES_LIMIT = 100;
export const SEARCH_ALL_DATES_MIN_LENGTH = 3;

/** The canonical order statuses (apps/api/src/orders/rules/order-status.ts, OrderStatus). */
export const ORDER_STATUS_LABELS = {
  payment_pending: 'Payment Pending',
  confirmed: 'Confirmed',
  phlebotomist_assigned: 'Assigned',
  on_the_way: 'On The Way',
  arrived: 'Arrived',
  collected: 'Collected',
  received_by_lab: 'Received at Lab',
  processing: 'Processing',
  report_ready: 'Report Ready',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
  collection_failed: 'Collection Failed',
  recollection_required: 'Recollection Required',
} as const;

export type OrderStatus = keyof typeof ORDER_STATUS_LABELS;

export function orderStatusLabel(status: string): string {
  return (ORDER_STATUS_LABELS as Record<string, string>)[status] ?? codeLabel(status);
}

/** Turns a code word such as "sample_received" into "Sample received" for display. */
export function codeLabel(code: string | null | undefined): string {
  const words = (code ?? '').trim().replace(/[_-]+/g, ' ');
  return words ? words.charAt(0).toUpperCase() + words.slice(1).toLowerCase() : '';
}

/** Plain words for an order's payment state. */
export function paymentStatusLabel(status: string | null | undefined): string {
  switch (status) {
    case 'paid':
      return 'Paid';
    case 'due_at_collection':
      return 'Pay at collection';
    case 'payment_pending':
    case 'pending':
      return 'Online payment pending';
    case 'refunded':
      return 'Refunded';
    case 'partially_refunded':
      return 'Partly refunded';
    default:
      return codeLabel(status);
  }
}

/** Timeline event names: order states use the status words, anything else is spelled out. */
export function orderEventLabel(kind: string): string {
  return (ORDER_STATUS_LABELS as Record<string, string>)[kind] ?? codeLabel(kind);
}

export interface StaffOrderPatientDto {
  patient_id: string;
  patient_code: string;
  name: string;
  gender: string | null;
  date_of_birth: string | null;
  relation: string;
  test_names: string[];
}

export interface StaffRefundPart {
  status: 'pending' | 'failed' | 'settled' | 'manual_settled';
  paise: number;
  extra_payment: boolean;
}

export interface StaffOrderListItemDto {
  order_id: string;
  booking_ref: string;
  status: string;
  cancel_reason_code?: string | null;
  payment_status: string;
  payu_transaction_id?: string | null;
  refund_status?: 'pending' | 'submitted' | 'failed' | 'settled' | 'manual_settled' | null;
  refund_paise?: number;
  /** The refund returns a payment that did not pay for the booking: it came late, or twice. */
  refund_of_extra_payment?: boolean;
  /** Only when the refund is more than one thing, each with its own state. */
  refund_parts?: StaffRefundPart[];
  /** Order total in paise: the exact amount due at collection. */
  total_paise: number;
  slot: {
    slot_key: string;
    starts_at: string;
    ends_at: string;
  };
  address: {
    house: string;
    street: string;
    area: string;
    pincode: string;
    landmark: string | null;
    access_notes: string | null;
  };
  patients: StaffOrderPatientDto[];
  assigned_phlebotomist: {
    id: string;
    name: string;
  } | null;
  assigned_lab?: AssignedLabSummary;
}

export interface AssignedLabSummary {
  id: string;
  code: string;
  name: string;
  kind: 'own' | 'partner';
  active?: boolean;
}

export interface OrderLabMissingTest {
  catalog_item_id: string;
  code: string | null;
  name: string;
  reason: 'missing' | 'paused';
  parent_package_name?: string;
}

export interface OrderLabOptionDto {
  lab: AssignedLabSummary;
  is_current: boolean;
  eligible: boolean;
  estimated_total_paise: number | null;
  missing_tests: OrderLabMissingTest[];
  city?: string | null;
  pincode?: string | null;
  distance_km?: number | null;
  distance_basis?: 'exact' | 'pincode' | 'same_pincode' | 'unknown';
  /** The nearest eligible lab: a suggestion only, never pre-selected. */
  recommended?: boolean;
}

export interface OrderLabAssignmentHistoryItem {
  id: string;
  attempt: number;
  lab: AssignedLabSummary;
  reason: string | null;
  assigned_by: string;
  assigned_by_name: string | null;
  assigned_at: string;
}

export interface OrderLabAssignmentOptionsResult {
  kind: 'order_lab_assignment_options';
  order_id: string;
  booking_ref: string;
  attempt: number;
  can_assign: boolean;
  lock_reason: string | null;
  pricing_ist_date: string;
  current_lab: AssignedLabSummary;
  collection?: { pincode: string | null; area: string | null };
  history: OrderLabAssignmentHistoryItem[];
  labs: OrderLabOptionDto[];
}

export interface AssignOrderLabResult {
  kind: 'order_lab_assigned';
  order_id: string;
  attempt: number;
  changed: boolean;
  assigned_lab: AssignedLabSummary;
  assignment: OrderLabAssignmentHistoryItem | null;
  estimated_total_paise: number | null;
}

export interface StaffOrderTimelineEvent {
  id: string;
  kind: string;
  attempt: number;
  status_after: string;
  occurred_at: string;
  actor_type: string;
  actor_id: string | null;
  reason_code: string | null;
  expected_at: string | null;
  phlebotomist_user_id: string | null;
  slot_starts_at: string | null;
  slot_ends_at: string | null;
  /** The staff names behind the two ids; missing from an older server. */
  actor_name?: string | null;
  phlebotomist_name?: string | null;
}

export type BookingSampleStatus =
  'generated' | 'scanned_at_collection' | 'handed_over' | 'received' | 'rejected';

/** One sample of the booking and how far it has come. */
export interface StaffOrderSample {
  patient_id: string;
  attempt: number;
  code: string;
  status: BookingSampleStatus;
  collected_at: string | null;
  handed_over_at: string | null;
  received_at: string | null;
  rejected_at: string | null;
  rejection_reason: string | null;
}

const REPORT_STATUS_LABELS: Record<string, string> = {
  draft: 'Waiting for approval',
  released: 'Released',
  withdrawn: 'Withdrawn',
};

/** Where a person's report stands: the newest version that still counts. */
export function reportStatusLabel(patient: StaffOrderViewPatient): string {
  const versions = (patient.reports ?? []).flatMap((report) => report.versions);
  for (const status of ['released', 'draft', 'withdrawn']) {
    if (versions.some((version) => version.status === status)) {
      return REPORT_STATUS_LABELS[status]!;
    }
  }
  return 'No report yet';
}

/** Plain words for how far a sample has come, with the time of that step. */
export function sampleStep(sample: StaffOrderSample): { label: string; at: string | null } {
  switch (sample.status) {
    case 'rejected':
      return { label: 'Rejected by the lab', at: sample.rejected_at };
    case 'received':
      return { label: 'Received at the lab', at: sample.received_at };
    case 'handed_over':
      return { label: 'Handed over', at: sample.handed_over_at };
    case 'scanned_at_collection':
      return { label: 'Collected', at: sample.collected_at };
    default:
      return { label: 'Not collected yet', at: null };
  }
}

export interface StaffOrderViewPatient extends StaffOrderPatientDto {
  reports?: { channel: string; versions: { version: number; status: string }[] }[];
}

export interface StaffOrderView {
  order_id: string;
  booking_ref: string;
  status: string;
  cancel_reason_code?: string | null;
  payment_status: string;
  payu_transaction_id?: string | null;
  refund_status?: 'pending' | 'submitted' | 'failed' | 'settled' | 'manual_settled' | null;
  refund_paise?: number;
  /** The refund returns a payment that did not pay for the booking: it came late, or twice. */
  refund_of_extra_payment?: boolean;
  /** Only when the refund is more than one thing, each with its own state. */
  refund_parts?: StaffRefundPart[];
  /** Order total in paise: the exact amount due at collection. */
  total_paise: number;
  slot: {
    slot_key: string;
    starts_at: string;
    ends_at: string;
  };
  address: {
    house: string;
    street: string;
    area: string;
    pincode: string;
    landmark: string | null;
    access_notes: string | null;
  };
  patients: StaffOrderViewPatient[];
  events: StaffOrderTimelineEvent[];
  /** Only for the staff who call customers. */
  contact_phone?: string | null;
  phlebotomist?: { user_id: string; name: string; accepted_at: string | null } | null;
  samples?: StaffOrderSample[];
  assigned_lab?: AssignedLabSummary;
}

export interface StaffOrderEventRecordResult {
  kind: string;
  status?: string;
  payment_status?: string;
  reason?: string;
  expected_paise?: number;
  /** After cancelling a booking that was paid online: what goes back by itself; 0 means that finance has to check. */
  refund_paise?: number;
}

/** One open collection time, from the same list the customer sees (GET /slots). */
export interface CollectionSlot {
  id: string;
  starts_at: string;
  ends_at: string;
  capacity_left: number;
}

export interface CollectionSlotDay {
  day_key: string;
  slots: CollectionSlot[];
}

export interface StaffSlotChangeResult {
  kind: 'slot_changed' | 'slot_unavailable' | 'slot_change_not_allowed';
  change?: 'rescheduled' | 'recollection_booked';
  status?: string;
  slot_starts_at?: string;
  slot_ends_at?: string;
  reason?: string;
}

/** The visit failed or the lab rejected the sample: the booking waits for a new collection date. */
export function needsNewCollection(status: string): boolean {
  return status === 'collection_failed' || status === 'recollection_required';
}

/** The statuses in which the server gives a booking a new time (staffSlotChangeKind in the API). */
export function canChangeSlot(status: string): boolean {
  return status === 'confirmed' || status === 'phlebotomist_assigned' || needsNewCollection(status);
}

/**
 * Business refusals come back as HTTP 200 with a `kind` (idempotency layer, NotRememberedResult),
 * so a resolved request is not a success: only these two kinds are (WR-13).
 */
export function isRecorded(res: StaffOrderEventRecordResult | null | undefined): boolean {
  return res?.kind === 'event_recorded' || res?.kind === 'event_already_recorded';
}

/** Readable text for a 200 refusal of an order event. */
export function eventRefusalText(res: StaffOrderEventRecordResult | null | undefined): string {
  switch (res?.kind) {
    case 'phlebotomist_not_found':
      return 'That phlebotomist is no longer active, pick another.';
    case 'event_not_allowed':
      // The server says WHY. A booking whose sample tubes were generated is received tube by tube.
      if (res.reason === 'use_tube_scan') {
        return 'This booking has sample tubes: scan and receive them on the Samples screen.';
      }
      if (res.reason === 'report_released') {
        return 'A report of this booking is already released, so it cannot be cancelled. Book a new collection, or refund part of it under Finance.';
      }
      return 'This booking changed, refresh the list and try again.';
    case 'reason_not_listed':
      return 'That reason is not accepted for this booking.';
    case 'payment_amount_mismatch':
      return 'The amount does not match the order total.';
    default:
      return `The booking could not be updated${res?.kind ? ` (${res.kind})` : ''}.`;
  }
}

@Injectable({
  providedIn: 'root',
})
export class BookingsService {
  private readonly api = inject(ApiClient);

  async getOrders(
    dateOrOptions?: string | GetStaffOrdersOptions,
    status?: string,
    assignedToMe?: boolean,
  ): Promise<StaffOrderListItemDto[]> {
    const opts: GetStaffOrdersOptions =
      typeof dateOrOptions === 'object' && dateOrOptions !== null
        ? dateOrOptions
        : { date: dateOrOptions, status, assignedToMe };

    const params: Record<string, string> = {};
    const trimmedSearch = opts.search?.trim().slice(0, 80);
    if (opts.allDates && trimmedSearch) {
      // No date: the server then looks at every booking.
    } else if (opts.from && opts.to) {
      params['from'] = opts.from;
      params['to'] = opts.to;
    } else {
      params['date'] = opts.date || getIstTodayString();
    }
    if (opts.status && opts.status !== 'all') {
      params['status'] = opts.status;
    }
    if (trimmedSearch) {
      params['search'] = trimmedSearch;
    }
    if (opts.assignedToMe) {
      params['assigned_to_me'] = 'true';
    }

    return firstValueFrom(this.api.get<StaffOrderListItemDto[]>('/staff/orders', { params }));
  }

  async getOrderDetail(orderId: string): Promise<StaffOrderView> {
    return firstValueFrom(this.api.get<StaffOrderView>(`/staff/orders/${orderId}`));
  }

  async recordEvent(orderId: string, body: unknown): Promise<StaffOrderEventRecordResult> {
    return firstValueFrom(
      this.api.post<StaffOrderEventRecordResult>(`/staff/orders/${orderId}/events`, body, {
        idempotent: true,
      }),
    );
  }

  async getOpenSlots(pincode: string): Promise<CollectionSlotDay[]> {
    return firstValueFrom(this.api.get<CollectionSlotDay[]>('/slots', { params: { pincode } }));
  }

  async changeSlot(orderId: string, slotId: string): Promise<StaffSlotChangeResult> {
    return firstValueFrom(
      this.api.post<StaffSlotChangeResult>(
        `/staff/orders/${orderId}/slot-change`,
        { slot_id: slotId },
        { idempotent: true },
      ),
    );
  }

  async getLabAssignmentOptions(orderId: string): Promise<OrderLabAssignmentOptionsResult> {
    return firstValueFrom(
      this.api.get<OrderLabAssignmentOptionsResult>(
        `/staff/orders/${orderId}/lab-assignment/options`,
      ),
    );
  }

  async assignOrderLab(
    orderId: string,
    body: { lab_id: string; reason?: string | null },
  ): Promise<AssignOrderLabResult> {
    return firstValueFrom(
      this.api.post<AssignOrderLabResult>(`/staff/orders/${orderId}/lab-assignment`, body, {
        idempotent: true,
      }),
    );
  }
}
