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
} from '../../../shared/ui';
import { patientAgeText } from '../domain/lab-domain';
import type {
  LabCallerSignStatus,
  LabVerifyQueueEntry,
  VerifyQueueFilterStatus,
  VerifyQueueStatus,
} from '../models/lab-results.models';
import { LabResultsService } from '../services/lab-results.service';

@Component({
  selector: 'app-lab-verify-queue',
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
  ],
  host: { class: 'block h-full' },
  template: `
    <div class="admin-page admin-fixed">
      <div class="admin-page-header flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 class="font-bold text-surface-900">Verification &amp; Sign-off</h1>
          <p class="text-sm text-surface-600">
            Review entered results, verify critical flags, sign as a pathologist, and generate draft
            PDF reports.
          </p>
        </div>
        <ui-button
          label="Refresh"
          icon="pi pi-refresh"
          [outlined]="true"
          severity="secondary"
          [disabled]="loading()"
          (onClick)="loadQueue()"
        />
      </div>

      @if (callerStatus(); as cs) {
        @if (!cs.is_explicit_pathologist || !staffState.hasExplicitRole('pathologist')) {
          <div
            role="status"
            class="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            <strong>View only:</strong> Only staff with the Pathologist role can sign, create draft
            reports or reopen signed tests. A Super admin needs that role too.
          </div>
        } @else if (!cs.has_complete_credentials) {
          <div
            role="alert"
            class="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
          >
            <strong>Details missing:</strong>
            @if (isPartnerLab()) {
              Your lab administrator must fill in your signature title and registration number in My
              lab → Staff before you can sign.
            } @else {
              Fill in your qualifications and registration number in
              <a routerLink="/lab/signature" class="font-semibold underline">My signature</a> before
              you sign.
            }
          </div>
        }
      }

      <ui-card class="admin-list">
        <ui-card-header
          title="Verification queue"
          subtitle="Critical patients sorted first, then oldest"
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
              aria-label="Search verification queue"
              placeholder="Search booking ref, patient code, name, or tube code"
              [ngModel]="search()"
              (ngModelChange)="onSearchChange($event)"
              (keydown.enter)="loadQueue()"
              class="h-10 w-full rounded-xl border border-surface-300 bg-surface-0 pl-9 pr-3 text-sm text-surface-900 focus:border-primary-600 focus:outline-none focus:ring-2 focus:ring-primary-100"
            />
          </label>

          <select
            aria-label="Verification status"
            [ngModel]="statusFilter()"
            (ngModelChange)="onStatusChange($event)"
            class="h-10 rounded-xl border border-surface-300 bg-surface-0 px-3 text-sm text-surface-900"
          >
            <option value="all">All needing review</option>
            <option value="awaiting_sign_off">Awaiting sign-off</option>
            <option value="ready_for_verify">Ready for verification</option>
            <option value="partially_signed">Partially signed</option>
            <option value="signed_missing_report">Signed, report not created</option>
            <option value="draft_ready">Draft ready</option>
            <option value="reopened">Reopened corrections</option>
          </select>

          <button
            type="button"
            data-testid="critical-only-toggle"
            [attr.aria-pressed]="criticalOnly()"
            (click)="toggleCriticalOnly()"
            [class]="
              criticalOnly()
                ? 'h-10 inline-flex items-center gap-1.5 rounded-xl border border-red-700 bg-red-700 px-3 text-xs font-semibold text-surface-0 transition-colors'
                : 'h-10 inline-flex items-center gap-1.5 rounded-xl border border-surface-300 bg-surface-0 px-3 text-xs font-medium text-surface-800 hover:bg-surface-50 transition-colors'
            "
          >
            <i class="pi pi-exclamation-triangle text-xs" aria-hidden="true"></i>
            <span>Critical only</span>
          </button>
        </div>

        @if (loading()) {
          <p role="status" class="px-4 py-12 text-center text-sm text-surface-600">
            Loading verification queue…
          </p>
        } @else if (errorMessage()) {
          <div role="alert" class="space-y-3 px-4 py-12 text-center text-sm text-red-700">
            <p>{{ errorMessage() }}</p>
            <ui-button label="Retry" size="small" [outlined]="true" (onClick)="loadQueue()" />
          </div>
        } @else {
          <div class="admin-list-scroll" tabindex="0" role="region" aria-label="Patients to verify">
            <table
              aria-label="Verification queue"
              [class]="tableStyles.table + ' admin-line-table'"
            >
              <colgroup>
                <col style="width: 10.8%" />
                <col style="width: 10.4%" />
                <col style="width: 16%" />
                <col style="width: 16.4%" />
                <col style="width: 20.2%" />
                <col style="width: 12.8%" />
                <col style="width: 13.4%" />
              </colgroup>
              <thead [class]="tableStyles.thead">
                <tr>
                  <th scope="col" [class]="tableStyles.th">Booking ref</th>
                  <th scope="col" [class]="tableStyles.th">Tubes</th>
                  <th scope="col" [class]="tableStyles.th">Patient</th>
                  <th scope="col" [class]="tableStyles.th">Tests</th>
                  <th scope="col" [class]="tableStyles.th">Flags &amp; notices</th>
                  <th scope="col" [class]="tableStyles.th">Queue status</th>
                  <th scope="col" [class]="tableStyles.thRight">Action</th>
                </tr>
              </thead>
              <tbody [class]="tableStyles.tbody">
                @if (items().length === 0) {
                  <tr
                    ui-empty-row
                    [colSpan]="7"
                    icon="pi pi-check-circle"
                    message="No patients are awaiting pathologist verification."
                    hint="Clear filters to see all queued patients."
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
                      <td data-label="Booking ref" [class]="tableStyles.td">
                        <div class="font-mono text-xs font-semibold text-surface-900">
                          {{ item.booking_ref }}
                        </div>
                        @if (item.current_attempt > 1) {
                          <div class="mt-0.5">
                            <ui-status-badge
                              status="in_progress"
                              [label]="'Attempt ' + item.current_attempt"
                            />
                          </div>
                        }
                      </td>
                      <td
                        data-label="Tubes"
                        [class]="tableStyles.td + ' font-mono text-xs text-surface-600'"
                      >
                        @for (tube of item.tube_codes; track tube) {
                          <span class="block">{{ tube }}</span>
                        }
                      </td>
                      <td data-label="Patient" [class]="tableStyles.td">
                        <ui-patient-cell
                          [name]="item.patient_name"
                          [ageLabel]="ageText(item)"
                          [gender]="item.gender"
                          [patientCode]="item.patient_code"
                        />
                      </td>
                      <td data-label="Tests" [class]="tableStyles.td">
                        <span class="admin-line-text" [title]="testText(item)">{{
                          testText(item)
                        }}</span>
                        @if (
                          item.signed_test_count > 0 &&
                          item.signed_test_count < item.bench_test_count
                        ) {
                          <div class="text-[11px] text-surface-600 tabular-nums">
                            Signed: {{ item.signed_test_count }}/{{ item.bench_test_count }}
                          </div>
                        }
                        @if (item.not_set_up_count > 0) {
                          <div class="text-[11px] text-surface-600">
                            {{ item.not_set_up_count }} not set up
                          </div>
                        }
                      </td>
                      <td data-label="Flags &amp; notices" [class]="tableStyles.td">
                        <div class="flex flex-wrap gap-1">
                          @if (item.is_correcting_released_report) {
                            <ui-status-badge
                              status="draft"
                              label="A released report is being corrected"
                            />
                          }
                          @if (item.has_critical) {
                            <ui-status-badge
                              status="critical"
                              [label]="'Critical (' + item.critical_count + ')'"
                            />
                          }
                          @if (item.has_abnormal) {
                            <ui-status-badge
                              status="high"
                              [label]="'Out of range (' + item.abnormal_count + ')'"
                            />
                          }
                          @if (item.not_assessed_count > 0) {
                            <ui-status-badge
                              status="not_assessed"
                              [label]="item.not_assessed_count + ' not assessed'"
                            />
                          }
                          @if (item.unapproved_parameter_codes.length > 0) {
                            <ui-status-badge
                              status="unverified"
                              [label]="
                                'Unapproved ranges (' + item.unapproved_parameter_codes.length + ')'
                              "
                            />
                          }
                          @if (item.has_own_entered_conflict) {
                            <ui-status-badge status="partially_signed" label="Own entry conflict" />
                          }
                        </div>
                      </td>
                      <td data-label="Queue status" [class]="tableStyles.td">
                        <ui-status-badge
                          [status]="item.queue_status"
                          [label]="statusLabel(item.queue_status)"
                        />
                      </td>
                      <td data-label="Action" [class]="tableStyles.tdRight">
                        <a
                          [routerLink]="[
                            labBasePath() + '/verify',
                            item.order_id,
                            item.patient_row_id,
                          ]"
                          class="inline-flex items-center gap-1.5 rounded-lg bg-primary-700 px-3 py-1.5 text-xs font-semibold text-surface-0 hover:bg-primary-800 transition-colors"
                        >
                          <span>Review &amp; verify</span>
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
            <div class="flex justify-center border-t border-surface-200 px-4 py-2">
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
export class LabVerifyQueueComponent implements OnInit {
  readonly tableStyles = UI_TABLE_STYLES;
  readonly ageText = patientAgeText;
  private readonly resultsService = inject(LabResultsService);
  private readonly route = inject(ActivatedRoute, { optional: true });
  readonly staffState = inject(StaffStateService);
  readonly isPartnerLab = computed(() => Boolean(this.staffState.isPartnerLab?.()));
  readonly labBasePath = computed(() => (this.isPartnerLab() ? '/my-lab' : '/lab'));
  private readonly destroyRef = inject(DestroyRef);
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private requestSeq = 0;

  readonly loading = signal(true);
  readonly loadingMore = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly loadMoreError = signal<string | null>(null);
  readonly items = signal<LabVerifyQueueEntry[]>([]);
  readonly nextCursor = signal<string | null>(null);
  readonly callerStatus = signal<LabCallerSignStatus | null>(null);
  readonly search = signal('');
  readonly statusFilter = signal<VerifyQueueFilterStatus>('all');
  readonly criticalOnly = signal(false);

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => {
      if (this.searchTimer !== null) clearTimeout(this.searchTimer);
    });
    const rawStatus = this.route?.snapshot.queryParamMap.get('status');
    if (
      rawStatus === 'all' ||
      rawStatus === 'awaiting_sign_off' ||
      rawStatus === 'ready_for_verify' ||
      rawStatus === 'partially_signed' ||
      rawStatus === 'signed_missing_report' ||
      rawStatus === 'draft_ready' ||
      rawStatus === 'reopened'
    ) {
      this.statusFilter.set(rawStatus);
    }
    const rawCritical = this.route?.snapshot.queryParamMap.get('critical');
    if (rawCritical === 'true') {
      this.criticalOnly.set(true);
    } else if (rawCritical === 'false') {
      this.criticalOnly.set(false);
    }
    void this.loadQueue();
  }

  onSearchChange(value: string): void {
    this.search.set(value);
    if (this.searchTimer !== null) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.searchTimer = null;
      void this.loadQueue();
    }, 250);
  }

  onStatusChange(value: VerifyQueueFilterStatus): void {
    this.statusFilter.set(value);
    void this.loadQueue();
  }

  toggleCriticalOnly(): void {
    this.criticalOnly.update((prev) => !prev);
    void this.loadQueue();
  }

  displayTestNames(item: LabVerifyQueueEntry): string[] {
    const names = item.test_names ?? [];
    return names.length > 0 ? names : (item.not_set_up_test_names ?? []);
  }

  testText(item: LabVerifyQueueEntry): string {
    return this.displayTestNames(item).join(', ') || '—';
  }

  async loadQueue(): Promise<void> {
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
        this.resultsService.listVerifyQueue({
          search: this.search(),
          status: this.statusFilter(),
          critical: this.criticalOnly() ? true : undefined,
          limit: 50,
        }),
      );
      if (seq !== this.requestSeq) return;
      this.items.set(res.items);
      this.nextCursor.set(res.next_cursor);
      this.callerStatus.set(res.caller_sign_status);
    } catch (err) {
      if (seq !== this.requestSeq) return;
      this.errorMessage.set(errorText(err, 'Failed to load verification queue.'));
    } finally {
      if (seq === this.requestSeq) {
        this.loading.set(false);
      }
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
        this.resultsService.listVerifyQueue({
          search: this.search(),
          status: this.statusFilter(),
          critical: this.criticalOnly() ? true : undefined,
          limit: 50,
          cursor,
        }),
      );
      if (seq !== this.requestSeq) return;
      this.items.update((prev) => [...prev, ...res.items]);
      this.nextCursor.set(res.next_cursor);
    } catch (err) {
      if (seq !== this.requestSeq) return;
      this.loadMoreError.set(errorText(err, 'Failed to load more verification rows.'));
    } finally {
      if (seq === this.requestSeq) {
        this.loadingMore.set(false);
      }
    }
  }

  statusLabel(status: VerifyQueueStatus): string {
    switch (status) {
      case 'ready_for_verify':
        return 'Ready for verify';
      case 'partially_signed':
        return 'Partially signed';
      case 'signed_missing_report':
        return 'Signed, report not created';
      case 'draft_ready':
        return 'Draft ready';
    }
  }

  statusSeverity(status: VerifyQueueStatus): 'info' | 'warn' | 'danger' | 'success' {
    switch (status) {
      case 'ready_for_verify':
        return 'info';
      case 'partially_signed':
        return 'warn';
      case 'signed_missing_report':
        return 'danger';
      case 'draft_ready':
        return 'success';
    }
  }
}
