import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { DispatchService, DispatchTodayResult, DispatchVisit } from './dispatch.service';
import { AssignLabModalComponent } from '../bookings/components/assign-lab-modal/assign-lab-modal.component';
import {
  ChangeSlotBooking,
  ChangeSlotModalComponent,
} from '../bookings/components/change-slot-modal/change-slot-modal.component';
import { canChangeSlot, needsNewCollection } from '../bookings/services/bookings.service';
import { NotCollectedModalComponent } from '../field/components/not-collected-modal/not-collected-modal.component';
import { AssignPhlebotomistModalComponent } from './assign-phlebotomist-modal.component';
import { errorText } from '../../core/api/error-text';

export function getIstTodayString(date: Date = new Date()): string {
  const istOffsetMs = 19_800_000; // 5.5 hours in ms (+05:30)
  const istDate = new Date(date.getTime() + istOffsetMs);
  return istDate.toISOString().slice(0, 10);
}

import { isAssignableStatus } from './assignable-status';
@Component({
  selector: 'app-dispatch-today',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    AssignPhlebotomistModalComponent,
    AssignLabModalComponent,
    ChangeSlotModalComponent,
    NotCollectedModalComponent,
  ],
  templateUrl: './dispatch-today.component.html',
})
export class DispatchTodayComponent implements OnInit {
  private readonly dispatchService = inject(DispatchService);
  private readonly route = inject(ActivatedRoute, { optional: true });

  readonly isLoading = signal<boolean>(false);
  readonly errorMessage = signal<string>('');
  readonly todayData = signal<DispatchTodayResult | null>(null);

  readonly activeTab = signal<
    'unassigned' | 'late' | 'unreceived' | 'needs_new_date' | 'inactive_lab' | 'tomorrow'
  >('unassigned');
  readonly successMessage = signal<string>('');

  readonly assignModalVisible = signal<boolean>(false);
  readonly assigningVisit = signal<DispatchVisit | null>(null);
  readonly assignLabModalVisible = signal<boolean>(false);
  readonly assigningLabOrderId = signal<string | null>(null);
  readonly changeSlotVisible = signal<boolean>(false);
  readonly changeSlotBooking = signal<ChangeSlotBooking | null>(null);
  readonly notCollectedVisible = signal<boolean>(false);
  readonly notCollectedVisit = signal<DispatchVisit | null>(null);
  readonly needsNewCollection = needsNewCollection;

  ngOnInit(): void {
    const requestedTab = this.route?.snapshot?.queryParamMap?.get('tab');
    if (
      requestedTab === 'inactive_lab' ||
      requestedTab === 'needs_new_date' ||
      requestedTab === 'tomorrow'
    ) {
      this.activeTab.set(requestedTab);
    }
    void this.loadToday();
  }

  async loadToday(): Promise<void> {
    this.isLoading.set(true);
    this.errorMessage.set('');
    try {
      const data = await this.dispatchService.getTodayMetrics();
      this.todayData.set(data);
    } catch (err: unknown) {
      this.errorMessage.set(errorText(err, 'Failed to load dispatch operational data'));
    } finally {
      this.isLoading.set(false);
    }
  }

  /** Hidden once the sample is collected: the server refuses an assignment after that. */
  canAssign(visit: DispatchVisit): boolean {
    return isAssignableStatus(visit.status);
  }

  openAssignModal(visit: DispatchVisit): void {
    this.assigningVisit.set(visit);
    this.assignModalVisible.set(true);
  }

  canAssignLab(visit: DispatchVisit): boolean {
    return ![
      'cancelled',
      'refunded',
      'payment_pending',
      'received_by_lab',
      'processing',
      'report_ready',
      'recollection_required',
    ].includes(visit.status);
  }

  openAssignLabModal(visit: DispatchVisit): void {
    this.assigningLabOrderId.set(visit.order_id);
    this.assignLabModalVisible.set(true);
  }

  async onAssigned(): Promise<void> {
    await this.loadToday();
  }

  /** The visit's own day in India, also when the work was left over from an earlier day. */
  visitDay(visit: DispatchVisit): string {
    return getIstTodayString(new Date(visit.slot_starts_at));
  }

  /** The day the assign window counts visits for: tomorrow for a later visit, else the day's roster. */
  assignDay(): string {
    const today = this.todayData()?.date ?? '';
    const visit = this.assigningVisit();
    if (!visit) return today;
    const day = this.visitDay(visit);
    return day > today ? day : today;
  }

  isOtherDay(visit: DispatchVisit): boolean {
    return this.visitDay(visit) !== this.todayData()?.date;
  }

  canGiveNewTime(visit: DispatchVisit): boolean {
    return canChangeSlot(visit.status);
  }

  openChangeSlot(visit: DispatchVisit): void {
    this.changeSlotBooking.set({
      order_id: visit.order_id,
      booking_ref: visit.booking_ref,
      status: visit.status,
      pincode: visit.address.pincode,
      slot_starts_at: visit.slot_starts_at,
    });
    this.changeSlotVisible.set(true);
  }

  async onSlotChanged(message: string): Promise<void> {
    this.successMessage.set(message);
    await this.loadToday();
  }

  /** Someone set out and the visit never ended: record that first, then a new collection can be booked. */
  canMarkNotCollected(visit: DispatchVisit): boolean {
    return visit.is_late && (visit.status === 'on_the_way' || visit.status === 'arrived');
  }

  openNotCollected(visit: DispatchVisit): void {
    this.notCollectedVisit.set(visit);
    this.notCollectedVisible.set(true);
  }

  async onNotCollected(): Promise<void> {
    this.successMessage.set('Recorded as not collected. Book the new collection next.');
    this.activeTab.set('needs_new_date');
    await this.loadToday();
  }
}
