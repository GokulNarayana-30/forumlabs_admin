import { CommonModule } from '@angular/common';
import {
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiClientError } from '../../../core/api/api-client.service';
import { errorText } from '../../../core/api/error-text';
import { StaffStateService } from '../../../core/state/staff-state.service';
import {
  ToastService,
  UI_TABLE_STYLES,
  UiButtonComponent,
  UiCardComponent,
  UiCardHeaderComponent,
  UiStatusBadgeComponent,
} from '../../../shared/ui';
import {
  DAYS_PER_YEAR,
  computeFormulaResults,
  evaluateResultFlag,
  formatReferenceText,
  isUnreadableNumber,
  patientAgeText,
  selectReferenceRange,
  type LabPatientGender,
  type LabResultFlag,
} from '../domain/lab-domain';
import type { HasUnsavedChanges } from '../guards/unsaved-ranges.guard';
import type {
  LabWorksheet,
  LabWorksheetResult,
  LabWorksheetTest,
  SaveLabResultsRequest,
} from '../models/lab-results.models';
import type { LabParameter } from '../models/lab-setup.models';
import { LabResultsService } from '../services/lab-results.service';

function normalizeGender(raw: string): LabPatientGender {
  const lower = raw.trim().toLowerCase();
  if (lower === 'male' || lower === 'female') return lower;
  return 'other';
}

function splitOptions(raw: string | null): string[] {
  return (raw ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

/** A typed result of an open test that was saved in another unit: the number means something else now. */
function savedInOtherUnit(
  test: LabWorksheetTest,
  param: LabParameter,
  saved: LabWorksheetResult | undefined,
): boolean {
  return (
    test.status !== 'signed' &&
    param.active &&
    param.formula === null &&
    saved?.source === 'manual' &&
    saved.unit !== param.unit
  );
}

/** Nobody can type results: no tube was received, the test is signed, or it is not set up. */
function isReadOnly(test: LabWorksheetTest): boolean {
  return test.sample_tube?.status !== 'received' || test.status === 'signed' || test.not_set_up;
}

function snapshotState(values: Record<string, string>, comments: Record<string, string>): string {
  const vEntries = Object.keys(values)
    .filter((k) => (values[k] ?? '') !== '')
    .sort()
    .map((k) => [k, values[k]!]);
  const cEntries = Object.keys(comments)
    .filter((k) => (comments[k] ?? '') !== '')
    .sort()
    .map((k) => [k, comments[k]!]);
  return JSON.stringify([vEntries, cEntries]);
}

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

@Component({
  selector: 'app-lab-result-entry',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    UiButtonComponent,
    UiCardComponent,
    UiCardHeaderComponent,
    UiStatusBadgeComponent,
  ],
  template: `
    <div class="admin-page space-y-5 pb-20">
      <div class="admin-page-header flex flex-wrap items-start justify-between gap-4">
        <div>
          <a
            [routerLink]="labBasePath() + '/results'"
            class="mb-1 inline-flex items-center gap-1 text-xs font-medium text-surface-600 hover:text-primary-800"
          >
            <i class="pi pi-chevron-left text-[10px]" aria-hidden="true"></i>
            Result entry worklist
          </a>
          @if (worksheet(); as ws) {
            <h1 class="font-bold text-surface-900">
              Result entry · {{ ws.booking_ref }}
              @if (ws.current_attempt > 1) {
                <span class="ml-2 text-sm font-medium text-surface-600">
                  (Attempt {{ ws.current_attempt }})
                </span>
              }
            </h1>
            <p class="text-sm text-surface-600">
              {{ ws.patient.name }} · {{ ws.patient.patient_code }} · {{ ageText(ws.patient) }} /
              {{ ws.patient.gender }}
            </p>
          } @else {
            <h1 class="font-bold text-surface-900">Result entry</h1>
          }
        </div>

        @if (worksheet(); as ws) {
          <div class="flex flex-wrap items-center gap-2">
            @if ((ws.other_patients?.length ?? 0) > 0) {
              <label class="flex items-center gap-2 text-xs text-surface-700">
                Patient
                <select
                  aria-label="Switch patient"
                  [value]="ws.patient.patient_row_id"
                  (change)="onPatientSelect($event)"
                  class="h-9 rounded-xl border border-surface-300 bg-surface-0 px-2.5 text-sm text-surface-900"
                >
                  <option [value]="ws.patient.patient_row_id">
                    {{ ws.patient.name }} ({{ ws.patient.patient_code }})
                  </option>
                  @for (other of ws.other_patients ?? []; track other.patient_row_id) {
                    <option [value]="other.patient_row_id">
                      {{ other.name }} ({{ other.patient_code }})
                    </option>
                  }
                </select>
              </label>
            }
            <span class="hidden md:inline-flex" data-testid="top-save-wrap">
              <ui-button
                [label]="saving() ? 'Saving…' : 'Save results'"
                icon="pi pi-save"
                severity="primary"
                [loading]="saving()"
                [disabled]="!canSave()"
                (onClick)="save()"
              />
            </span>
          </div>
        }
      </div>

      @if (loading()) {
        <ui-card>
          <p role="status" class="p-10 text-center text-sm text-surface-600">Loading worksheet…</p>
        </ui-card>
      } @else if (loadError()) {
        <div
          role="alert"
          class="space-y-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          <p>{{ loadError() }}</p>
          <ui-button label="Retry" size="small" [outlined]="true" (onClick)="loadCurrent()" />
        </div>
      } @else if (worksheet(); as ws) {
        @if (ws.is_correcting_released_report) {
          <div
            role="status"
            class="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm font-medium text-amber-900"
          >
            <i class="pi pi-exclamation-triangle" aria-hidden="true"></i>
            A released report is being corrected.
          </div>
        }

        @if (uncoveredOrderLineNames(); as uncoveredNames) {
          <div
            role="alert"
            class="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            <div class="font-semibold">No sample tube for: {{ uncoveredNames }}</div>
            <p class="mt-1 text-xs">
              Results cannot be saved and a lab draft report cannot be created until a
              current-attempt sample tube is generated, collected, and received in the lab for these
              tests.
            </p>
          </div>
        }

        @if (ws.missing_item_lines.length > 0) {
          <div
            role="alert"
            class="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            <div class="font-semibold">
              Order line(s) missing a catalog test link (cannot be benched automatically):
            </div>
            <ul class="mt-1 list-disc pl-5 text-xs">
              @for (m of ws.missing_item_lines; track m.order_line_id) {
                <li>
                  Line {{ m.position }}: {{ m.item_name }}
                  @if (m.tube_code) {
                    (tube {{ m.tube_code }} · {{ m.tube_status }})
                  }
                </li>
              }
            </ul>
            <p class="mt-1 text-xs">
              These lines are excluded from the generated lab PDF. If you upload a manual report
              instead, the uploaded PDF must contain ALL of the patient's tests because it replaces
              any open lab draft.
            </p>
          </div>
        }

        @if (saveError(); as err) {
          <div
            role="alert"
            class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800"
          >
            <span>{{ err.message }}</span>
            @if (err.canReload) {
              <ui-button
                label="Reload worksheet"
                size="small"
                [outlined]="true"
                severity="danger"
                (onClick)="reloadFromConflict()"
              />
            }
          </div>
        }

        <div class="space-y-4">
          @for (view of testViews(); track view.test.catalog_item_id) {
            <ui-card>
              <div
                class="flex flex-wrap items-center justify-between gap-3 border-b border-surface-200 bg-surface-50 px-4 py-3"
              >
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-2">
                    <h2 class="text-sm font-semibold text-surface-900">
                      {{ view.test.test_name }}
                    </h2>
                    @if (view.test.test_code) {
                      <span class="font-mono text-xs text-surface-600">{{
                        view.test.test_code
                      }}</span>
                    }
                    @if (view.test.package_name) {
                      <ui-status-badge status="in_progress" [label]="view.test.package_name" />
                    }
                    @if (view.test.not_set_up) {
                      <ui-status-badge status="not_setup" label="Not set up" />
                    }
                  </div>
                  <div class="mt-1 flex flex-wrap items-center gap-2 text-xs text-surface-600">
                    @if (view.test.department) {
                      <span>{{ view.test.department }}</span>
                    }
                    @if (view.test.sample_tube; as tube) {
                      <span>
                        · Bottle
                        <span class="font-mono text-surface-800">{{
                          tube.bottle_barcode ?? tube.tube_code
                        }}</span>
                      </span>
                      <ui-status-badge
                        [status]="tube.status === 'received' ? 'received_by_lab' : tube.status"
                        [label]="tube.status"
                      />
                    } @else {
                      <ui-status-badge status="draft" label="No sample tube" />
                    }
                  </div>
                </div>
                <ui-status-badge
                  [status]="view.test.status"
                  [label]="itemStatusLabel(view.test.status)"
                />
              </div>

              @if (view.test.not_set_up) {
                <p class="px-4 py-4 text-sm text-surface-700">
                  Not set up: this test has no active parameters configured yet and will be excluded
                  from the generated lab report PDF. Other tests on this worksheet can still be
                  entered and saved normally. If uploading a manual PDF on Reports instead, the
                  uploaded PDF must contain ALL of the patient's tests because it replaces any open
                  lab draft.
                </p>
              } @else {
                @if (!view.tubeReceived) {
                  <p class="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
                    Sample tube is not received in the lab yet. Entry is locked until receipt.
                  </p>
                } @else if (view.test.status === 'signed') {
                  <p
                    class="border-b border-emerald-200 bg-emerald-50 px-4 py-2 text-xs text-emerald-900"
                  >
                    Signed
                    @if (view.test.signed_by_name) {
                      by {{ view.test.signed_by_name }}
                    }
                    . Values are locked and cannot be edited here.
                  </p>
                } @else if (view.recalculate) {
                  <p
                    role="status"
                    class="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900"
                  >
                    The setup of this test changed after its results were saved. Check the values
                    below and save, so that calculated results and flags are worked out again.
                  </p>
                }

                <div [class]="tableStyles.wrap">
                  <table [class]="tableStyles.table">
                    <thead [class]="tableStyles.thead">
                      <tr>
                        <th scope="col" [class]="tableStyles.th">Parameter</th>
                        <th scope="col" [class]="tableStyles.th">Result</th>
                        <th scope="col" [class]="tableStyles.th">Unit</th>
                        <th scope="col" [class]="tableStyles.th">Flag</th>
                        <th scope="col" [class]="tableStyles.th">Reference range</th>
                        <th scope="col" [class]="tableStyles.th">Comment</th>
                      </tr>
                    </thead>
                    <tbody [class]="tableStyles.tbody">
                      @for (row of view.rows; track row.param.id) {
                        @if (row.sectionHeading) {
                          <tr class="bg-surface-50">
                            <td
                              colspan="6"
                              class="px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider text-surface-700"
                            >
                              {{ row.sectionHeading }}
                            </td>
                          </tr>
                        }
                        <tr
                          [class]="
                            row.isCritical
                              ? 'bg-red-50/70 border-l-4 border-red-700'
                              : tableStyles.tr
                          "
                        >
                          <td [class]="tableTdMid">
                            <div class="font-medium text-surface-900">{{ row.param.name }}</div>
                            <div
                              class="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-surface-600"
                            >
                              @if (row.param.method) {
                                <span>{{ row.param.method }}</span>
                              }
                              @if (row.isCalculated) {
                                <ui-status-badge status="calculated" />
                              }
                              @if (!row.param.active) {
                                <ui-status-badge status="draft" label="Switched off" />
                              }
                              @if (row.existing?.entered_by_name) {
                                <span>Entered by {{ row.existing?.entered_by_name }}</span>
                              }
                            </div>
                          </td>
                          <td [class]="tableTdMid">
                            @if (row.isCalculated) {
                              <input
                                type="text"
                                readonly
                                [attr.aria-label]="row.param.name + ' (calculated)'"
                                [ngModel]="row.displayValue"
                                placeholder="Calculated automatically"
                                class="h-9 w-40 rounded-lg border border-primary-200 bg-primary-50/40 px-2.5 font-mono text-sm text-primary-900"
                              />
                            } @else if (!row.param.active) {
                              <div class="flex items-center gap-2">
                                <input
                                  type="text"
                                  readonly
                                  [attr.aria-label]="row.param.name + ' (switched off)'"
                                  [ngModel]="row.displayValue"
                                  placeholder="Removed when you save"
                                  class="h-9 w-40 rounded-lg border border-surface-300 bg-surface-100 px-2.5 font-mono text-sm text-surface-900"
                                />
                                @if (!view.readOnly && row.displayValue) {
                                  <ui-button
                                    label="Remove"
                                    size="small"
                                    severity="secondary"
                                    [text]="true"
                                    [ariaLabel]="'Remove the result of ' + row.param.name"
                                    (onClick)="
                                      setValue(view.test.catalog_item_id, row.param.id, '')
                                    "
                                  />
                                }
                              </div>
                              @if (!view.readOnly && row.displayValue) {
                                <p class="mt-1 max-w-56 text-xs text-surface-600">
                                  Switched off in Test setup, but this saved result is still printed
                                  on the report.
                                </p>
                              }
                            } @else if (
                              row.param.data_type === 'select' && row.options.length > 0
                            ) {
                              <select
                                [attr.data-result-input]="
                                  keyOf(view.test.catalog_item_id, row.param.id)
                                "
                                [attr.aria-label]="row.param.name"
                                [disabled]="view.readOnly"
                                [ngModel]="row.displayValue"
                                (ngModelChange)="
                                  setValue(view.test.catalog_item_id, row.param.id, $event)
                                "
                                (keydown.enter)="focusNextResultInput($event)"
                                class="h-9 w-40 rounded-lg border border-surface-300 bg-surface-0 px-2.5 text-sm text-surface-900 disabled:bg-surface-100"
                              >
                                <option value="">Select…</option>
                                @for (opt of row.options; track opt) {
                                  <option [value]="opt">{{ opt }}</option>
                                }
                              </select>
                            } @else {
                              <input
                                type="text"
                                [attr.data-result-input]="
                                  keyOf(view.test.catalog_item_id, row.param.id)
                                "
                                [attr.aria-label]="row.param.name"
                                [disabled]="view.readOnly"
                                [ngModel]="row.displayValue"
                                (ngModelChange)="
                                  setValue(view.test.catalog_item_id, row.param.id, $event)
                                "
                                (keydown.enter)="focusNextResultInput($event)"
                                [placeholder]="
                                  row.param.data_type === 'numeric' ? '0.00' : 'Enter result'
                                "
                                [attr.aria-invalid]="row.unreadable ? 'true' : null"
                                [attr.aria-describedby]="
                                  row.unreadable || row.typeAgain ? 'hint-' + row.param.id : null
                                "
                                [class]="
                                  (row.param.data_type === 'text' ? 'w-48 ' : 'w-36 font-mono ') +
                                  (row.unreadable ? 'border-red-600 ' : 'border-surface-300 ') +
                                  'h-9 rounded-lg border bg-surface-0 px-2.5 text-sm text-surface-900 focus:border-primary-600 focus:outline-none disabled:bg-surface-100'
                                "
                              />
                            }
                            @if (row.unreadable) {
                              <p
                                [id]="'hint-' + row.param.id"
                                class="mt-1 max-w-56 text-xs font-medium text-red-700"
                              >
                                This number cannot be read. Type only the number, without a unit,
                                star or letter. Use a point for decimals, such as 12.5.
                              </p>
                            } @else if (row.typeAgain) {
                              <p
                                [id]="'hint-' + row.param.id"
                                class="mt-1 max-w-56 text-xs font-medium text-amber-900"
                              >
                                Saved as {{ row.existing?.value_text }}
                                {{ row.existing?.unit ?? '(no unit)' }}. The unit changed: type the
                                result again{{ row.param.unit ? ' in ' + row.param.unit : '' }}.
                              </p>
                            }
                          </td>
                          <td [class]="tableTdMid + ' text-xs text-surface-700'">
                            {{ row.unit || '—' }}
                          </td>
                          <td [class]="tableTdMid + ' whitespace-nowrap'">
                            @if (row.displayValue.trim()) {
                              <ui-status-badge
                                [status]="row.flag ?? 'not_assessed'"
                                [label]="row.badge.text"
                              />
                            } @else {
                              <span class="text-xs text-surface-500">—</span>
                            }
                          </td>
                          <td [class]="tableTdMid + ' text-xs text-surface-700'">
                            @if (row.referenceText) {
                              {{ row.referenceText }}
                            } @else if (!row.asSaved && row.param.ranges.length > 0) {
                              <span class="text-amber-800">No interval for this age/sex</span>
                            } @else {
                              —
                            }
                          </td>
                          <td [class]="tableTdMid">
                            <input
                              type="text"
                              maxlength="1000"
                              [attr.aria-label]="row.param.name + ' comment'"
                              [disabled]="view.readOnly || row.isCalculated || row.noComment"
                              [ngModel]="
                                comments()[keyOf(view.test.catalog_item_id, row.param.id)] ?? ''
                              "
                              (ngModelChange)="
                                setComment(view.test.catalog_item_id, row.param.id, $event)
                              "
                              placeholder="Optional note"
                              class="h-8 w-full min-w-28 rounded-lg border border-surface-200 bg-surface-0 px-2.5 text-xs text-surface-900 disabled:bg-surface-100"
                            />
                          </td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }
            </ui-card>
          }
        </div>

        @if (ws.prior_attempts.length > 0) {
          <ui-card>
            <ui-card-header
              title="Prior sample collection attempts (read-only)"
              [count]="ws.prior_attempts.length"
            />
            <div class="p-4 space-y-3">
              @for (prior of ws.prior_attempts; track prior.attempt) {
                <div class="rounded-xl border border-surface-200 bg-surface-50 p-3 text-xs">
                  <div class="font-semibold text-surface-800">
                    {{ prior.attempt > 1 ? 'Attempt ' + prior.attempt : 'Initial collection' }}
                    @if (prior.collected_at) {
                      · collected {{ formatTimestamp(prior.collected_at) }}
                    }
                  </div>
                  <ul class="mt-1 space-y-1 text-surface-700">
                    @for (item of prior.items; track item.work_item_id) {
                      <li>
                        {{ item.test_name }} (tube {{ item.tube_code }}) — {{ item.status }} ·
                        {{ item.results.length }} result{{ item.results.length === 1 ? '' : 's' }}
                      </li>
                    }
                  </ul>
                </div>
              }
            </div>
          </ui-card>
        }

        <!-- Sticky bottom action bar so Save remains visible while scrolling long worksheets -->
        <div
          data-testid="sticky-save-bar"
          class="sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-surface-200 bg-surface-0/95 px-4 py-3 shadow-md backdrop-blur"
        >
          <div class="text-xs text-surface-700">
            @if (hasUnreadableNumber()) {
              <span class="font-semibold text-red-700">
                Correct the number marked in red, then save.
              </span>
            } @else if (dirty()) {
              <span class="font-semibold text-primary-800">Unsaved edits ready to save.</span>
            } @else if (canSave()) {
              <span class="font-semibold text-amber-900">
                Save to work out the results of a changed test again.
              </span>
            } @else if (!hasEditableTests()) {
              <span>Worksheet is currently read-only.</span>
            } @else {
              <span data-testid="enter-hint" class="hidden md:inline"
                >Press Enter inside any result field to move to the next input box.</span
              >
            }
          </div>
          <div class="ml-auto flex items-center gap-2">
            <a
              [routerLink]="[labBasePath() + '/verify', ws.order_id, ws.patient.patient_row_id]"
              class="inline-flex items-center gap-1.5 rounded-lg border border-surface-300 bg-surface-0 px-3 py-1.5 text-xs font-medium text-surface-800 hover:bg-surface-50 transition-colors"
            >
              <span>Open verify</span>
              <i class="pi pi-arrow-right text-[10px]" aria-hidden="true"></i>
            </a>
            <span class="hidden md:inline-flex" data-testid="top-save-wrap">
              <ui-button
                [label]="saving() ? 'Saving…' : 'Save results'"
                icon="pi pi-save"
                severity="primary"
                [loading]="saving()"
                [disabled]="!canSave()"
                (onClick)="save()"
              />
            </span>
          </div>
        </div>
      }
    </div>
  `,
})
export class LabResultEntryComponent implements OnInit, HasUnsavedChanges {
  private readonly hostEl = inject(ElementRef<HTMLElement>);
  readonly tableStyles = UI_TABLE_STYLES;
  readonly ageText = patientAgeText;
  readonly tableTdMid = UI_TABLE_STYLES.td.replace('align-top', 'align-middle');
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly resultsService = inject(LabResultsService);
  private readonly staffState = inject(StaffStateService, { optional: true });
  private readonly toast = inject(ToastService);
  readonly labBasePath = computed(() => (this.staffState?.isPartnerLab?.() ? '/my-lab' : '/lab'));

  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly saving = signal(false);
  readonly saveError = signal<{ message: string; canReload: boolean } | null>(null);
  readonly worksheet = signal<LabWorksheet | null>(null);

  readonly values = signal<Record<string, string>>({});
  readonly comments = signal<Record<string, string>>({});
  readonly savedSnapshot = signal(snapshotState({}, {}));
  /** Counts the worksheets asked for: only the last one may fill the page. */
  private loadNumber = 0;

  readonly dirty = computed(
    () => snapshotState(this.values(), this.comments()) !== this.savedSnapshot(),
  );

  readonly testViews = computed(() => {
    const ws = this.worksheet();
    if (!ws) return [];
    const gender = normalizeGender(ws.patient.gender);
    const ageDays = ws.patient.age_days;
    const vals = this.values();

    return ws.tests.map((test) => {
      const tubeReceived = test.sample_tube?.status === 'received';
      const readOnly = isReadOnly(test);
      const resultMap = new Map<string, LabWorksheetResult>(
        test.results.map((r) => [r.parameter_id, r]),
      );

      const manualMap = new Map<string, string>();
      const active = test.parameters.filter((p) => p.active);
      for (const p of active) {
        if (p.formula === null) {
          const val = vals[this.keyOf(test.catalog_item_id, p.id)] ?? '';
          if (val.trim()) manualMap.set(p.id, val.trim());
        }
      }
      const computedMap = computeFormulaResults(
        active.map((p) => ({ id: p.id, code: p.code, formula: p.formula })),
        manualMap,
        { ageYears: ageDays / DAYS_PER_YEAR, gender },
      );

      let lastSection: string | null = null;
      const rows = test.parameters.map((param: LabParameter) => {
        const sectionHeading =
          param.section && param.section !== lastSection ? param.section : null;
        if (param.section) lastSection = param.section;

        const isCalculated = param.formula !== null;
        const existing = resultMap.get(param.id);
        const isSigned = test.status === 'signed';
        // What was signed, or saved before a switch-off, stays as it was, whatever the setup says now.
        const asSaved = isSigned || !param.active;
        const displayValue = isSigned
          ? (existing?.value_text ?? '')
          : isCalculated
            ? (computedMap.get(param.id) ?? '')
            : (vals[this.keyOf(test.catalog_item_id, param.id)] ?? '');
        const isNumber = param.active && !isCalculated && param.data_type === 'numeric';
        const typeAgain = savedInOtherUnit(test, param, existing);

        const mappedRanges = param.ranges.map((r) => ({
          gender: r.gender,
          minAgeDays: r.min_age_days,
          maxAgeDays: r.max_age_days,
          lowValue: r.low_value,
          highValue: r.high_value,
          criticalLow: r.critical_low,
          criticalHigh: r.critical_high,
          textRange: r.text_range,
        }));
        const range = selectReferenceRange(mappedRanges, gender, ageDays);
        const savedText = existing?.reference_text ?? '-';
        const flag = asSaved
          ? (existing?.flag ?? null)
          : evaluateResultFlag(displayValue, range, param.data_type, param.select_options).flag;

        return {
          param,
          sectionHeading,
          isCalculated,
          displayValue,
          existing,
          options: splitOptions(param.select_options),
          asSaved,
          unit: asSaved && existing ? existing.unit : param.unit,
          referenceText: asSaved
            ? savedText === '-'
              ? null
              : savedText
            : range && formatReferenceText(range),
          flag,
          badge: flagDisplay(flag),
          isCritical: flag === 'critical_low' || flag === 'critical_high',
          typeAgain,
          unreadable: !readOnly && isNumber && isUnreadableNumber(displayValue),
          // A comment alone is never sent for these: it would go with an empty value and remove the result.
          noComment: !param.active || (typeAgain && !displayValue.trim()),
          savedIsUnusable:
            typeAgain || (isNumber && isUnreadableNumber(existing?.value_text ?? '')),
        };
      });

      // These the lab types again itself. Any other outdated result is put right by saving.
      const typedAgain = new Set(rows.filter((r) => r.savedIsUnusable).map((r) => r.param.code));
      const recalculate =
        !readOnly && (test.outdated_parameter_codes ?? []).some((code) => !typedAgain.has(code));

      return { test, tubeReceived, readOnly, rows, recalculate };
    });
  });

  readonly hasEditableTests = computed(() => this.testViews().some((v) => !v.readOnly));
  readonly hasUnreadableNumber = computed(() =>
    this.testViews().some((v) => v.rows.some((r) => r.unreadable)),
  );
  readonly canSave = computed(
    () =>
      !this.saving() &&
      this.hasEditableTests() &&
      !this.hasUnreadableNumber() &&
      (this.dirty() || this.testViews().some((v) => v.recalculate)),
  );
  readonly uncoveredOrderLineNames = computed(() => {
    const lines = this.worksheet()?.uncovered_order_lines ?? [];
    return lines.length > 0 ? lines.map((l) => l.item_name).join(', ') : null;
  });

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const orderId = params.get('orderId') ?? '';
      const patientRowId = params.get('patientRowId') ?? '';
      if (orderId && patientRowId) {
        void this.loadWorksheet(orderId, patientRowId);
      } else {
        this.loadError.set('Missing order or patient identifier.');
        this.loading.set(false);
      }
    });
  }

  canDeactivate(): boolean {
    if (!this.dirty()) return true;
    return window.confirm('You have unsaved result entries. Leave this page and discard them?');
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.dirty()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  keyOf(catalogItemId: string, parameterId: string): string {
    return `${catalogItemId}:${parameterId}`;
  }

  formatTimestamp(iso: string): string {
    return new Date(iso).toLocaleString();
  }

  itemStatusLabel(status: LabWorksheetTest['status']): string {
    if (status === 'signed') return 'Signed';
    if (status === 'entered') return 'Entered';
    return 'Pending';
  }

  itemStatusSeverity(status: LabWorksheetTest['status']): 'secondary' | 'info' | 'success' {
    if (status === 'signed') return 'success';
    if (status === 'entered') return 'info';
    return 'secondary';
  }

  setValue(catalogItemId: string, parameterId: string, value: string): void {
    const key = this.keyOf(catalogItemId, parameterId);
    this.values.update((prev) => ({ ...prev, [key]: value }));
  }

  setComment(catalogItemId: string, parameterId: string, value: string): void {
    const key = this.keyOf(catalogItemId, parameterId);
    this.comments.update((prev) => ({ ...prev, [key]: value }));
  }

  focusNextResultInput(event: Event): void {
    event.preventDefault();
    const current = event.target as HTMLElement | null;
    if (!current) return;
    const inputs = Array.from(
      (this.hostEl.nativeElement as HTMLElement).querySelectorAll(
        '[data-result-input]:not([disabled])',
      ),
    ) as Array<HTMLInputElement | HTMLSelectElement>;
    const idx = inputs.indexOf(current as HTMLInputElement | HTMLSelectElement);
    if (idx === -1 || idx + 1 >= inputs.length) return;
    const next = inputs[idx + 1]!;
    next.focus();
    if (next instanceof HTMLInputElement && typeof next.select === 'function') {
      next.select();
    }
  }

  async loadCurrent(): Promise<void> {
    const orderId = this.route.snapshot.paramMap.get('orderId') ?? '';
    const patientRowId = this.route.snapshot.paramMap.get('patientRowId') ?? '';
    if (orderId && patientRowId) {
      await this.loadWorksheet(orderId, patientRowId);
    }
  }

  async reloadFromConflict(): Promise<void> {
    await this.loadCurrent();
  }

  async onPatientSelect(event: Event): Promise<void> {
    const selectEl = event.target as HTMLSelectElement | null;
    const ws = this.worksheet();
    if (!selectEl || !ws) return;
    const nextPatientRowId = selectEl.value;
    if (nextPatientRowId === ws.patient.patient_row_id) return;
    const switched = await this.switchPatient(nextPatientRowId);
    if (!switched) {
      selectEl.value = ws.patient.patient_row_id;
    }
  }

  async switchPatient(nextPatientRowId: string): Promise<boolean> {
    const ws = this.worksheet();
    if (!ws || nextPatientRowId === ws.patient.patient_row_id) return false;
    if (
      this.dirty() &&
      !window.confirm('You have unsaved result entries. Switch patient and discard them?')
    ) {
      return false;
    }
    this.savedSnapshot.set(snapshotState(this.values(), this.comments()));
    await this.router.navigate([this.labBasePath() + '/results', ws.order_id, nextPatientRowId]);
    return true;
  }

  /**
   * Fills the page with the saved worksheet. After a save, `sent` is what the boxes held when it began: a box that
   * changed since then keeps what was typed, and counts as not saved.
   */
  private applyWorksheet(
    ws: LabWorksheet,
    sent?: { values: Record<string, string>; comments: Record<string, string> },
  ): void {
    this.worksheet.set(ws);
    const nextValues: Record<string, string> = {};
    const nextComments: Record<string, string> = {};
    for (const test of ws.tests) {
      const paramById = new Map(test.parameters.map((p) => [p.id, p]));
      for (const r of test.results) {
        if (r.source === 'calculated') continue;
        const key = this.keyOf(test.catalog_item_id, r.parameter_id);
        const param = paramById.get(r.parameter_id);
        // The box stays empty: the old number must not be saved under the new unit by accident.
        if (!param || !savedInOtherUnit(test, param, r)) nextValues[key] = r.value_text;
        if (r.comment) nextComments[key] = r.comment;
      }
    }
    this.savedSnapshot.set(snapshotState(nextValues, nextComments));
    if (sent) {
      const values = this.values();
      const comments = this.comments();
      for (const test of ws.tests.filter((t) => !isReadOnly(t))) {
        for (const param of test.parameters) {
          const key = this.keyOf(test.catalog_item_id, param.id);
          if ((values[key] ?? '') !== (sent.values[key] ?? '')) nextValues[key] = values[key]!;
          if ((comments[key] ?? '') !== (sent.comments[key] ?? ''))
            nextComments[key] = comments[key]!;
        }
      }
    }
    this.values.set(nextValues);
    this.comments.set(nextComments);
  }

  private async loadWorksheet(orderId: string, patientRowId: string): Promise<void> {
    const load = ++this.loadNumber;
    this.loading.set(true);
    this.loadError.set(null);
    this.saveError.set(null);
    try {
      const res = await firstValueFrom(this.resultsService.getWorksheet(orderId, patientRowId));
      if (load === this.loadNumber) this.applyWorksheet(res.worksheet);
    } catch (err) {
      if (load === this.loadNumber)
        this.loadError.set(errorText(err, 'Could not load lab worksheet.'));
    } finally {
      if (load === this.loadNumber) this.loading.set(false);
    }
  }

  async save(): Promise<void> {
    const ws = this.worksheet();
    if (!ws || !this.canSave()) return;

    const vals = this.values();
    const cmts = this.comments();
    const items: SaveLabResultsRequest['items'] = [];

    for (const view of this.testViews()) {
      if (view.readOnly) continue;
      const test = view.test;
      const resultMap = new Map(test.results.map((r) => [r.parameter_id, r]));
      const entries: SaveLabResultsRequest['items'][number]['entries'] = [];

      for (const row of view.rows) {
        if (row.isCalculated) continue;
        const key = this.keyOf(test.catalog_item_id, row.param.id);
        const curVal = (vals[key] ?? '').trim();
        const curComment = (cmts[key] ?? '').trim();
        const prev = resultMap.get(row.param.id);
        const prevVal =
          prev && prev.source === 'manual' && !row.typeAgain ? prev.value_text.trim() : '';
        const prevComment = (prev?.comment ?? '').trim();
        // Not typed again yet: the saved result stays, and the test cannot be signed until it is.
        if (row.typeAgain && !curVal) continue;

        if (curVal !== prevVal || curComment !== prevComment) {
          entries.push({
            parameter_id: row.param.id,
            value_text: curVal || null,
            comment: curVal ? curComment || null : null,
          });
        }
      }

      // With no entries the API only works out the calculated results and flags again.
      if (entries.length > 0 || view.recalculate) {
        items.push({
          catalog_item_id: test.catalog_item_id,
          expected_revision: test.revision,
          entries,
        });
      }
    }

    if (items.length === 0) return;

    this.saving.set(true);
    this.saveError.set(null);
    // Two patients with the same test have the same keys: an answer never touches the page of another one.
    const load = this.loadNumber;
    try {
      const res = await firstValueFrom(
        this.resultsService.saveResults(ws.order_id, ws.patient.patient_row_id, { items }),
      );
      if (load !== this.loadNumber) {
        this.toast.add({ severity: 'success', summary: `Results of ${ws.patient.name} saved` });
        return;
      }
      this.applyWorksheet(res.worksheet, { values: vals, comments: cmts });
      this.toast.add({
        severity: 'success',
        summary: 'Results saved',
        ...(this.dirty() ? { detail: 'What you typed in the meantime is not saved yet.' } : {}),
      });
    } catch (err) {
      if (load !== this.loadNumber) {
        this.toast.add({
          severity: 'error',
          summary: `Results of ${ws.patient.name} not saved`,
          detail: errorText(err, 'Could not save results.'),
        });
        return;
      }
      // On 409 or error, keep all typed values and comments untouched so nothing is lost.
      const isConflict = err instanceof ApiClientError && err.status === 409;
      this.saveError.set({
        message: errorText(err, 'Could not save results.'),
        canReload: isConflict,
      });
    } finally {
      this.saving.set(false);
    }
  }
}
