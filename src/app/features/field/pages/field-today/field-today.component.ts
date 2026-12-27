import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import {
  FieldService,
  FieldVisit,
  FieldVisitAddress,
  FieldVisitTest,
  ageAndSex,
} from '../../services/field.service';
import { orderStatusLabel } from '../../../bookings/services/bookings.service';
import { CollectPaymentModalComponent } from '../../components/collect-payment-modal/collect-payment-modal.component';
import { NotCollectedModalComponent } from '../../components/not-collected-modal/not-collected-modal.component';
import { AddPersonModalComponent } from '../../add-person-modal.component';
import { TubeScanModalComponent } from '../../tube-scan-modal.component';
import { errorText } from '../../../../core/api/error-text';
import { FieldDateBarComponent } from '../../components/field-date-bar/field-date-bar.component';
import { formatFieldDate, istToday } from '../../field-date';
import { ofEarlierDay } from '../../late-visit';
import { refusalText } from '../../refusal-text';
import { isAssignableStatus } from '../../../dispatch/assignable-status';

/** Minutes the collector can pick for 'On the Way' (the API accepts 1 to 180). */
export const ETA_CHOICES = [10, 15, 20, 30, 45, 60] as const;
const DEFAULT_ETA = 15;

@Component({
  selector: 'app-field-today',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    CollectPaymentModalComponent,
    NotCollectedModalComponent,
    TubeScanModalComponent,
    AddPersonModalComponent,
    FieldDateBarComponent,
  ],
  templateUrl: './field-today.component.html',
})
export class FieldTodayComponent implements OnInit {
  readonly statusText = orderStatusLabel;
  private readonly fieldService = inject(FieldService);

  /** IST today, fixed when the screen opens. */
  readonly today = istToday();
  /** The day being shown. Work is done on the day; a visit of a later day can already be accepted. */
  readonly viewDate = signal<string>(this.today);
  readonly isToday = computed(() => this.viewDate() === this.today);
  readonly viewTitle = computed(() =>
    this.isToday() ? "Today's Visits" : `Visits on ${formatFieldDate(this.viewDate())}`,
  );

  readonly visits = signal<FieldVisit[]>([]);
  /** The date the shown visits were loaded for; null while nothing valid is shown (audit I2). */
  readonly loadedDate = signal<string | null>(null);
  /** Actions are allowed only on today's visits that were loaded for the date on screen. */
  readonly canAct = computed(() => this.isToday() && this.loadedDate() === this.viewDate());
  /** A visit is accepted on its day or before it, never afterwards. */
  readonly canAccept = computed(
    () => this.viewDate() >= this.today && this.loadedDate() === this.viewDate(),
  );
  readonly etaChoices = ETA_CHOICES;
  private readonly etaByOrder = signal<Record<string, number>>({});
  private loadSeq = 0;
  readonly isLoading = signal<boolean>(false);
  readonly errorMessage = signal<string>('');
  readonly successMessage = signal<string>('');
  readonly actionInProgressOrderId = signal<string | null>(null);

  // Modal states
  readonly paymentModalVisible = signal<boolean>(false);
  readonly selectedVisitForPayment = signal<FieldVisit | null>(null);

  readonly notCollectedModalVisible = signal<boolean>(false);
  readonly selectedVisitForFailure = signal<FieldVisit | null>(null);

  readonly tubeScanModalVisible = signal<boolean>(false);
  readonly selectedVisitForTubes = signal<FieldVisit | null>(null);

  ngOnInit(): void {
    void this.loadVisits();
  }

  async loadVisits(): Promise<void> {
    const seq = ++this.loadSeq;
    const date = this.viewDate();
    this.isLoading.set(true);
    this.errorMessage.set('');
    try {
      const res = await this.fieldService.getTodayVisits(date);
      // A reply for an older request or another date is dropped.
      if (seq !== this.loadSeq) return;
      // By time, so that the late ones of earlier days come first; one that is done goes to the end.
      const doneLate = (v: FieldVisit) => Number(ofEarlierDay(v, date)?.isOpen === false);
      const sorted = [...res.visits].sort(
        (a, b) => doneLate(a) - doneLate(b) || a.slot_starts_at.localeCompare(b.slot_starts_at),
      );
      this.visits.set(sorted);
      this.loadedDate.set(date);
    } catch (err: unknown) {
      if (seq !== this.loadSeq) return;
      this.visits.set([]);
      this.loadedDate.set(null);
      const message = errorText(err, 'Failed to load visits');
      this.errorMessage.set(message);
    } finally {
      if (seq === this.loadSeq) this.isLoading.set(false);
    }
  }

  onDateChange(date: string): void {
    this.viewDate.set(date);
    this.successMessage.set('');
    this.visits.set([]);
    this.loadedDate.set(null);
    this.paymentModalVisible.set(false);
    this.notCollectedModalVisible.set(false);
    this.tubeScanModalVisible.set(false);
    this.addPersonVisible.set(false);
    void this.loadVisits();
  }

  etaFor(orderId: string): number {
    return this.etaByOrder()[orderId] ?? DEFAULT_ETA;
  }

  setEta(orderId: string, minutes: number): void {
    if (!(ETA_CHOICES as readonly number[]).includes(minutes)) return;
    this.etaByOrder.update((m) => ({ ...m, [orderId]: minutes }));
  }

  async acceptVisit(visit: FieldVisit): Promise<void> {
    if (!this.canAccept()) return;
    this.actionInProgressOrderId.set(visit.order_id);
    this.errorMessage.set('');
    this.successMessage.set('');

    try {
      const res = await this.fieldService.acceptVisit(visit.order_id);
      this.successMessage.set(`Visit for ${visit.booking_ref} accepted.`);
      // Update local state cleanly
      const updated = this.visits().map((v) =>
        v.order_id === visit.order_id ? { ...v, accepted_at: res.accepted_at } : v,
      );
      this.visits.set(updated);
    } catch (err: unknown) {
      this.errorMessage.set(errorText(err, 'Failed to accept visit'));
    } finally {
      this.actionInProgressOrderId.set(null);
    }
  }

  openPaymentModal(visit: FieldVisit): void {
    if (!this.canAct()) return;
    this.selectedVisitForPayment.set(visit);
    this.paymentModalVisible.set(true);
  }

  openNotCollectedModal(visit: FieldVisit): void {
    if (!this.canAct()) return;
    this.selectedVisitForFailure.set(visit);
    this.notCollectedModalVisible.set(true);
  }

  readonly addPersonOrderId = signal<string | null>(null);
  readonly addPersonVisible = signal(false);

  openAddPerson(visit: FieldVisit): void {
    if (!this.canAct()) return;
    this.addPersonOrderId.set(visit.order_id);
    this.addPersonVisible.set(true);
  }

  /** A booking was added at the door: show it among today's visits. */
  onPersonAdded(): void {
    void this.loadVisits();
  }

  openTubeModal(visit: FieldVisit): void {
    if (!this.canAct()) return;
    this.selectedVisitForTubes.set(visit);
    this.tubeScanModalVisible.set(true);
  }

  onCollectionSuccess(): void {
    this.successMessage.set('Collection and payment recorded successfully.');
    void this.loadVisits();
  }

  onNotCollectedSuccess(): void {
    this.successMessage.set('Collection failure recorded successfully.');
    void this.loadVisits();
  }

  onTubesUpdated(): void {
    void this.loadVisits();
  }

  canMarkOnTheWay(visit: FieldVisit): boolean {
    return (
      Boolean(visit.accepted_at) &&
      (['confirmed', 'phlebotomist_assigned'].includes(visit.status) ||
        visit.arrival_time_needed === true)
    );
  }

  canMarkArrived(visit: FieldVisit): boolean {
    return (
      Boolean(visit.accepted_at) &&
      ['confirmed', 'phlebotomist_assigned', 'on_the_way'].includes(visit.status)
    );
  }

  allTubesScanned(visit: FieldVisit): boolean {
    return (
      visit.tubes.length > 0 &&
      visit.tubes.every(
        (t) =>
          t.status === 'scanned_at_collection' ||
          t.status === 'received' ||
          t.status === 'handed_over',
      )
    );
  }

  canCollectAndPay(visit: FieldVisit): boolean {
    return (
      Boolean(visit.accepted_at) &&
      this.allTubesScanned(visit) &&
      ['arrived', 'on_the_way', 'phlebotomist_assigned', 'confirmed'].includes(visit.status)
    );
  }

  readonly ofEarlierDay = ofEarlierDay;

  /** Why there are no buttons on a visit that is not done. */
  viewOnlyText(visit: FieldVisit): string {
    if (this.canAccept()) return 'The other steps open on the day of the visit';
    return isAssignableStatus(visit.status)
      ? "Late: it is in today's list until it is done"
      : 'View only: visits can be acted on only on the day';
  }

  getPatientTests(visit: FieldVisit, patientRowId: string): FieldVisitTest[] {
    return visit.tests.filter((t) => t.patient_row_id === patientRowId);
  }

  readonly ageAndSex = ageAndSex;

  async markOnTheWay(visit: FieldVisit): Promise<void> {
    if (!this.canAct()) return;
    const minutes = this.etaFor(visit.order_id);
    this.actionInProgressOrderId.set(visit.order_id);
    this.errorMessage.set('');
    this.successMessage.set('');

    try {
      const res = await this.fieldService.recordEvent(visit.order_id, {
        kind: 'on_the_way',
        expected_in_minutes: minutes,
      });

      if (res.kind === 'event_recorded' || res.kind === 'event_already_recorded') {
        this.successMessage.set(
          `Status updated: On the way, arriving in about ${minutes} min (estimate).`,
        );
        await this.loadVisits();
      } else {
        this.errorMessage.set(refusalText('Unable to update status', res.kind));
      }
    } catch (err: unknown) {
      const message = errorText(err, 'Failed to update status');
      this.errorMessage.set(message);
    } finally {
      this.actionInProgressOrderId.set(null);
    }
  }

  async markArrived(visit: FieldVisit): Promise<void> {
    if (!this.canAct()) return;
    this.actionInProgressOrderId.set(visit.order_id);
    this.errorMessage.set('');
    this.successMessage.set('');

    try {
      const res = await this.fieldService.recordEvent(visit.order_id, {
        kind: 'arrived',
      });

      if (res.kind === 'event_recorded' || res.kind === 'event_already_recorded') {
        this.successMessage.set('Status updated: Arrived at customer location');
        await this.loadVisits();
      } else {
        this.errorMessage.set(refusalText('Unable to update status', res.kind));
      }
    } catch (err: unknown) {
      const message = errorText(err, 'Failed to update status');
      this.errorMessage.set(message);
    } finally {
      this.actionInProgressOrderId.set(null);
    }
  }

  getMapsLink(addr: FieldVisitAddress): string {
    if (
      typeof addr.latitude === 'number' &&
      Number.isFinite(addr.latitude) &&
      typeof addr.longitude === 'number' &&
      Number.isFinite(addr.longitude)
    ) {
      return `https://www.google.com/maps/search/?api=1&query=${addr.latitude},${addr.longitude}`;
    }
    const parts = [addr.house, addr.street, addr.area, addr.pincode].filter(Boolean);
    const query = encodeURIComponent(parts.join(', '));
    return `https://www.google.com/maps/search/?api=1&query=${query}`;
  }

  /** The booking was cancelled or refunded: the phlebotomist must not visit and nothing can be recorded. */
  isCancelled(visit: FieldVisit): boolean {
    return visit.status === 'cancelled' || visit.status === 'refunded';
  }

  /** The sample was collected and is already with the lab or further on. */
  isWithLab(visit: FieldVisit): boolean {
    return (
      visit.status === 'received_by_lab' ||
      visit.status === 'processing' ||
      visit.status === 'report_ready'
    );
  }

  getStatusClass(status: string): string {
    switch (status) {
      case 'collected':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'collection_failed':
      case 'cancelled':
        return 'bg-rose-50 text-rose-700 border-rose-200';
      case 'arrived':
        return 'bg-indigo-50 text-indigo-700 border-indigo-200';
      case 'on_the_way':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      default:
        return 'bg-blue-50 text-blue-700 border-blue-200';
    }
  }
}
