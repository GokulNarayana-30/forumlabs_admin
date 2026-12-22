import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterModule } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { errorText } from '../../../core/api/error-text';
import {
  UI_TABLE_STYLES,
  UiButtonComponent,
  UiCardComponent,
  UiCardHeaderComponent,
  UiEmptyRowComponent,
  UiPatientCellComponent,
  UiStatCardComponent,
  UiStatusBadgeComponent,
  UiTestNamesComponent,
} from '../../../shared/ui';
import { patientAgeText } from '../domain/lab-domain';
import type { LabHomeResponse, LabWorklistEntry } from '../models/lab-results.models';
import { LabResultsService } from '../services/lab-results.service';

@Component({
  selector: 'app-lab-home',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    UiButtonComponent,
    UiCardComponent,
    UiCardHeaderComponent,
    UiEmptyRowComponent,
    UiPatientCellComponent,
    UiStatCardComponent,
    UiStatusBadgeComponent,
    UiTestNamesComponent,
  ],
  template: `
    <div class="admin-page space-y-5">
      <div class="admin-page-header flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 class="font-bold text-surface-900">Lab home</h1>
          <p class="text-sm text-surface-600">
            Live bench workload across sample receipt, result entry, verification, and draft reports
            @if (home(); as h) {
              <span> · {{ h.date }} (IST)</span>
            }
          </p>
        </div>
        <ui-button
          label="Refresh"
          icon="pi pi-refresh"
          [outlined]="true"
          severity="secondary"
          [disabled]="loading()"
          (onClick)="load()"
        />
      </div>

      @if (loading() && !home()) {
        <ui-card>
          <p role="status" class="px-4 py-12 text-center text-sm text-surface-600">
            Loading lab overview…
          </p>
        </ui-card>
      } @else if (errorMessage() && !home()) {
        <ui-card>
          <div role="alert" class="space-y-3 px-4 py-12 text-center text-sm text-red-700">
            <p>{{ errorMessage() }}</p>
            <ui-button label="Retry" size="small" [outlined]="true" (onClick)="load()" />
          </div>
        </ui-card>
      } @else if (home(); as data) {
        @if (errorMessage()) {
          <div
            role="alert"
            class="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <span>{{ errorMessage() }}</span>
            <ui-button label="Retry" size="small" [outlined]="true" (onClick)="load()" />
          </div>
        }

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          <ui-stat-card
            label="Samples to receive"
            [value]="data.counts.samples_to_receive"
            hint="Collected & handed-over tubes (all days)"
            icon="pi pi-inbox"
            [tone]="data.counts.samples_to_receive > 0 ? 'amber' : 'neutral'"
            link="/samples"
            [queryParams]="{ tab: 'list', stage: 'to_receive' }"
          />
          <ui-stat-card
            label="Awaiting results"
            [value]="data.counts.awaiting_results"
            hint="Pending & in-progress patients"
            icon="pi pi-pen-to-square"
            [tone]="data.counts.awaiting_results > 0 ? 'purple' : 'neutral'"
            link="/lab/results"
            [queryParams]="{ status: 'awaiting' }"
          />
          <ui-stat-card
            label="Awaiting sign-off"
            [value]="data.counts.awaiting_sign_off"
            hint="Ready for pathologist review"
            icon="pi pi-check-circle"
            [tone]="data.counts.awaiting_sign_off > 0 ? 'purple' : 'neutral'"
            link="/lab/verify"
            [queryParams]="{ status: 'awaiting_sign_off' }"
          />
          <ui-stat-card
            label="Critical results"
            [value]="data.counts.critical_results"
            hint="Flagged for urgent review"
            icon="pi pi-exclamation-triangle"
            [tone]="data.counts.critical_results > 0 ? 'red' : 'neutral'"
            link="/lab/verify"
            [queryParams]="{ critical: 'true' }"
          />
          <ui-stat-card
            label="Reports not created"
            [value]="data.counts.reports_not_created"
            hint="Signed tests needing draft PDF"
            icon="pi pi-file-pdf"
            [tone]="data.counts.reports_not_created > 0 ? 'amber' : 'neutral'"
            link="/lab/verify"
            [queryParams]="{ status: 'signed_missing_report' }"
          />
        </div>

        <ui-card>
          <ui-card-header
            title="Latest patients in lab"
            subtitle="Most recent received orders needing result entry, verification, or report creation"
            [count]="data.latest_patients.length"
          >
            <a
              routerLink="/lab/results"
              class="inline-flex items-center gap-1 rounded-lg border border-surface-300 bg-surface-0 px-3 py-1.5 text-xs font-medium text-surface-800 hover:bg-surface-50 transition-colors"
            >
              <span>All result entry</span>
              <i class="pi pi-arrow-right text-[10px]" aria-hidden="true"></i>
            </a>
          </ui-card-header>

          <div [class]="tableStyles.wrap">
            <table
              [class]="tableStyles.table + ' admin-phone-cards'"
              aria-label="Latest patients in lab"
            >
              <thead [class]="tableStyles.thead">
                <tr>
                  <th scope="col" [class]="tableStyles.th">Booking &amp; samples</th>
                  <th scope="col" [class]="tableStyles.th">Patient</th>
                  <th scope="col" [class]="tableStyles.th">Tests</th>
                  <th scope="col" [class]="tableStyles.th">Status</th>
                  <th scope="col" [class]="tableStyles.thRight">Action</th>
                </tr>
              </thead>
              <tbody [class]="tableStyles.tbody">
                @if (data.latest_patients.length === 0) {
                  <tr
                    ui-empty-row
                    [colSpan]="5"
                    icon="pi pi-check-circle"
                    message="No active lab work right now."
                    hint="Samples received in the lab will appear here automatically."
                  ></tr>
                } @else {
                  @for (
                    row of data.latest_patients;
                    track row.order_id + ':' + row.patient_row_id
                  ) {
                    <tr
                      [class]="
                        row.has_critical
                          ? 'bg-red-50/50 hover:bg-red-50 transition-colors'
                          : tableStyles.tr
                      "
                    >
                      <td data-label="Booking &amp; samples" [class]="tableStyles.td">
                        <div class="font-mono text-xs font-semibold text-surface-900">
                          {{ row.booking_ref }}
                        </div>
                        @if (row.current_attempt > 1 || row.tube_codes.length > 0) {
                          <div class="mt-0.5 text-xs text-surface-600 tabular-nums">
                            @if (row.current_attempt > 1) {
                              <span>Attempt {{ row.current_attempt }}</span>
                              @if (row.tube_codes.length > 0) {
                                <span> · </span>
                              }
                            }
                            @if (row.tube_codes.length > 0) {
                              <span>{{ row.tube_codes.join(', ') }}</span>
                            }
                          </div>
                        }
                      </td>

                      <td data-label="Patient" [class]="tableStyles.td">
                        <ui-patient-cell
                          [name]="row.patient_name"
                          [ageLabel]="ageText(row)"
                          [gender]="row.gender"
                          [patientCode]="row.patient_code"
                        />
                      </td>

                      <td data-label="Tests" [class]="tableStyles.td">
                        <ui-test-names [names]="displayTestNames(row)" [max]="2" />
                        @if (row.not_set_up_test_names.length > 0 && row.test_names.length > 0) {
                          <div class="mt-1 text-xs text-surface-600">
                            Not set up: {{ row.not_set_up_test_names.join(', ') }}
                          </div>
                        }
                        @if (row.not_set_up_count > 0 && row.test_names.length === 0) {
                          <div class="mt-1">
                            <ui-status-badge status="not_setup" label="Not set up" />
                          </div>
                        }
                      </td>

                      <td data-label="Status" [class]="tableStyles.td">
                        <div class="flex flex-wrap items-center gap-1.5">
                          <ui-status-badge [status]="row.worklist_status" />
                          @if (row.has_critical) {
                            <ui-status-badge status="critical" label="Critical" />
                          }
                        </div>
                        @if (row.is_correcting_released_report) {
                          <div class="mt-1 text-xs font-medium text-amber-900">
                            A released report is being corrected
                          </div>
                        }
                      </td>

                      <td data-label="Action" [class]="tableStyles.tdRight">
                        <a
                          [routerLink]="targetRoute(row)"
                          class="inline-flex items-center gap-1.5 rounded-lg border border-primary-300 bg-primary-50 px-3 py-1.5 text-xs font-semibold text-primary-800 hover:bg-primary-100 transition-colors"
                        >
                          <span>{{ actionLabel(row) }}</span>
                          <i class="pi pi-arrow-right text-[10px]" aria-hidden="true"></i>
                        </a>
                      </td>
                    </tr>
                  }
                }
              </tbody>
            </table>
          </div>
        </ui-card>
      }
    </div>
  `,
})
export class LabHomeComponent implements OnInit {
  private readonly resultsService = inject(LabResultsService);
  private requestSeq = 0;

  readonly tableStyles = UI_TABLE_STYLES;
  readonly ageText = patientAgeText;
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly home = signal<LabHomeResponse | null>(null);

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    const seq = ++this.requestSeq;
    this.loading.set(true);
    this.errorMessage.set(null);
    try {
      const res = await firstValueFrom(this.resultsService.getHome());
      if (seq !== this.requestSeq) return;
      this.home.set(res);
    } catch (err) {
      if (seq !== this.requestSeq) return;
      this.errorMessage.set(errorText(err, 'Could not load lab overview.'));
    } finally {
      if (seq === this.requestSeq) {
        this.loading.set(false);
      }
    }
  }

  displayTestNames(row: LabWorklistEntry): string[] {
    return row.test_names.length > 0 ? row.test_names : row.not_set_up_test_names;
  }

  targetRoute(row: LabWorklistEntry): unknown[] {
    if (row.worklist_status === 'ready_for_verify' || row.worklist_status === 'signed') {
      return ['/lab/verify', row.order_id, row.patient_row_id];
    }
    return ['/lab/results', row.order_id, row.patient_row_id];
  }

  actionLabel(row: LabWorklistEntry): string {
    if (row.worklist_status === 'signed') return 'Create report';
    if (row.worklist_status === 'ready_for_verify') return 'Review & verify';
    return 'Enter results';
  }
}
