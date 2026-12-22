import { CommonModule } from '@angular/common';
import {
  Component,
  DestroyRef,
  HostListener,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiClientError } from '../../../core/api/api-client.service';
import { errorText } from '../../../core/api/error-text';
import { StaffStateService } from '../../../core/state/staff-state.service';
import {
  ToastService,
  UI_TABLE_STYLES,
  UiButtonComponent,
  UiCardComponent,
  UiDialogComponent,
  UiStatusBadgeComponent,
} from '../../../shared/ui';
import { patientAgeText, type LabResultFlag } from '../domain/lab-domain';
import type { HasUnsavedChanges } from '../guards/unsaved-ranges.guard';
import type {
  LabWorksheet,
  LabWorksheetResult,
  LabWorksheetTest,
  SignLabResultsRequest,
} from '../models/lab-results.models';
import type { LabParameter } from '../models/lab-setup.models';
import { LabResultsService } from '../services/lab-results.service';

function flagDisplay(flag: LabResultFlag | null): { text: string; severity: string } {
  switch (flag) {
    case 'critical_low':
      return { text: 'Critical low', severity: 'danger' };
    case 'critical_high':
      return { text: 'Critical high', severity: 'danger' };
    case 'low':
      return { text: 'Low', severity: 'info' };
    case 'high':
      return { text: 'High', severity: 'warn' };
    case 'abnormal':
      return { text: 'Abnormal', severity: 'warn' };
    case 'normal':
      return { text: 'Normal', severity: 'success' };
    default:
      return { text: 'Not assessed', severity: 'secondary' };
  }
}

/** The setup of the test changed after these results were saved, so they are not signed as they are. */
function outdatedResultsMessage(codes: readonly string[]): string {
  const which = codes.length > 0 ? ` (${codes.join(', ')})` : '';
  return `Some results do not match the current setup of the test${which}. Open Result entry, check them and save them again.`;
}

@Component({
  selector: 'app-lab-verify-detail',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    UiButtonComponent,
    UiCardComponent,
    UiDialogComponent,
    UiStatusBadgeComponent,
  ],
  template: `
    <div class="admin-page space-y-5 pb-20">
      <div class="admin-page-header flex flex-wrap items-start justify-between gap-4">
        <div>
          <a
            [routerLink]="labBasePath() + '/verify'"
            class="mb-1 inline-flex items-center gap-1 text-xs font-medium text-surface-600 hover:text-primary-800"
          >
            <i class="pi pi-chevron-left text-[10px]" aria-hidden="true"></i>
            Verification queue
          </a>
          @if (worksheet(); as ws) {
            <h1 class="font-bold text-surface-900">{{ ws.patient.name }} · {{ ws.booking_ref }}</h1>
            <p class="mt-1 font-mono text-xs text-surface-600">
              {{ ws.patient.patient_code }} · {{ ageText(ws.patient) }} ·
              {{ ws.patient.gender }}
              @if (ws.current_attempt > 1) {
                <span> · Attempt {{ ws.current_attempt }}</span>
              }
              @if (ws.collected_at) {
                · Collected {{ ws.collected_at | date: 'medium' }}
              }
            </p>
          } @else {
            <h1 class="font-bold text-surface-900">Diagnostic verification</h1>
          }
        </div>

        @if (worksheet(); as ws) {
          <div class="flex flex-wrap items-center gap-2">
            <a
              [routerLink]="[labBasePath() + '/results', ws.order_id, ws.patient.patient_row_id]"
              class="inline-flex items-center gap-1.5 rounded-lg border border-surface-300 bg-surface-0 px-3 py-2 text-xs font-semibold text-surface-800 hover:bg-surface-50 transition-colors"
            >
              Open result entry
            </a>
            <ui-button
              [label]="signing() ? 'Signing…' : 'Sign ready tests (' + eligibleTests().length + ')'"
              icon="pi pi-check"
              [loading]="signing()"
              [disabled]="!canSignAll()"
              (onClick)="signTests(eligibleTests())"
            />
          </div>
        }
      </div>

      @if (loading()) {
        <ui-card>
          <p role="status" class="py-12 text-center text-sm text-surface-600">
            Loading verification worksheet…
          </p>
        </ui-card>
      } @else if (loadError()) {
        <div
          role="alert"
          class="space-y-3 rounded-xl border border-red-200 bg-red-50 p-6 text-center text-sm text-red-800"
        >
          <p>{{ loadError() }}</p>
          <ui-button label="Retry" size="small" [outlined]="true" (onClick)="loadWorksheet()" />
        </div>
      } @else if (worksheet(); as ws) {
        @if (
          !ws.caller_sign_status.is_explicit_pathologist ||
          !staffState.hasExplicitRole('pathologist')
        ) {
          <div
            role="status"
            class="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            <strong>View only:</strong> Only staff with the Pathologist role can sign, create draft
            reports or reopen signed tests. A Super admin needs that role too.
          </div>
        } @else if (!ws.caller_sign_status.has_complete_credentials) {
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

        @if (signAllDisabledReason(); as reason) {
          @if (eligibleTests().length === 0 || !canSignAll()) {
            <p class="text-xs text-surface-600" role="status">
              Sign ready tests unavailable: {{ reason }}
            </p>
          }
        }

        @if (ws.unsupported_pdf_fields.length > 0) {
          <div
            role="alert"
            class="space-y-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
          >
            <div>
              <strong>Report PDF cannot be generated for unsupported text:</strong>
            </div>
            <ul class="list-disc space-y-1 pl-5 text-xs text-red-900">
              @for (issue of ws.unsupported_pdf_fields; track issue.field + ':' + issue.message) {
                <li>
                  @if (issue.is_patient_name) {
                    @if (isPartnerLab()) {
                      <span>
                        {{ issue.message }}. Patient details cannot be altered, so contact Forum to
                        handle this report via external upload.
                      </span>
                    } @else {
                      <span>
                        {{ issue.message }}. Patient details cannot be altered, so the full report
                        must be made outside and uploaded on the
                        <a [routerLink]="['/reports']" class="font-semibold underline">Reports</a>
                        page.
                      </span>
                    }
                  } @else {
                    <span>
                      {{ issue.message }}. Fix the test/parameter setup or re-enter the result
                      before signing.
                    </span>
                  }
                </li>
              }
            </ul>
          </div>
        }

        @if (ws.is_correcting_released_report) {
          <div
            role="status"
            class="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            <strong>A released report is being corrected.</strong> The previously released report
            remains visible to the patient until a corrected version replaces it or it is withdrawn.
          </div>
        }

        @if (ws.has_signed_missing_report || reportErrorBanner()) {
          <div
            role="alert"
            class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
          >
            <div>
              <strong>Signed, report not created.</strong>
              @if (reportErrorBanner(); as repErr) {
                <span class="ml-1">{{ repErr }}</span>
              } @else {
                <span class="ml-1">
                  All bench tests are signed, but an active draft PDF
                  @if (ws.current_attempt > 1) {
                    <span> for attempt {{ ws.current_attempt }}</span>
                  }
                  has not been saved yet.
                </span>
              }
            </div>
            <div class="flex flex-col items-end gap-1">
              <ui-button
                [label]="creatingDraft() ? 'Creating draft…' : 'Create report'"
                size="small"
                [loading]="creatingDraft()"
                [disabled]="!canCreateDraft()"
                (onClick)="retryCreateDraft()"
              />
              @if (!canCreateDraft() && pathologistActionDisabledReason(); as disabledMsg) {
                <span class="text-xs text-red-800">{{ disabledMsg }}</span>
              }
            </div>
          </div>
        } @else if (ws.latest_lab_report; as latestRep) {
          <div
            role="status"
            class="rounded-xl border border-surface-200 bg-surface-50 px-4 py-3 text-sm text-surface-800"
          >
            Latest lab report
            @if (ws.current_attempt > 1) {
              <span> for attempt {{ ws.current_attempt }}</span>
            }
            :
            <span class="font-mono font-semibold">v{{ latestRep.version }}</span>
            (<ui-status-badge [status]="latestRep.status" />)
            @if (latestRep.status === 'draft') {
              — {{ releaseNextStep() }}
            }
          </div>
        }

        @if (actionError(); as err) {
          <div
            role="alert"
            class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
          >
            <span>{{ err }}</span>
            <ui-button
              label="Reload worksheet"
              size="small"
              [outlined]="true"
              severity="danger"
              (onClick)="loadWorksheet()"
            />
          </div>
        }

        @if (uncoveredOrderLineNames(); as uncoveredNames) {
          <div
            role="alert"
            class="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            <strong>No sample tube for: {{ uncoveredNames }}</strong>
            <p class="mt-1 text-xs">
              A lab draft report cannot be created or released until every ordered bench test has a
              current-attempt sample tube received and saved on the worksheet.
            </p>
          </div>
        }

        @if (ws.missing_item_lines.length > 0) {
          <div
            role="alert"
            class="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            <strong>Order lines missing catalog link (not included in lab report PDF):</strong>
            @for (line of ws.missing_item_lines; track line.order_line_id) {
              <div class="mt-1 font-mono text-xs">
                #{{ line.position }} {{ line.item_name }}
                @if (line.tube_code) {
                  (Tube {{ line.tube_code }})
                }
              </div>
            }
            <p class="mt-1 text-xs">
              If uploading a report PDF on Reports, the uploaded PDF must contain ALL of the
              patient's tests, because it replaces the open lab draft.
            </p>
          </div>
        }

        @if (notSetUpTests().length > 0) {
          <div
            class="rounded-xl border border-surface-200 bg-surface-50 px-4 py-3 text-sm text-surface-800"
          >
            <strong>Not set up tests (excluded from lab report PDF):</strong>
            <ul class="mt-1 list-disc pl-5 text-xs">
              @for (t of notSetUpTests(); track t.catalog_item_id) {
                <li>
                  {{ t.test_name }}
                  <span class="font-mono text-surface-600"
                    >({{ t.test_code || t.catalog_item_id }})</span
                  >
                </li>
              }
            </ul>
            <p class="mt-1 text-xs text-surface-600">
              To cover all ordered tests via manual upload, the uploaded PDF must contain ALL of the
              patient's tests, because it withdraws and replaces any open lab draft.
            </p>
          </div>
        }

        <div class="space-y-4">
          @for (test of benchTests(); track test.catalog_item_id) {
            <ui-card>
              <header
                class="flex flex-wrap items-center justify-between gap-3 border-b border-surface-200 bg-surface-50 px-4 py-3"
              >
                <div>
                  <div class="flex flex-wrap items-center gap-2">
                    <h2 class="text-sm font-semibold text-surface-900">{{ test.test_name }}</h2>
                    @if (test.test_code) {
                      <span class="font-mono text-xs text-surface-600">{{ test.test_code }}</span>
                    }
                    <ui-status-badge [status]="test.status" />
                  </div>
                  <p class="mt-0.5 text-xs text-surface-600">
                    @if (test.department) {
                      <span>{{ test.department }} · </span>
                    }
                    @if (test.sample_tube; as tube) {
                      <span class="font-mono">
                        Bottle {{ tube.bottle_barcode ?? tube.tube_code }} ({{
                          tube.status.replaceAll('_', ' ')
                        }})
                      </span>
                    } @else {
                      <span>No tube generated</span>
                    }
                    @if (test.package_name) {
                      <span> · Package: {{ test.package_name }}</span>
                    }
                  </p>
                </div>

                <div class="flex flex-col items-end gap-1">
                  @if (test.status === 'signed') {
                    <ui-button
                      label="Reopen for correction"
                      icon="pi pi-replay"
                      size="small"
                      severity="warn"
                      [outlined]="true"
                      [disabled]="!canReopen()"
                      (onClick)="openReopenDialog(test)"
                    />
                    @if (!canReopen() && pathologistActionDisabledReason(); as reason) {
                      <span class="text-xs text-surface-600">{{ reason }}</span>
                    }
                  } @else {
                    <ui-button
                      label="Sign test"
                      icon="pi pi-check"
                      size="small"
                      [loading]="signing()"
                      [disabled]="!!signDisabledReason(test) || signing()"
                      (onClick)="signTests([test])"
                    />
                    @if (signDisabledReason(test); as reason) {
                      <span class="text-xs text-surface-600">{{ reason }}</span>
                    }
                  }
                </div>
              </header>

              @if (test.status === 'signed' && test.signed_by_name) {
                <div
                  class="border-b border-surface-200 bg-surface-50 px-4 py-2 text-xs text-surface-800"
                >
                  Signed by <strong>{{ test.signed_by_name }}</strong>
                  @if (test.signed_by_title) {
                    <span>, {{ test.signed_by_title }}</span>
                  }
                  @if (test.signed_by_registration_no) {
                    <span class="font-mono"> ({{ test.signed_by_registration_no }})</span>
                  }
                  @if (test.signed_at) {
                    <span> on {{ test.signed_at | date: 'medium' }}</span>
                  }
                </div>
              }

              <div [class]="tableStyles.wrap">
                <table [class]="tableStyles.table">
                  <thead [class]="tableStyles.thead">
                    <tr>
                      <th scope="col" [class]="tableStyles.th">Parameter</th>
                      <th scope="col" [class]="tableStyles.th">Result</th>
                      <th scope="col" [class]="tableStyles.th">Flag</th>
                      <th scope="col" [class]="tableStyles.th">Reference interval</th>
                      <th scope="col" [class]="tableStyles.th">Range approval</th>
                      <th scope="col" [class]="tableStyles.th">Entered by</th>
                    </tr>
                  </thead>
                  <tbody [class]="tableStyles.tbody">
                    @for (param of test.parameters; track param.id) {
                      @let res = resultForParam(test, param.id);
                      @let flagMeta = flagInfo(res?.flag ?? null);
                      @let isCritical =
                        res?.flag === 'critical_low' || res?.flag === 'critical_high';
                      <tr
                        [class]="
                          isCritical ? 'bg-red-50/70 border-l-4 border-red-700' : tableStyles.tr
                        "
                      >
                        <td [class]="tableStyles.td">
                          <div class="font-medium text-surface-900">{{ param.name }}</div>
                          <div class="mt-0.5 flex flex-wrap items-center gap-1.5">
                            <span class="font-mono text-xs text-surface-600">{{ param.code }}</span>
                            @if (param.formula !== null) {
                              <ui-status-badge status="calculated" />
                            }
                            @if (!param.active && test.status !== 'signed') {
                              <ui-status-badge status="draft" label="Switched off" />
                              <span class="text-xs text-surface-600"
                                >Its saved result is still printed on the report.</span
                              >
                            }
                          </div>
                        </td>
                        <td [class]="tableStyles.td + ' font-mono text-sm text-surface-900'">
                          @if (res) {
                            <span [class]="isCritical ? 'font-bold text-red-800' : ''">{{
                              res.value_text
                            }}</span>
                            @if (res.unit) {
                              <span class="ml-1 text-xs text-surface-600">{{ res.unit }}</span>
                            }
                            @if (res.comment) {
                              <div class="mt-0.5 font-sans text-xs text-surface-600">
                                Note: {{ res.comment }}
                              </div>
                            }
                          } @else {
                            <span class="font-sans text-xs text-surface-600">Not entered</span>
                          }
                        </td>
                        <td [class]="tableStyles.td + ' whitespace-nowrap'">
                          @if (res) {
                            <ui-status-badge
                              [status]="res.flag ?? 'not_assessed'"
                              [label]="flagMeta.text"
                            />
                          } @else {
                            <span class="text-xs text-surface-500">—</span>
                          }
                        </td>
                        <td [class]="tableStyles.td + ' text-xs text-surface-700'">
                          @if (res && res.reference_text && res.reference_text !== '-') {
                            {{ res.reference_text }}
                          } @else {
                            <span>Not assessed</span>
                          }
                        </td>
                        <td [class]="tableStyles.td">
                          @if (param.ranges_status === 'approved') {
                            <ui-status-badge status="approved" label="Approved" />
                          } @else {
                            <ui-status-badge status="unverified" label="Not checked" />
                          }
                        </td>
                        <td [class]="tableStyles.td + ' text-xs text-surface-700'">
                          @if (!res) {
                            <span class="text-surface-500">—</span>
                          } @else if (res.source === 'calculated') {
                            <span class="italic text-surface-600">Calculated</span>
                          } @else {
                            <span>{{ res.entered_by_name || 'Staff' }}</span>
                            @if (isOwnEntry(res, param)) {
                              <div class="font-semibold text-amber-900">
                                You entered this (cannot self-sign)
                              </div>
                            }
                          }
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>

              @if (test.corrections.length > 0) {
                <div class="border-t border-surface-200 bg-surface-50 px-4 py-3">
                  <div class="text-xs font-semibold text-surface-800">
                    Reopen &amp; correction history
                  </div>
                  <ul class="mt-1 space-y-1 text-xs text-surface-700">
                    @for (c of test.corrections; track c.id) {
                      <li>
                        <span class="font-mono">rev {{ c.work_item_revision }}</span
                        >: {{ c.reason }} — reopened by
                        {{ c.reopened_by_name || 'Pathologist' }} ({{
                          c.reopened_at | date: 'medium'
                        }}; previously signed by {{ c.previous_signed_by_name }})
                      </li>
                    }
                  </ul>
                </div>
              }
            </ui-card>
          }
        </div>

        <!-- Sticky bottom action bar so Sign / Create report stays visible while scrolling -->
        <div
          data-testid="sticky-verify-bar"
          class="sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-surface-200 bg-surface-0/95 px-4 py-3 shadow-md backdrop-blur"
        >
          <div class="text-xs text-surface-700">
            @if (ws.has_signed_missing_report) {
              <span class="font-semibold text-red-800">
                All bench tests signed — draft report PDF not created yet.
              </span>
            } @else if (eligibleTests().length > 0) {
              <span class="font-semibold text-primary-800">
                {{ eligibleTests().length }} ready test{{ eligibleTests().length === 1 ? '' : 's' }}
                eligible to sign.
              </span>
            } @else if (signAllDisabledReason(); as reason) {
              <span>{{ reason }}</span>
            }
          </div>
          <div class="flex flex-wrap items-center gap-2">
            @if (ws.has_signed_missing_report) {
              <ui-button
                [label]="creatingDraft() ? 'Creating draft…' : 'Create report'"
                icon="pi pi-file-pdf"
                size="small"
                [loading]="creatingDraft()"
                [disabled]="!canCreateDraft()"
                (onClick)="retryCreateDraft()"
              />
            }
            <ui-button
              [label]="signing() ? 'Signing…' : 'Sign ready tests (' + eligibleTests().length + ')'"
              icon="pi pi-check"
              [loading]="signing()"
              [disabled]="!canSignAll()"
              (onClick)="signTests(eligibleTests())"
            />
          </div>
        </div>
      }

      <ui-dialog
        header="Confirm signing with empty parameters"
        [visible]="missingConfirmDialogOpen()"
        (visibleChange)="onMissingConfirmVisibleChange($event)"
        [style]="{ maxWidth: '34rem', width: '100%' }"
      >
        <div class="space-y-3">
          <p class="text-sm text-surface-700">
            The following active parameters have no saved results and will print as
            <strong>Not reported</strong> on the report PDF if you continue:
          </p>
          <ul
            class="max-h-52 space-y-1.5 overflow-y-auto rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950"
          >
            @for (item of pendingMissingParameters(); track item.code + '-' + item.testName) {
              <li>
                @if (item.testName) {
                  <strong>{{ item.testName }}:</strong>
                }
                {{ item.name }}
                <span class="font-mono text-amber-900">({{ item.code }})</span>
                @if (item.isCalculated) {
                  <span
                    class="ml-1 rounded bg-amber-200/70 px-1.5 py-0.5 text-[11px] font-semibold"
                  >
                    Calculated
                  </span>
                }
              </li>
            }
          </ul>
        </div>
        <div dialog-footer class="flex justify-end gap-2">
          <ui-button
            label="Cancel"
            severity="secondary"
            [outlined]="true"
            [disabled]="signing()"
            (onClick)="onMissingConfirmVisibleChange(false)"
          />
          <ui-button
            [label]="signing() ? 'Signing…' : 'Confirm & sign'"
            severity="warn"
            [loading]="signing()"
            [disabled]="signing()"
            (onClick)="confirmMissingAndSign()"
          />
        </div>
      </ui-dialog>

      <ui-dialog
        header="Reopen signed test for correction"
        [visible]="reopenDialogOpen()"
        (visibleChange)="onReopenDialogVisibleChange($event)"
        [style]="{ maxWidth: '34rem', width: '100%' }"
      >
        @if (reopenTarget(); as target) {
          <div class="space-y-4">
            <p class="text-sm text-surface-700">
              Reopening <strong>{{ target.test_name }}</strong> moves it back to entered status,
              snapshots the current results and signature into correction history, and withdraws any
              open lab draft PDF.
            </p>
            @if (worksheet()?.has_released_report) {
              <div
                class="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"
              >
                A released report stays visible to the customer until replaced or withdrawn.
              </div>
            }
            <div>
              <label
                for="reopen-reason-input"
                class="mb-1 block text-xs font-semibold text-surface-700"
              >
                Correction reason (5–500 characters)
              </label>
              <textarea
                id="reopen-reason-input"
                rows="3"
                maxlength="500"
                [ngModel]="reopenReason()"
                (ngModelChange)="reopenReason.set($event)"
                placeholder="State why this signed test must be reopened for re-entry and verification"
                class="w-full rounded-xl border border-surface-300 bg-white p-2.5 text-sm text-surface-900 focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-100"
              ></textarea>
              <div class="mt-1 flex items-center justify-between text-xs text-surface-500">
                <span>{{ reopenReason().trim().length }} / 500 characters</span>
                @if (reopenError()) {
                  <span class="text-red-700" role="alert">{{ reopenError() }}</span>
                }
              </div>
            </div>
          </div>
        }
        <div dialog-footer class="flex justify-end gap-2">
          <ui-button
            label="Cancel"
            severity="secondary"
            [outlined]="true"
            [disabled]="reopening()"
            (onClick)="onReopenDialogVisibleChange(false)"
          />
          <ui-button
            [label]="reopening() ? 'Reopening…' : 'Confirm reopen'"
            severity="warn"
            [loading]="reopening()"
            [disabled]="reopening() || reopenReason().trim().length < 5"
            (onClick)="submitReopen()"
          />
        </div>
      </ui-dialog>
    </div>
  `,
})
export class LabVerifyDetailComponent implements OnInit, HasUnsavedChanges {
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly resultsService = inject(LabResultsService);
  private readonly toast = inject(ToastService);
  readonly staffState = inject(StaffStateService);
  readonly tableStyles = UI_TABLE_STYLES;
  readonly ageText = patientAgeText;

  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly actionError = signal<string | null>(null);
  readonly reportErrorBanner = signal<string | null>(null);
  readonly signing = signal(false);
  readonly creatingDraft = signal(false);
  readonly reopening = signal(false);
  readonly worksheet = signal<LabWorksheet | null>(null);

  readonly reopenDialogOpen = signal(false);
  readonly reopenTarget = signal<LabWorksheetTest | null>(null);
  readonly reopenReason = signal('');
  readonly reopenError = signal<string | null>(null);

  readonly missingConfirmDialogOpen = signal(false);
  readonly pendingSignTargets = signal<LabWorksheetTest[]>([]);
  readonly pendingMissingParameters = signal<
    Array<{ testName: string; code: string; name: string; isCalculated: boolean }>
  >([]);

  private orderId = '';
  private patientRowId = '';

  readonly benchTests = computed(() =>
    (this.worksheet()?.tests ?? []).filter((t) => !t.not_set_up),
  );
  readonly isPartnerLab = computed(() => Boolean(this.staffState.isPartnerLab?.()));
  readonly labBasePath = computed(() => (this.isPartnerLab() ? '/my-lab' : '/lab'));
  /** Who sends the signed draft: Forum for a partner lab, else anyone with the Report approver role, the signer too. */
  readonly releaseNextStep = computed(() => {
    if (this.isPartnerLab()) return 'A Forum Report approver releases it.';
    return this.staffState.hasRole('report_approver', 'super_admin')
      ? 'Open Reports to check the PDF and release it to the customer.'
      : 'A Report approver releases it in Reports.';
  });
  readonly notSetUpTests = computed(() =>
    (this.worksheet()?.tests ?? []).filter((t) => t.not_set_up),
  );
  readonly eligibleTests = computed(() =>
    this.benchTests().filter((t) => this.signDisabledReason(t) === null),
  );
  readonly uncoveredOrderLineNames = computed(() => {
    const lines = this.worksheet()?.uncovered_order_lines ?? [];
    return lines.length > 0 ? lines.map((l) => l.item_name).join(', ') : null;
  });

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      this.orderId = params.get('orderId') ?? '';
      this.patientRowId = params.get('patientRowId') ?? '';
      void this.loadWorksheet();
    });
  }

  hasUnsavedReopenReason(): boolean {
    return this.reopenDialogOpen() && this.reopenReason().trim().length > 0;
  }

  canDeactivate(): boolean {
    if (!this.hasUnsavedReopenReason()) return true;
    return window.confirm('You have an unsaved correction reason. Leave this page anyway?');
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedReopenReason()) {
      event.preventDefault();
    }
  }

  async loadWorksheet(): Promise<void> {
    if (!this.orderId || !this.patientRowId) return;
    this.loading.set(true);
    this.loadError.set(null);
    this.actionError.set(null);
    try {
      const res = await firstValueFrom(
        this.resultsService.getWorksheet(this.orderId, this.patientRowId),
      );
      this.worksheet.set(res.worksheet);
      if (!res.worksheet.has_signed_missing_report) {
        this.reportErrorBanner.set(null);
      }
    } catch (err) {
      this.loadError.set(errorText(err, 'Failed to load verification worksheet.'));
    } finally {
      this.loading.set(false);
    }
  }

  pathologistActionDisabledReason(): string | null {
    const ws = this.worksheet();
    if (
      !this.staffState.hasExplicitRole('pathologist') ||
      (ws && !ws.caller_sign_status.is_explicit_pathologist)
    ) {
      return 'Only a pathologist can do this. A Super admin also needs the Pathologist role.';
    }
    if (ws && !ws.caller_sign_status.has_complete_credentials) {
      return this.isPartnerLab()
        ? 'Signature Title and Registration No must be set in My lab → Staff.'
        : 'Fill in your details in My signature first.';
    }
    return null;
  }

  canReopen(): boolean {
    const ws = this.worksheet();
    return Boolean(
      this.staffState.hasExplicitRole('pathologist') &&
      ws?.caller_sign_status.is_explicit_pathologist &&
      !this.reopening(),
    );
  }

  canCreateDraft(): boolean {
    const ws = this.worksheet();
    return Boolean(
      ws &&
      this.staffState.hasExplicitRole('pathologist') &&
      ws.caller_sign_status.is_explicit_pathologist &&
      ws.caller_sign_status.has_complete_credentials &&
      ws.all_bench_tests_signed &&
      !this.creatingDraft(),
    );
  }

  signDisabledReason(test: LabWorksheetTest): string | null {
    const roleOrCreds = this.pathologistActionDisabledReason();
    if (roleOrCreds) return roleOrCreds;
    if (!test.work_item_id || test.status === 'pending' || test.results.length === 0) {
      return 'Enter and save results before signing.';
    }
    if (test.status === 'signed') {
      return 'Already signed.';
    }
    if (!test.sample_tube || test.sample_tube.status !== 'received') {
      return 'Current-attempt sample tube is not received in the lab.';
    }
    const unapproved = test.parameters
      .filter((p) => p.active && p.ranges_status !== 'approved')
      .map((p) => p.code);
    if (unapproved.length > 0) {
      return `Unapproved parameter ranges: ${unapproved.join(', ')}`;
    }
    if (test.results.some((r) => r.source === 'manual' && r.entered_by === this.currentUserId())) {
      return 'You entered manual results on this test (four-eyes rule).';
    }
    const outdated = test.outdated_parameter_codes ?? [];
    if (outdated.length > 0) return outdatedResultsMessage(outdated);
    return null;
  }

  canSignAll(): boolean {
    return (
      this.pathologistActionDisabledReason() === null &&
      this.eligibleTests().length > 0 &&
      !this.signing()
    );
  }

  signAllDisabledReason(): string | null {
    const roleOrCreds = this.pathologistActionDisabledReason();
    if (roleOrCreds) return roleOrCreds;
    const unsigned = this.benchTests().filter((t) => t.status !== 'signed');
    if (unsigned.length === 0) return 'All bench tests are already signed.';
    if (this.eligibleTests().length === 0) {
      return (
        this.signDisabledReason(unsigned[0]!) ?? 'No tests are currently eligible for sign-off.'
      );
    }
    return null;
  }

  async signTests(targets: LabWorksheetTest[]): Promise<void> {
    const ws = this.worksheet();
    if (!ws || targets.length === 0 || this.signing()) return;
    const missing = this.collectMissingActiveParameters(targets);
    if (missing.length > 0) {
      this.pendingSignTargets.set(targets);
      this.pendingMissingParameters.set(missing);
      this.missingConfirmDialogOpen.set(true);
      return;
    }
    await this.executeSign(targets, false);
  }

  onMissingConfirmVisibleChange(visible: boolean): void {
    if (!visible && !this.signing()) {
      this.missingConfirmDialogOpen.set(false);
      this.pendingSignTargets.set([]);
      this.pendingMissingParameters.set([]);
    }
  }

  async confirmMissingAndSign(): Promise<void> {
    const targets = this.pendingSignTargets();
    if (targets.length === 0 || this.signing()) return;
    await this.executeSign(targets, true);
  }

  private collectMissingActiveParameters(
    targets: LabWorksheetTest[],
  ): Array<{ testName: string; code: string; name: string; isCalculated: boolean }> {
    const missing: Array<{ testName: string; code: string; name: string; isCalculated: boolean }> =
      [];
    for (const test of targets) {
      const presentIds = new Set(test.results.map((r) => r.parameter_id));
      for (const param of test.parameters) {
        if (param.active && !presentIds.has(param.id)) {
          missing.push({
            testName: test.test_name,
            code: param.code,
            name: param.name,
            isCalculated: Boolean(param.formula),
          });
        }
      }
    }
    return missing;
  }

  private async executeSign(
    targets: LabWorksheetTest[],
    acknowledgeMissing: boolean,
  ): Promise<void> {
    const ws = this.worksheet();
    if (!ws || targets.length === 0 || this.signing()) return;
    this.signing.set(true);
    this.actionError.set(null);
    this.reportErrorBanner.set(null);
    try {
      const payload: SignLabResultsRequest = {
        items: targets.map((t) => ({
          work_item_id: t.work_item_id!,
          expected_revision: t.revision,
        })),
        ...(acknowledgeMissing ? { acknowledge_missing: true } : {}),
      };
      const res = await firstValueFrom(
        this.resultsService.signResults(ws.order_id, ws.patient.patient_row_id, payload),
      );
      this.missingConfirmDialogOpen.set(false);
      this.pendingSignTargets.set([]);
      this.pendingMissingParameters.set([]);
      this.worksheet.set(res.worksheet);
      if (res.report_created && res.report) {
        this.toast.add({
          severity: 'success',
          summary: 'Signed & draft created',
          detail: `Draft report v${res.report.version} saved. ${this.releaseNextStep()}`,
        });
      } else if (res.report_error) {
        this.reportErrorBanner.set(res.report_error.message);
        this.toast.add({
          severity: 'warn',
          summary: 'Signed, report not created',
          detail: res.report_error.message,
        });
      } else {
        this.toast.add({
          severity: 'success',
          summary: 'Tests signed',
          detail: `Signed ${res.signed_work_item_ids.length} test(s).`,
        });
      }
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'missing_results') {
        const codes = Array.isArray(err.details?.['parameter_codes'])
          ? (err.details!['parameter_codes'] as string[])
          : [];
        const byCode = new Map<string, { testName: string; name: string; isCalculated: boolean }>();
        for (const t of targets) {
          for (const p of t.parameters) {
            byCode.set(p.code, {
              testName: t.test_name,
              name: p.name,
              isCalculated: Boolean(p.formula),
            });
          }
        }
        this.pendingSignTargets.set(targets);
        this.pendingMissingParameters.set(
          codes.map((code) => {
            const match = byCode.get(code);
            return {
              testName: match?.testName ?? '',
              code,
              name: match?.name ?? code,
              isCalculated: match?.isCalculated ?? false,
            };
          }),
        );
        this.missingConfirmDialogOpen.set(true);
      } else if (err instanceof ApiClientError && err.code === 'parameters_not_approved') {
        const codes = Array.isArray(err.details?.['parameter_codes'])
          ? (err.details!['parameter_codes'] as string[]).join(', ')
          : '';
        this.actionError.set(
          codes
            ? `Unapproved parameters cannot be signed: ${codes}`
            : 'All parameters must have approved ranges before signing.',
        );
      } else if (err instanceof ApiClientError && err.code === 'results_outdated') {
        const codes = err.details?.['parameter_codes'];
        this.actionError.set(outdatedResultsMessage(Array.isArray(codes) ? codes : []));
      } else if (err instanceof ApiClientError && err.code === 'unsupported_pdf_text') {
        const field = typeof err.details?.['field'] === 'string' ? err.details['field'] : '';
        this.actionError.set(
          field === 'patient_name'
            ? `${err.message} Patient details cannot be changed — the full report must be made outside and uploaded on the Reports page.`
            : `${err.message} Fix the unsupported text before signing.`,
        );
      } else {
        this.actionError.set(errorText(err, 'Failed to sign results.'));
      }
    } finally {
      this.signing.set(false);
    }
  }

  async retryCreateDraft(): Promise<void> {
    const ws = this.worksheet();
    if (!ws || this.creatingDraft()) return;
    this.creatingDraft.set(true);
    this.actionError.set(null);
    this.reportErrorBanner.set(null);
    try {
      const res = await firstValueFrom(
        this.resultsService.createReportDraft(ws.order_id, ws.patient.patient_row_id),
      );
      this.worksheet.set(res.worksheet);
      this.toast.add({
        severity: 'success',
        summary: 'Draft report ready',
        detail: `Draft report v${res.report.version} created.`,
      });
    } catch (err) {
      this.reportErrorBanner.set(errorText(err, 'Could not create the draft report PDF.'));
    } finally {
      this.creatingDraft.set(false);
    }
  }

  openReopenDialog(test: LabWorksheetTest): void {
    this.reopenTarget.set(test);
    this.reopenReason.set('');
    this.reopenError.set(null);
    this.reopenDialogOpen.set(true);
  }

  onReopenDialogVisibleChange(visible: boolean): void {
    if (!visible) {
      if (this.reopening()) return;
      if (this.reopenReason().trim().length > 0) {
        const confirmed = window.confirm(
          'Discard your typed correction reason and close the dialog?',
        );
        if (!confirmed) return;
      }
      this.reopenDialogOpen.set(false);
      this.reopenTarget.set(null);
      this.reopenError.set(null);
      this.reopenReason.set('');
    }
  }

  async submitReopen(): Promise<void> {
    const target = this.reopenTarget();
    const reason = this.reopenReason().trim();
    if (!target?.work_item_id || reason.length < 5 || this.reopening()) return;
    this.reopening.set(true);
    this.reopenError.set(null);
    try {
      const res = await firstValueFrom(
        this.resultsService.reopenWorkItem(target.work_item_id, {
          expected_revision: target.revision,
          reason,
        }),
      );
      this.worksheet.set(res.worksheet);
      this.reopenDialogOpen.set(false);
      this.reopenTarget.set(null);
      this.reopenReason.set('');
      this.toast.add({
        severity: 'info',
        summary: 'Reopened for correction',
        detail: `${target.test_name} moved back to entered status.`,
      });
    } catch (err) {
      // Preserve typed reason on 409/error so user does not lose text.
      this.reopenError.set(errorText(err, 'Failed to reopen work item.'));
    } finally {
      this.reopening.set(false);
    }
  }

  resultForParam(test: LabWorksheetTest, parameterId: string): LabWorksheetResult | undefined {
    return test.results.find((r) => r.parameter_id === parameterId);
  }

  isOwnEntry(res: LabWorksheetResult, _param: LabParameter): boolean {
    return res.source === 'manual' && res.entered_by === this.currentUserId();
  }

  flagInfo(flag: LabResultFlag | null): { text: string; severity: string } {
    return flagDisplay(flag);
  }

  private currentUserId(): string | null {
    return this.staffState.currentUserId();
  }
}
