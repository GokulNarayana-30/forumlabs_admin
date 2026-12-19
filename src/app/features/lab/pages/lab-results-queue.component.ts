import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { errorText } from '../../../core/api/error-text';
import { StaffStateService } from '../../../core/state/staff-state.service';
import {
  UI_TABLE_STYLES,
  UiButtonComponent,
  UiCardComponent,
  UiCardHeaderComponent,
  UiEmptyRowComponent,
  UiPatientCellComponent,
  UiStatusBadgeComponent,
  UiTestNamesComponent,
} from '../../../shared/ui';
import { formatPatientAge } from '../domain/lab-domain';
import type {
  LabWorklistEntry,
  WorklistFilterStatus,
  WorklistStatus,
} from '../models/lab-results.models';
import { LabResultsService } from '../services/lab-results.service';

@Component({
  selector: 'app-lab-results-queue',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    UiButtonComponent,
    UiCardComponent,
    UiCardHeaderComponent,
    UiEmptyRowComponent,
    UiPatientCellComponent,
    UiStatusBadgeComponent,
    UiTestNamesComponent,
  ],
  template: `
    <div class="admin-page space-y-5">
      <div class="admin-page-header flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 class="font-bold text-surface-900">Result entry</h1>
          <p class="text-sm text-surface-600">
            Patients with samples received in the lab. Open a worksheet to enter or update bench
            results.
          </p>
        </div>
        <ui-button
          label="Refresh"
          icon="pi pi-refresh"
          [outlined]="true"
          severity="secondary"
          [disabled]="loading()"
          (onClick)="loadWorklist()"
        />
      </div>

      <ui-card>
        <ui-card-header
          title="Result entry worklist"
          subtitle="Current-attempt samples received at bench"
          [count]="items().length"
        />

        <div
          class="admin-toolbar flex flex-wrap items-center gap-2.5 border-b border-surface-200 bg-surface-0 p-3 sm:px-4"
        >
          <label class="relative min-w-0 flex-1 basis-56">
            <i
              class="pi pi-search pointer-events-none absolute left-3 top-3 text-sm text-surface-500"
              aria-hidden="true"
            ></i>
            <input
              type="search"
              aria-label="Search worklist"
              placeholder="Search booking ref, patient code, name, or tube code"
              [ngModel]="search()"
              (ngModelChange)="onSearchChange($event)"
              (keydown.enter)="loadWorklist()"
              class="h-10 w-full rounded-xl border border-surface-300 bg-surface-0 pl-9 pr-3 text-sm text-surface-900 focus:border-primary-600 focus:outline-none focus:ring-2 focus:ring-primary-100"
            />
          </label>

          <select
            aria-label="Worklist status"
            [ngModel]="statusFilter()"
            (ngModelChange)="onStatusChange($event)"
            class="h-10 rounded-xl border border-surface-300 bg-surface-0 px-3 text-sm text-surface-900"
          >
            <option value="all">All statuses</option>
            <option value="awaiting">Awaiting results</option>
            <option value="pending">Pending entry</option>
            <option value="in_progress">In progress</option>
            <option value="ready_for_verify">Ready for verification</option>
            <option value="signed">Signed</option>
          </select>
        </div>

        @if (loading()) {
          <p role="status" class="px-4 py-12 text-center text-sm text-surface-600">
            Loading result entry worklist…
          </p>
        } @else if (errorMessage()) {
          <div role="alert" class="space-y-3 px-4 py-12 text-center text-sm text-red-700">
            <p>{{ errorMessage() }}</p>
            <ui-button label="Retry" size="small" [outlined]="true" (onClick)="loadWorklist()" />
          </div>
        } @else {
          <div [class]="tableStyles.wrap">
            <table
              aria-label="Result entry worklist"
              [class]="tableStyles.table + ' admin-phone-cards'"
            >
              <thead [class]="tableStyles.thead">
                <tr>
                  <th scope="col" [class]="tableStyles.th">Booking &amp; tubes</th>
                  <th scope="col" [class]="tableStyles.th">Patient</th>
                  <th scope="col" [class]="tableStyles.th">Tests</th>
                  <th scope="col" [class]="tableStyles.th">Flags &amp; notices</th>
                  <th scope="col" [class]="tableStyles.th">Status</th>
                  <th scope="col" [class]="tableStyles.thRight">Action</th>
                </tr>
              </thead>
              <tbody [class]="tableStyles.tbody">
                @if (items().length === 0) {
                  <tr
                    ui-empty-row
                    [colSpan]="6"
                    icon="pi pi-inbox"
                    message="No patients are waiting for result entry."
                    hint="Adjust the status filter or search query if needed."
                  ></tr>
                } @else {
                  @for (item of items(); track item.order_id + ':' + item.patient_row_id) {
                    <tr
                      [class]="
                        item.has_critical
                          ? 'bg-red-50/40 hover:bg-red-50 transition-colors'
                          : tableStyles.tr
                      "
                    >
                      <td data-label="Booking &amp; tubes" [class]="tableStyles.td">
                        <div class="font-mono text-xs font-semibold text-surface-900">
                          {{ item.booking_ref }}
                        </div>
                        <div class="mt-0.5 font-mono text-xs text-surface-600">
                          @for (tube of item.tube_codes; track tube) {
                            <span class="block">{{ tube }}</span>
                          }
                        </div>
                        @if (item.current_attempt > 1) {
                          <div class="mt-1">
                            <ui-status-badge
                              status="in_progress"
                              [label]="'Attempt ' + item.current_attempt"
                            />
                          </div>
                        }
                      </td>
                      <td data-label="Patient" [class]="tableStyles.td">
                        <ui-patient-cell
                          [name]="item.patient_name"
                          [ageLabel]="formatAge(item.age_days)"
                          [gender]="item.gender"
                          [patientCode]="item.patient_code"
                        />
                      </td>
                      <td data-label="Tests" [class]="tableStyles.td">
                        <ui-test-names [names]="displayTestNames(item)" [max]="2" />
                        @if (item.not_set_up_count > 0) {
                          <div class="mt-1 text-xs text-surface-600">
                            {{ item.not_set_up_count }} not set up
                          </div>
                        }
                        @if (item.missing_item_count > 0) {
                          <div class="mt-0.5 text-xs font-medium text-amber-900">
                            {{ item.missing_item_count }} line missing item link
                          </div>
                        }
                      </td>
                      <td data-label="Flags &amp; notices" [class]="tableStyles.td">
                        <div class="flex flex-wrap gap-1.5">
                          @if (item.is_correcting_released_report) {
                            <ui-status-badge
                              status="draft"
                              label="A released report is being corrected"
                            />
                          }
                          @if (item.has_critical) {
                            <ui-status-badge status="critical" label="Critical value" />
                          } @else if (item.has_abnormal) {
                            <ui-status-badge status="high" label="Out of range" />
                          }
                        </div>
                      </td>
                      <td data-label="Status" [class]="tableStyles.td">
                        <ui-status-badge
                          [status]="item.worklist_status"
                          [label]="statusLabel(item.worklist_status)"
                        />
                      </td>
                      <td data-label="Action" [class]="tableStyles.tdRight">
                        <a
                          [routerLink]="[
                            labBasePath() + '/results',
                            item.order_id,
                            item.patient_row_id,
                          ]"
                          class="inline-flex items-center gap-1.5 rounded-lg bg-primary-700 px-3 py-1.5 text-xs font-semibold text-surface-0 hover:bg-primary-800 transition-colors"
                        >
                          <span>{{
                            item.worklist_status === 'signed' ? 'View results' : 'Enter results'
                          }}</span>
                          <i class="pi pi-arrow-right text-[10px]" aria-hidden="true"></i>
                        </a>
                      </td>
                    </tr>
                  }
                }
              </tbody>
            </table>
          </div>
          @if (loadMoreError(); as err) {
            <div
              role="alert"
              class="border-t border-surface-200 px-4 py-3 text-center text-xs text-red-700"
            >
              {{ err }}
            </div>
          }
          @if (nextCursor()) {
            <div class="flex justify-center border-t border-surface-200 px-4 py-3">
              <ui-button
                [label]="loadingMore() ? 'Loading…' : 'Load more'"
                [loading]="loadingMore()"
                [outlined]="true"
                severity="secondary"
                [disabled]="loadingMore()"
                (onClick)="loadMore()"
              />
            </div>
          }
        }
      </ui-card>
    </div>
  `,
})
export class LabResultsQueueComponent implements OnInit {
  readonly tableStyles = UI_TABLE_STYLES;
  private readonly resultsService = inject(LabResultsService);
  private readonly staffState = inject(StaffStateService, { optional: true });
  private readonly route = inject(ActivatedRoute, { optional: true });
  readonly labBasePath = computed(() => (this.staffState?.isPartnerLab?.() ? '/my-lab' : '/lab'));
  private readonly destroyRef = inject(DestroyRef);
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private requestSeq = 0;

  readonly loading = signal(true);
  readonly loadingMore = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly loadMoreError = signal<string | null>(null);
  readonly items = signal<LabWorklistEntry[]>([]);
  readonly nextCursor = signal<string | null>(null);
  readonly search = signal('');
  readonly statusFilter = signal<WorklistFilterStatus>('all');

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => {
      if (this.searchTimer !== null) clearTimeout(this.searchTimer);
    });
    const rawStatus = this.route?.snapshot.queryParamMap.get('status');
    if (
      rawStatus === 'all' ||
      rawStatus === 'awaiting' ||
      rawStatus === 'pending' ||
      rawStatus === 'in_progress' ||
      rawStatus === 'ready_for_verify' ||
      rawStatus === 'signed'
    ) {
      this.statusFilter.set(rawStatus);
    }
    void this.loadWorklist();
  }

  onSearchChange(value: string): void {
    this.search.set(value);
    if (this.searchTimer !== null) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.searchTimer = null;
      void this.loadWorklist();
    }, 250);
  }

  onStatusChange(value: WorklistFilterStatus): void {
    this.statusFilter.set(value);
    void this.loadWorklist();
  }

  async loadWorklist(): Promise<void> {
    if (this.searchTimer !== null) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
    const seq = ++this.requestSeq;
    this.loading.set(true);
    this.errorMessage.set(null);
    this.loadMoreError.set(null);
    try {
      const res = await firstValueFrom(
        this.resultsService.listWorklist({
          search: this.search(),
          status: this.statusFilter(),
          limit: 50,
        }),
      );
      if (seq !== this.requestSeq) return;
      this.items.set(res.items);
      this.nextCursor.set(res.next_cursor ?? null);
    } catch (err) {
      if (seq !== this.requestSeq) return;
      this.errorMessage.set(errorText(err, 'Could not load lab worklist.'));
    } finally {
      if (seq === this.requestSeq) this.loading.set(false);
    }
  }

  async loadMore(): Promise<void> {
    const cursor = this.nextCursor();
    if (!cursor || this.loadingMore() || this.loading()) return;
    const seq = this.requestSeq;
    this.loadingMore.set(true);
    this.loadMoreError.set(null);
    try {
      const res = await firstValueFrom(
        this.resultsService.listWorklist({
          search: this.search(),
          status: this.statusFilter(),
          limit: 50,
          cursor,
        }),
      );
      if (seq !== this.requestSeq) return;
      this.items.update((prev) => [...prev, ...res.items]);
      this.nextCursor.set(res.next_cursor ?? null);
    } catch (err) {
      if (seq !== this.requestSeq) return;
      this.loadMoreError.set(errorText(err, 'Could not load more worklist entries.'));
    } finally {
      if (seq === this.requestSeq) this.loadingMore.set(false);
    }
  }

  displayTestNames(item: LabWorklistEntry): string[] {
    const names = item.test_names ?? [];
    return names.length > 0 ? names : (item.not_set_up_test_names ?? []);
  }

  formatAge(ageDays: number): string {
    return formatPatientAge(ageDays);
  }

  statusLabel(status: WorklistStatus): string {
    switch (status) {
      case 'pending':
        return 'Pending';
      case 'in_progress':
        return 'In progress';
      case 'ready_for_verify':
        return 'Entered';
      case 'signed':
        return 'Signed';
    }
  }

  statusSeverity(status: WorklistStatus): 'secondary' | 'info' | 'warn' | 'success' {
    switch (status) {
      case 'pending':
        return 'secondary';
      case 'in_progress':
        return 'info';
      case 'ready_for_verify':
        return 'warn';
      case 'signed':
        return 'success';
    }
  }
}
