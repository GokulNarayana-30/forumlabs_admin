import { CommonModule } from '@angular/common';
import { Component, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiClientError } from '../../../core/api/api-client.service';
import { errorText } from '../../../core/api/error-text';
import { StaffStateService } from '../../../core/state/staff-state.service';
import { ToastService } from '../../../shared/ui/toast.service';
import {
  UI_TABLE_STYLES,
  UiButtonComponent,
  UiCardComponent,
  UiCardHeaderComponent,
  UiDialogComponent,
  UiEmptyRowComponent,
  UiStatusBadgeComponent,
  UiTagComponent,
} from '../../../shared/ui';
import {
  OPEN_AGE_DAYS,
  ageToDays,
  defaultRangeText,
  evaluateResultFlag,
  formatAgeBand,
  isOpenEndedAge,
  rangeCoverageGaps,
  selectReferenceRange,
  splitAgeDays,
  validateReferenceRanges,
  type AgeUnit,
  type LabParameterDataType,
  type LabPatientGender,
  type LabRangeGender,
  type LabResultFlag,
  type RangeProblem,
  type ReferenceRangeInput,
} from '../domain/lab-domain';
import type { HasUnsavedChanges } from '../guards/unsaved-ranges.guard';
import type { LabParameter, LabReferenceRange, LabTestDetail } from '../models/lab-setup.models';
import { LabSetupService } from '../services/lab-setup.service';

interface BandRow {
  key: string;
  sex: LabRangeGender;
  fromValue: string;
  fromUnit: AgeUnit;
  underValue: string;
  underUnit: AgeUnit;
  low: string;
  high: string;
  criticalLow: string;
  criticalHigh: string;
  text: string;
}

const SEX_LABEL: Record<LabRangeGender, string> = { any: 'Any', male: 'Male', female: 'Female' };
const SEX_ORDER: Record<LabRangeGender, number> = { any: 0, male: 1, female: 2 };
const UNITS: AgeUnit[] = ['days', 'months', 'years'];

let rowSequence = 0;
const nextKey = () => `band-${++rowSequence}`;
const numberText = (v: number | null | undefined) => (v == null ? '' : String(v));

function toBandRow(r: LabReferenceRange, unit: string | null): BandRow {
  const from = splitAgeDays(r.min_age_days);
  const under = isOpenEndedAge(r.max_age_days) ? null : splitAgeDays(r.max_age_days + 1);
  const automatic =
    r.text_range != null && r.text_range === defaultRangeText(r.low_value, r.high_value, unit);
  return {
    key: nextKey(),
    sex: r.gender,
    fromValue: String(from.value),
    fromUnit: from.unit,
    underValue: under ? String(under.value) : '',
    underUnit: under?.unit ?? 'years',
    low: numberText(r.low_value),
    high: numberText(r.high_value),
    criticalLow: numberText(r.critical_low),
    criticalHigh: numberText(r.critical_high),
    text: automatic ? '' : (r.text_range ?? ''),
  };
}

function rowsForParam(param: LabParameter): BandRow[] {
  return [...param.ranges]
    .sort((a, b) => a.min_age_days - b.min_age_days || SEX_ORDER[a.gender] - SEX_ORDER[b.gender])
    .map((r) => toBandRow(r, param.unit));
}

function snapshotOf(rows: readonly BandRow[], source: string): string {
  return JSON.stringify([
    source.trim(),
    rows.map((r) => [
      r.sex,
      r.fromValue,
      r.fromUnit,
      r.underValue,
      r.underUnit,
      r.low,
      r.high,
      r.criticalLow,
      r.criticalHigh,
      r.text,
    ]),
  ]);
}

function readNumber(text: string): number | null | 'invalid' {
  const t = text.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : 'invalid';
}

function toStoredRange(row: BandRow): { range: ReferenceRangeInput; typingProblems: string[] } {
  const typingProblems: string[] = [];
  const from = readNumber(row.fromValue);
  const under = readNumber(row.underValue);
  if (from === 'invalid' || (typeof from === 'number' && from < 0)) {
    typingProblems.push('The starting age must be a number, 0 or more.');
  }
  if (under === 'invalid' || (typeof under === 'number' && under <= 0)) {
    typingProblems.push("The 'under' age must be a number above 0.");
  }
  const limit = (text: string, label: string) => {
    const v = readNumber(text);
    if (v === 'invalid') {
      typingProblems.push(`${label} must be a number.`);
      return null;
    }
    return v;
  };
  return {
    range: {
      gender: row.sex,
      minAgeDays: typeof from === 'number' && from >= 0 ? ageToDays(from, row.fromUnit) : 0,
      maxAgeDays:
        typeof under === 'number' && under > 0
          ? ageToDays(under, row.underUnit) - 1
          : OPEN_AGE_DAYS,
      lowValue: limit(row.low, 'The low limit'),
      highValue: limit(row.high, 'The high limit'),
      criticalLow: limit(row.criticalLow, 'The critical low'),
      criticalHigh: limit(row.criticalHigh, 'The critical high'),
      textRange: row.text.trim() || null,
    },
    typingProblems,
  };
}

/** One band as the pathologist must see it: who it is for, every limit that flags a result, and the printed text. */
function describeBand(r: LabReferenceRange, unit: string | null): string {
  const limits = defaultRangeText(r.low_value, r.high_value, unit);
  const critical = [
    r.critical_low == null ? null : `critical low ${r.critical_low}`,
    r.critical_high == null ? null : `critical high ${r.critical_high}`,
  ];
  const printed = r.text_range && r.text_range !== limits ? `prints "${r.text_range}"` : null;
  const who = r.gender === 'any' ? '' : `${SEX_LABEL[r.gender]}, `;
  const details = [limits, ...critical, printed].filter(Boolean).join(' · ');
  return `${who}${formatAgeBand(r.min_age_days, r.max_age_days)}: ${details}`;
}

/** The ages without a band, named per sex only when the two differ. */
function describeGaps(param: LabParameter): string | null {
  const ranges = param.ranges.map((r) => ({
    gender: r.gender,
    minAgeDays: r.min_age_days,
    maxAgeDays: r.max_age_days,
    lowValue: r.low_value,
    highValue: r.high_value,
    textRange: r.text_range,
  }));
  const male = formatGapsList(rangeCoverageGaps(ranges, 'male'));
  const female = formatGapsList(rangeCoverageGaps(ranges, 'female'));
  if (male === female) return male || null;
  return [male && `male ${male}`, female && `female ${female}`].filter(Boolean).join('; ');
}

function formatGapsList(gaps: ReadonlyArray<[number, number]>): string {
  return gaps.map(([min, max]) => formatAgeBand(min, max)).join(', ');
}

function flagLabel(flag: LabResultFlag | null): { text: string; severity: string } {
  switch (flag) {
    case 'normal':
      return { text: 'Normal', severity: 'success' };
    case 'low':
      return { text: 'Low', severity: 'info' };
    case 'high':
      return { text: 'High', severity: 'warn' };
    case 'critical_low':
      return { text: 'Critical low', severity: 'danger' };
    case 'critical_high':
      return { text: 'Critical high', severity: 'danger' };
    case 'abnormal':
      return { text: 'Abnormal', severity: 'warn' };
    default:
      return { text: 'Not assessed', severity: 'secondary' };
  }
}

@Component({
  selector: 'app-lab-range-editor',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    UiButtonComponent,
    UiCardComponent,
    UiCardHeaderComponent,
    UiDialogComponent,
    UiEmptyRowComponent,
    UiStatusBadgeComponent,
    UiTagComponent,
  ],
  template: `
    <div class="admin-page space-y-5">
      <div class="admin-page-header flex flex-wrap items-start justify-between gap-4">
        <div>
          <a
            [routerLink]="isPartnerLab() ? '/my-lab/ranges' : '/lab/setup/ranges'"
            class="mb-1 inline-flex items-center gap-1 text-xs font-medium text-surface-600 hover:text-primary-800"
          >
            <i class="pi pi-chevron-left text-[10px]" aria-hidden="true"></i>
            Normal ranges
          </a>
          @if (test(); as t) {
            <h1 class="font-bold text-surface-900">Reference ranges · {{ t.name }}</h1>
            <p class="text-sm text-surface-600">
              {{ t.code || t.catalog_item_id }} ·
              {{ t.profile.department || t.sample_type || 'General' }}
              @if (t.profile.container_type) {
                · {{ t.profile.container_type }}
              }
            </p>
          } @else {
            <h1 class="font-bold text-surface-900">Reference ranges</h1>
          }
        </div>
        @if (test(); as t) {
          <div class="flex flex-wrap items-center gap-2">
            @if (canEditSetup()) {
              <ui-button
                label="Add parameter"
                icon="pi pi-plus"
                size="small"
                [outlined]="true"
                severity="secondary"
                (onClick)="openAddParameterDialog()"
              />
            }
            @if (canApproveRanges() && uncheckedParameters().length > 1) {
              <ui-button
                [label]="'Approve all ranges (' + uncheckedParameters().length + ')'"
                icon="pi pi-verified"
                size="small"
                severity="success"
                [disabled]="dirty() || approving()"
                (onClick)="openApproveAllDialog()"
              />
            }
          </div>
        }
      </div>

      @if (loading()) {
        <ui-card>
          <p role="status" class="p-10 text-center text-sm text-surface-600">
            Loading reference ranges…
          </p>
        </ui-card>
      } @else if (loadError()) {
        <div
          role="alert"
          class="space-y-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          <p>{{ loadError() }}</p>
          <ui-button label="Retry" size="small" [outlined]="true" (onClick)="loadTest()" />
        </div>
      } @else if (!selected()) {
        <ui-card>
          <p class="p-6 text-sm text-surface-700">
            This test has no parameters yet.
            @if (canEditSetup()) {
              Add a parameter to begin setting up normal ranges.
            }
          </p>
        </ui-card>
      } @else if (test()) {
        <div class="grid gap-5 md:grid-cols-[15rem_minmax(0,1fr)]">
          <!-- Parameter sidebar -->
          <nav
            aria-label="Parameters"
            class="self-start rounded-xl border border-surface-200 bg-surface-0 p-2.5 shadow-sm md:sticky md:top-4 md:max-h-[calc(100vh-8rem)] md:overflow-y-auto"
          >
            <div class="px-2 pb-2 pt-1 text-xs font-medium text-surface-600">
              {{ parameters().length }} parameter{{ parameters().length === 1 ? '' : 's' }}
            </div>
            <ul class="space-y-0.5">
              @for (item of paramSidebarItems(); track item.param.id) {
                @if (item.heading) {
                  <li
                    class="px-2 pb-1 pt-3 text-[11px] font-bold uppercase tracking-wider text-surface-600"
                  >
                    {{ item.heading }}
                  </li>
                }
                <li>
                  <button
                    type="button"
                    (click)="selectParameter(item.param.id)"
                    [attr.aria-current]="item.param.id === selected()?.id ? 'true' : null"
                    [class]="
                      'w-full rounded-lg px-2.5 py-2 text-left text-sm transition-colors ' +
                      (item.param.id === selected()?.id
                        ? 'bg-primary-50 font-semibold text-primary-900 border border-primary-200'
                        : 'text-surface-800 hover:bg-surface-50')
                    "
                  >
                    <span class="block leading-snug">
                      {{ item.param.name }}
                      @if (!item.param.active) {
                        <span class="text-xs font-normal text-surface-600">(inactive)</span>
                      }
                    </span>
                    <span class="mt-0.5 block text-[11px] font-normal text-surface-600">
                      {{
                        item.param.ranges.length === 0
                          ? 'No ranges'
                          : item.param.ranges.length +
                            ' band' +
                            (item.param.ranges.length === 1 ? '' : 's')
                      }}
                      ·
                      {{ item.param.ranges_status === 'approved' ? 'checked' : 'not checked' }}
                      {{ item.param.formula ? ' · calculated' : '' }}
                    </span>
                  </button>
                </li>
              }
            </ul>
          </nav>

          @if (selected(); as sel) {
            <section aria-labelledby="range-editor-title" class="min-w-0 space-y-4">
              <!-- Parameter details & approval card -->
              <ui-card>
                <div class="p-5">
                  <div class="flex flex-wrap items-start justify-between gap-3">
                    <div class="min-w-0">
                      <div class="flex flex-wrap items-center gap-2">
                        <h2 id="range-editor-title" class="text-lg font-semibold text-surface-900">
                          {{ sel.name }}
                        </h2>
                        <ui-status-badge
                          [status]="sel.ranges_status === 'approved' ? 'approved' : 'unverified'"
                          [label]="
                            sel.ranges_status === 'approved'
                              ? 'Checked by pathologist'
                              : 'Not checked by a pathologist'
                          "
                        />
                        @if (sel.formula !== null) {
                          <ui-status-badge status="calculated" />
                        }
                        @if (!sel.active) {
                          <ui-tag value="Inactive" severity="secondary" />
                        }
                      </div>
                      <p class="mt-0.5 break-all font-mono text-xs text-surface-600">
                        {{ sel.code }} · revision {{ sel.ranges_revision }}
                      </p>
                    </div>

                    <div class="flex flex-wrap items-center gap-2">
                      @if (canEditSetup()) {
                        <ui-button
                          label="Edit parameter"
                          icon="pi pi-pencil"
                          size="small"
                          [outlined]="true"
                          severity="secondary"
                          (onClick)="openEditParameterDialog(sel)"
                        />
                      }
                      @if (canApproveRanges()) {
                        <ui-button
                          [label]="approving() ? 'Approving…' : 'Approve ranges'"
                          icon="pi pi-verified"
                          size="small"
                          severity="success"
                          [loading]="approving()"
                          [disabled]="dirty() || approving() || sel.ranges_status === 'approved'"
                          (onClick)="approveRanges()"
                        />
                      }
                    </div>
                  </div>

                  @if (sel.ranges_status === 'approved') {
                    <p class="mt-2 text-xs text-emerald-800">
                      Approved at revision {{ sel.ranges_approved_revision }}
                      @if (sel.ranges_approved_by_name) {
                        by {{ sel.ranges_approved_by_name }}
                      }
                      @if (sel.ranges_approved_at) {
                        on {{ formatTimestamp(sel.ranges_approved_at) }}
                      }
                      . Editing parameter details or ranges resets approval and bumps the revision.
                    </p>
                  } @else {
                    <p class="mt-2 text-xs text-amber-900">
                      Not checked by a pathologist yet. Signing results for this test is blocked
                      until a pathologist approves this parameter.
                      @if (canEditSetup() && !canApproveRanges()) {
                        Only someone with the Pathologist role can approve. A Super admin needs that
                        role too.
                      }
                    </p>
                  }

                  <dl class="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-xs">
                    <div>
                      <dt class="text-surface-600">Unit</dt>
                      <dd class="mt-0.5 font-medium text-surface-900">{{ sel.unit || '—' }}</dd>
                    </div>
                    <div>
                      <dt class="text-surface-600">Result type</dt>
                      <dd class="mt-0.5 font-medium capitalize text-surface-900">
                        {{ sel.data_type }}
                      </dd>
                    </div>
                    @if (sel.method) {
                      <div>
                        <dt class="text-surface-600">Method</dt>
                        <dd class="mt-0.5 font-medium text-surface-900">{{ sel.method }}</dd>
                      </div>
                    }
                    @if (options().length > 0) {
                      <div>
                        <dt class="text-surface-600">Result options</dt>
                        <dd class="mt-0.5 font-medium text-surface-900">
                          {{ options().join(', ') }}
                        </dd>
                      </div>
                    }
                    @if (sel.formula) {
                      <div>
                        <dt class="text-surface-600">Formula</dt>
                        <dd class="mt-0.5 break-all font-mono text-surface-900">
                          {{ sel.formula }}
                        </dd>
                      </div>
                    }
                    <div>
                      <dt class="text-surface-600">Range source</dt>
                      <dd class="mt-0.5 font-medium text-surface-900">
                        {{ sel.reference_source || 'Not recorded' }}
                      </dd>
                    </div>
                  </dl>

                  @if (canEditSetup()) {
                    <label class="mt-4 grid gap-1.5 text-sm font-medium text-surface-700">
                      Source of these ranges
                      <textarea
                        rows="2"
                        maxlength="300"
                        [ngModel]="source()"
                        (ngModelChange)="source.set($event)"
                        placeholder="e.g. Manufacturer kit insert, CLSI EP28 verification, NABL consensus"
                        class="rounded-xl border border-surface-300 bg-surface-0 px-3 py-2 text-sm font-normal text-surface-900 focus:border-primary-600 focus:outline-none focus:ring-2 focus:ring-primary-100"
                      ></textarea>
                    </label>
                  }
                </div>
              </ui-card>

              <!-- Bands table -->
              <ui-card>
                <ui-card-header
                  title="Reference bands"
                  subtitle="A patient gets the narrowest matching band for their sex and age at collection; a text-only band (for example 'No paediatric interval set') is reported as not assessed. On the report, a | starts a new line: Normal < 150 | High >= 150."
                  [count]="rows().length"
                />

                <div [class]="tableStyles.wrap">
                  <table class="w-full min-w-[46rem] border-collapse text-left">
                    <thead [class]="tableStyles.thead">
                      <tr>
                        <th scope="col" class="px-3 py-2.5">#</th>
                        <th scope="col" class="px-1.5 py-2.5">Sex</th>
                        <th scope="col" class="px-1.5 py-2.5">Age from</th>
                        <th scope="col" class="px-1.5 py-2.5">Under age</th>
                        @if (isNumeric()) {
                          <th scope="col" class="px-1.5 py-2.5">Low</th>
                          <th scope="col" class="px-1.5 py-2.5">High</th>
                          <th scope="col" class="px-1.5 py-2.5">Critical low</th>
                          <th scope="col" class="px-1.5 py-2.5">Critical high</th>
                        }
                        <th scope="col" class="px-1.5 py-2.5">
                          {{ isNumeric() ? 'Report text' : 'Expected result' }}
                        </th>
                        @if (canEditSetup()) {
                          <th scope="col" class="px-1.5 py-2.5">
                            <span class="sr-only">Actions</span>
                          </th>
                        }
                      </tr>
                    </thead>
                    <tbody [class]="tableStyles.tbody">
                      @if (rows().length === 0) {
                        <tr
                          ui-empty-row
                          [colSpan]="isNumeric() ? 10 : 6"
                          message="No bands configured: results show as not assessed unless a band is added."
                        ></tr>
                      }
                      @for (row of rows(); track row.key; let idx = $index) {
                        <tr
                          [class]="'align-top ' + (rowProblems(idx).length ? 'bg-red-50/40' : '')"
                        >
                          <td class="px-3 py-2.5 text-xs tabular-nums text-surface-500">
                            {{ idx + 1 }}
                          </td>
                          <td class="px-1.5 py-2">
                            <select
                              [attr.aria-label]="'Sex, band ' + (idx + 1)"
                              [disabled]="!canEditSetup()"
                              [ngModel]="row.sex"
                              (ngModelChange)="updateRow(row.key, { sex: $event })"
                              class="h-8 w-[5.5rem] rounded-lg border border-surface-300 bg-white px-2 text-sm disabled:bg-surface-50"
                            >
                              @for (s of ['any', 'male', 'female']; track s) {
                                <option [value]="s">{{ sexLabel(s) }}</option>
                              }
                            </select>
                          </td>
                          <td class="px-1.5 py-2">
                            <div class="flex gap-1">
                              <input
                                [attr.aria-label]="'Age from, band ' + (idx + 1)"
                                inputMode="decimal"
                                [disabled]="!canEditSetup()"
                                [ngModel]="row.fromValue"
                                (ngModelChange)="updateRow(row.key, { fromValue: $event })"
                                class="h-8 w-12 rounded-lg border border-surface-300 bg-white px-2 text-sm tabular-nums disabled:bg-surface-50"
                              />
                              <select
                                [attr.aria-label]="'Age from unit, band ' + (idx + 1)"
                                [disabled]="!canEditSetup()"
                                [ngModel]="row.fromUnit"
                                (ngModelChange)="updateRow(row.key, { fromUnit: $event })"
                                class="h-8 w-[5.25rem] rounded-lg border border-surface-300 bg-white px-2 text-sm disabled:bg-surface-50"
                              >
                                @for (u of units; track u) {
                                  <option [value]="u">{{ u }}</option>
                                }
                              </select>
                            </div>
                          </td>
                          <td class="px-1.5 py-2">
                            <div class="flex gap-1">
                              <input
                                [attr.aria-label]="'Under age, band ' + (idx + 1)"
                                inputMode="decimal"
                                placeholder="none"
                                [disabled]="!canEditSetup()"
                                [ngModel]="row.underValue"
                                (ngModelChange)="updateRow(row.key, { underValue: $event })"
                                class="h-8 w-12 rounded-lg border border-surface-300 bg-white px-2 text-sm tabular-nums disabled:bg-surface-50"
                              />
                              <select
                                [attr.aria-label]="'Under age unit, band ' + (idx + 1)"
                                [disabled]="!canEditSetup()"
                                [ngModel]="row.underUnit"
                                (ngModelChange)="updateRow(row.key, { underUnit: $event })"
                                class="h-8 w-[5.25rem] rounded-lg border border-surface-300 bg-white px-2 text-sm disabled:bg-surface-50"
                              >
                                @for (u of units; track u) {
                                  <option [value]="u">{{ u }}</option>
                                }
                              </select>
                            </div>
                            <div class="mt-1 text-[11px] text-surface-500">
                              {{ bandAgeLabel(idx) }}
                            </div>
                          </td>
                          @if (isNumeric()) {
                            <td class="px-1.5 py-2">
                              <input
                                [attr.aria-label]="'Low, band ' + (idx + 1)"
                                inputMode="decimal"
                                [disabled]="!canEditSetup()"
                                [ngModel]="row.low"
                                (ngModelChange)="updateRow(row.key, { low: $event })"
                                class="h-8 w-16 rounded-lg border border-surface-300 bg-white px-2 text-sm tabular-nums disabled:bg-surface-50"
                              />
                            </td>
                            <td class="px-1.5 py-2">
                              <input
                                [attr.aria-label]="'High, band ' + (idx + 1)"
                                inputMode="decimal"
                                [disabled]="!canEditSetup()"
                                [ngModel]="row.high"
                                (ngModelChange)="updateRow(row.key, { high: $event })"
                                class="h-8 w-16 rounded-lg border border-surface-300 bg-white px-2 text-sm tabular-nums disabled:bg-surface-50"
                              />
                            </td>
                            <td class="px-1.5 py-2">
                              <input
                                [attr.aria-label]="'Critical low, band ' + (idx + 1)"
                                inputMode="decimal"
                                [disabled]="!canEditSetup()"
                                [ngModel]="row.criticalLow"
                                (ngModelChange)="updateRow(row.key, { criticalLow: $event })"
                                class="h-8 w-16 rounded-lg border border-surface-300 bg-white px-2 text-sm tabular-nums disabled:bg-surface-50"
                              />
                            </td>
                            <td class="px-1.5 py-2">
                              <input
                                [attr.aria-label]="'Critical high, band ' + (idx + 1)"
                                inputMode="decimal"
                                [disabled]="!canEditSetup()"
                                [ngModel]="row.criticalHigh"
                                (ngModelChange)="updateRow(row.key, { criticalHigh: $event })"
                                class="h-8 w-16 rounded-lg border border-surface-300 bg-white px-2 text-sm tabular-nums disabled:bg-surface-50"
                              />
                            </td>
                          }
                          <td class="px-1.5 py-2">
                            <input
                              [attr.aria-label]="
                                (isNumeric() ? 'Report text' : 'Expected result') +
                                ', band ' +
                                (idx + 1)
                              "
                              [disabled]="!canEditSetup()"
                              [ngModel]="row.text"
                              maxlength="300"
                              [placeholder]="textPlaceholder(idx)"
                              (ngModelChange)="updateRow(row.key, { text: $event })"
                              class="h-8 w-full min-w-36 rounded-lg border border-surface-300 bg-white px-2 text-sm disabled:bg-surface-50"
                            />
                          </td>
                          @if (canEditSetup()) {
                            <td class="px-1.5 py-2">
                              <div class="flex gap-1">
                                <button
                                  type="button"
                                  title="Copy band"
                                  [attr.aria-label]="'Copy, band ' + (idx + 1)"
                                  (click)="copyRow(row.key)"
                                  class="inline-flex h-8 w-8 items-center justify-center rounded-lg text-surface-500 hover:bg-surface-100 hover:text-surface-800"
                                >
                                  <i class="pi pi-copy text-xs" aria-hidden="true"></i>
                                </button>
                                <button
                                  type="button"
                                  title="Remove band"
                                  [attr.aria-label]="'Remove, band ' + (idx + 1)"
                                  (click)="removeRow(row.key)"
                                  class="inline-flex h-8 w-8 items-center justify-center rounded-lg text-surface-500 hover:bg-red-50 hover:text-red-700"
                                >
                                  <i class="pi pi-trash text-xs" aria-hidden="true"></i>
                                </button>
                              </div>
                            </td>
                          }
                        </tr>
                        @if (rowProblems(idx).length > 0) {
                          <tr class="bg-red-50/40">
                            <td></td>
                            <td
                              [attr.colspan]="isNumeric() ? 9 : 5"
                              class="px-2 pb-2.5 text-xs text-red-700"
                            >
                              @for (msg of rowProblems(idx); track msg) {
                                <div>{{ msg }}</div>
                              }
                            </td>
                          </tr>
                        }
                      }
                    </tbody>
                  </table>
                </div>

                @if (canEditSetup()) {
                  <div
                    class="flex flex-wrap items-center justify-between gap-3 border-t border-surface-200 px-5 py-3"
                  >
                    <ui-button
                      label="Add band"
                      icon="pi pi-plus"
                      size="small"
                      [outlined]="true"
                      severity="secondary"
                      (onClick)="addRow()"
                    />
                    <div class="flex flex-wrap items-center gap-2">
                      @if (checked().count > 0) {
                        <span class="inline-flex items-center gap-1 text-xs text-red-700">
                          <i class="pi pi-exclamation-triangle text-xs" aria-hidden="true"></i>
                          {{ checked().count }} problem{{ checked().count === 1 ? '' : 's' }} to fix
                        </span>
                      }
                      <ui-button
                        label="Discard changes"
                        icon="pi pi-undo"
                        size="small"
                        [outlined]="true"
                        severity="secondary"
                        [disabled]="!dirty() || saving()"
                        (onClick)="discard()"
                      />
                      <ui-button
                        [label]="saving() ? 'Saving…' : 'Save ranges'"
                        icon="pi pi-save"
                        size="small"
                        severity="primary"
                        [loading]="saving()"
                        [disabled]="!dirty() || checked().count > 0"
                        (onClick)="saveRanges()"
                      />
                    </div>
                  </div>
                }
              </ui-card>

              @if (notice(); as n) {
                <div
                  [attr.role]="n.kind === 'error' ? 'alert' : 'status'"
                  [class]="
                    'flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-sm ' +
                    (n.kind === 'ok'
                      ? 'border-green-200 bg-green-50 text-green-900'
                      : 'border-red-200 bg-red-50 text-red-800')
                  "
                >
                  <span class="inline-flex items-center gap-2">
                    <i
                      [class]="
                        n.kind === 'ok' ? 'pi pi-check-circle' : 'pi pi-exclamation-triangle'
                      "
                      aria-hidden="true"
                    ></i>
                    {{ n.text }}
                  </span>
                  @if (n.reload) {
                    <ui-button
                      label="Reload"
                      size="small"
                      [outlined]="true"
                      severity="danger"
                      (onClick)="loadTest()"
                    />
                  }
                </div>
              }

              <div class="grid gap-4 lg:grid-cols-2">
                <!-- Ages without a band -->
                <ui-card>
                  <div class="p-4">
                    <h3 class="text-sm font-semibold text-surface-900">Ages without a band</h3>
                    @if (coverageComplete()) {
                      <p class="mt-2 text-sm text-surface-700">
                        Every age has a band for both sexes.
                      </p>
                    } @else {
                      <dl class="mt-2 space-y-2 text-sm">
                        @for (g of coverageGaps(); track g.sex) {
                          <div>
                            <dt class="text-xs font-medium text-surface-600">
                              {{ sexLabel(g.sex) }} patients
                            </dt>
                            <dd class="mt-0.5 text-surface-900">{{ g.text }}</dd>
                          </div>
                        }
                        <p class="text-xs text-surface-600">
                          Results at these ages are not flagged and show as not assessed.
                        </p>
                      </dl>
                    }
                  </div>
                </ui-card>

                <!-- Try a result -->
                <ui-card>
                  <div class="p-4">
                    <h3 class="text-sm font-semibold text-surface-900">Try a result</h3>
                    <p class="mt-0.5 text-xs text-surface-600">
                      Uses the bands above, including unsaved edits. Check values on both sides of
                      each threshold.
                    </p>
                    <div class="mt-3 flex flex-wrap items-end gap-2">
                      <label class="grid gap-1 text-xs text-surface-700">
                        Sex
                        <select
                          [ngModel]="trySex()"
                          (ngModelChange)="trySex.set($event)"
                          class="h-8 w-24 rounded-lg border border-surface-300 bg-surface-0 px-2 text-sm"
                        >
                          <option value="male">Male</option>
                          <option value="female">Female</option>
                          <option value="other">Other</option>
                        </select>
                      </label>
                      <label class="grid gap-1 text-xs text-surface-700">
                        Age
                        <div class="flex gap-1">
                          <input
                            inputMode="decimal"
                            [ngModel]="tryAge()"
                            (ngModelChange)="tryAge.set($event)"
                            class="h-8 w-14 rounded-lg border border-surface-300 bg-surface-0 px-2 text-sm tabular-nums"
                          />
                          <select
                            [ngModel]="tryAgeUnit()"
                            (ngModelChange)="tryAgeUnit.set($event)"
                            class="h-8 rounded-lg border border-surface-300 bg-surface-0 px-2 text-sm"
                          >
                            @for (u of units; track u) {
                              <option [value]="u">{{ u }}</option>
                            }
                          </select>
                        </div>
                      </label>
                      <label class="grid flex-1 gap-1 text-xs text-surface-700">
                        Result
                        <input
                          [ngModel]="tryValue()"
                          (ngModelChange)="tryValue.set($event)"
                          placeholder="Enter value…"
                          class="h-8 min-w-24 rounded-lg border border-surface-300 bg-surface-0 px-2 text-sm"
                        />
                      </label>
                    </div>
                    @if (tryResult(); as preview) {
                      <div
                        class="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-surface-200 bg-surface-50 px-3 py-2 text-xs"
                      >
                        <ui-status-badge
                          [status]="preview.flag ?? 'not_assessed'"
                          [label]="preview.badge.text"
                        />
                        <span class="text-surface-700">
                          Reference shown: {{ preview.referenceText }}
                        </span>
                      </div>
                    }
                  </div>
                </ui-card>
              </div>
            </section>
          }
        </div>
      }

      <!-- Approve All Dialog -->
      <ui-dialog
        [header]="'Approve all ranges · ' + (test()?.name ?? '')"
        [visible]="approveAllOpen()"
        [style]="{ 'max-width': '48rem' }"
        (visibleChange)="approveAllOpen.set($event)"
      >
        <p class="text-sm text-surface-700">
          Check every range below. Only the ticked parameters are approved, exactly as shown here.
        </p>
        <ul class="mt-3 divide-y divide-surface-200 rounded-xl border border-surface-200">
          @for (item of approveAllItems(); track item.param.id) {
            <li>
              <label class="flex cursor-pointer items-start gap-3 px-4 py-3">
                <input
                  type="checkbox"
                  [ngModel]="approveAllTicked().has(item.param.id)"
                  (ngModelChange)="tickApproveAll(item.param.id, $event)"
                  class="mt-1 h-4 w-4 shrink-0 rounded border-surface-300"
                />
                <span class="min-w-0 flex-1 text-sm text-surface-900">
                  <span class="font-semibold">{{ item.param.name }}</span>
                  <span class="ml-2 text-xs text-surface-600">
                    {{ item.param.unit || 'No unit' }}
                    {{ item.param.formula ? ' · calculated: ' + item.param.formula : '' }}
                    {{
                      item.param.select_options ? ' · options: ' + item.param.select_options : ''
                    }}
                    {{ item.param.method ? ' · ' + item.param.method : '' }}
                  </span>
                  @for (band of item.bands; track $index) {
                    <span class="mt-0.5 block tabular-nums">{{ band }}</span>
                  } @empty {
                    <span class="mt-0.5 block text-amber-900">
                      No normal range. Results print without one and are never flagged. Tick only if
                      none is needed.
                    </span>
                  }
                  @if (item.gaps) {
                    <span class="mt-0.5 block text-xs text-amber-900">
                      No band for: {{ item.gaps }}
                    </span>
                  }
                  <span class="mt-0.5 block text-xs text-surface-600">
                    Source: {{ item.param.reference_source || 'Not recorded' }}
                  </span>
                </span>
              </label>
            </li>
          }
        </ul>
        <div dialog-footer class="flex flex-wrap items-center justify-end gap-2">
          <ui-button
            label="Cancel"
            [outlined]="true"
            severity="secondary"
            [disabled]="approving()"
            (onClick)="approveAllOpen.set(false)"
          />
          <ui-button
            [label]="
              approving()
                ? 'Approving…'
                : 'Approve ' + approveAllTicked().size + ' of ' + approveAllItems().length
            "
            icon="pi pi-verified"
            severity="success"
            [loading]="approving()"
            [disabled]="approving() || approveAllTicked().size === 0"
            (onClick)="approveAllRanges()"
          />
        </div>
      </ui-dialog>

      <!-- Edit Parameter Dialog -->
      <ui-dialog
        [header]="'Edit parameter · ' + (editParamTarget()?.code ?? '')"
        [visible]="editDialogOpen()"
        [style]="{ 'max-width': '38rem' }"
        (visibleChange)="editDialogOpen.set($event)"
      >
        <div class="grid gap-3 py-1 sm:grid-cols-2">
          <label class="grid gap-1 text-sm font-medium text-surface-700 sm:col-span-2">
            Name *
            <input
              type="text"
              maxlength="200"
              [ngModel]="editName()"
              (ngModelChange)="editName.set($event)"
              class="h-10 rounded-xl border border-surface-300 px-3 text-sm font-normal text-surface-900"
            />
          </label>
          <label class="grid gap-1 text-sm font-medium text-surface-700">
            Result type
            <select
              [ngModel]="editDataType()"
              (ngModelChange)="editDataType.set($event)"
              class="h-10 rounded-xl border border-surface-300 bg-white px-3 text-sm font-normal text-surface-900"
            >
              <option value="numeric">Numeric</option>
              <option value="select">Select options</option>
              <option value="text">Free text</option>
            </select>
          </label>
          <label class="grid gap-1 text-sm font-medium text-surface-700">
            Unit
            <input
              type="text"
              maxlength="60"
              [ngModel]="editUnit()"
              (ngModelChange)="editUnit.set($event)"
              class="h-10 rounded-xl border border-surface-300 px-3 text-sm font-normal text-surface-900"
            />
          </label>
          @if (editDataType() === 'select') {
            <label class="grid gap-1 text-sm font-medium text-surface-700 sm:col-span-2">
              Select options *
              <input
                type="text"
                maxlength="500"
                [ngModel]="editSelectOptions()"
                (ngModelChange)="editSelectOptions.set($event)"
                class="h-10 rounded-xl border border-surface-300 px-3 text-sm font-normal text-surface-900"
              />
            </label>
          }
          <label class="grid gap-1 text-sm font-medium text-surface-700">
            Method
            <input
              type="text"
              maxlength="120"
              [ngModel]="editMethod()"
              (ngModelChange)="editMethod.set($event)"
              class="h-10 rounded-xl border border-surface-300 px-3 text-sm font-normal text-surface-900"
            />
          </label>
          <label class="grid gap-1 text-sm font-medium text-surface-700">
            Section
            <input
              type="text"
              maxlength="120"
              [ngModel]="editSection()"
              (ngModelChange)="editSection.set($event)"
              class="h-10 rounded-xl border border-surface-300 px-3 text-sm font-normal text-surface-900"
            />
          </label>
          <label class="grid gap-1 text-sm font-medium text-surface-700 sm:col-span-2">
            Formula
            <input
              type="text"
              maxlength="500"
              [ngModel]="editFormula()"
              (ngModelChange)="editFormula.set($event)"
              class="h-10 rounded-xl border border-surface-300 px-3 font-mono text-sm font-normal text-surface-900"
            />
          </label>
          <label class="grid gap-1 text-sm font-medium text-surface-700">
            Sort order
            <input
              type="number"
              min="0"
              max="10000"
              [ngModel]="editSortOrder()"
              (ngModelChange)="editSortOrder.set(+$event || 0)"
              class="h-10 rounded-xl border border-surface-300 px-3 text-sm font-normal text-surface-900"
            />
          </label>
          <label class="flex items-center gap-2 pt-6 text-sm font-medium text-surface-700">
            <input
              type="checkbox"
              [ngModel]="editActive()"
              (ngModelChange)="editActive.set($event)"
              class="h-4 w-4 rounded border-surface-300"
            />
            Active in lab bench
          </label>
        </div>
        @if (editUnitChanged()) {
          <p
            role="note"
            class="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"
          >
            Changing the unit does NOT convert existing numeric limits. Review and update every
            reference band after saving.
          </p>
        }
        @if (editError()) {
          <p role="alert" class="mt-2 text-xs text-red-700">{{ editError() }}</p>
        }
        <div dialog-footer class="flex justify-end gap-2">
          <ui-button
            label="Cancel"
            [outlined]="true"
            severity="secondary"
            [disabled]="editSaving()"
            (onClick)="editDialogOpen.set(false)"
          />
          <ui-button
            label="Save parameter"
            severity="primary"
            [loading]="editSaving()"
            (onClick)="saveEditedParameter()"
          />
        </div>
      </ui-dialog>

      <!-- Add Parameter Dialog -->
      <ui-dialog
        header="Add parameter"
        [visible]="addDialogOpen()"
        [style]="{ 'max-width': '34rem' }"
        (visibleChange)="addDialogOpen.set($event)"
      >
        <div class="grid gap-3 py-1 sm:grid-cols-2">
          <label class="grid gap-1 text-sm font-medium text-surface-700 sm:col-span-2">
            Code *
            <input
              type="text"
              maxlength="100"
              [ngModel]="addCode()"
              (ngModelChange)="addCode.set($event)"
              class="h-10 rounded-xl border border-surface-300 px-3 font-mono text-sm font-normal text-surface-900"
            />
          </label>
          <label class="grid gap-1 text-sm font-medium text-surface-700 sm:col-span-2">
            Name *
            <input
              type="text"
              maxlength="200"
              [ngModel]="addName()"
              (ngModelChange)="addName.set($event)"
              class="h-10 rounded-xl border border-surface-300 px-3 text-sm font-normal text-surface-900"
            />
          </label>
          <label class="grid gap-1 text-sm font-medium text-surface-700">
            Unit
            <input
              type="text"
              maxlength="60"
              [ngModel]="addUnit()"
              (ngModelChange)="addUnit.set($event)"
              class="h-10 rounded-xl border border-surface-300 px-3 text-sm font-normal text-surface-900"
            />
          </label>
          <label class="grid gap-1 text-sm font-medium text-surface-700">
            Type
            <select
              [ngModel]="addDataType()"
              (ngModelChange)="addDataType.set($event)"
              class="h-10 rounded-xl border border-surface-300 bg-white px-3 text-sm font-normal text-surface-900"
            >
              <option value="numeric">Numeric</option>
              <option value="select">Select</option>
              <option value="text">Text</option>
            </select>
          </label>
          @if (addDataType() === 'select') {
            <label class="grid gap-1 text-sm font-medium text-surface-700 sm:col-span-2">
              Options *
              <input
                type="text"
                maxlength="500"
                [ngModel]="addSelectOptions()"
                (ngModelChange)="addSelectOptions.set($event)"
                class="h-10 rounded-xl border border-surface-300 px-3 text-sm font-normal text-surface-900"
              />
            </label>
          }
        </div>
        @if (addError()) {
          <p role="alert" class="mt-2 text-xs text-red-700">{{ addError() }}</p>
        }
        <div dialog-footer class="flex justify-end gap-2">
          <ui-button
            label="Cancel"
            [outlined]="true"
            severity="secondary"
            [disabled]="addSaving()"
            (onClick)="addDialogOpen.set(false)"
          />
          <ui-button
            label="Create parameter"
            severity="primary"
            [loading]="addSaving()"
            (onClick)="createParameter()"
          />
        </div>
      </ui-dialog>
    </div>
  `,
})
export class LabRangeEditorComponent implements OnInit, HasUnsavedChanges {
  private readonly route = inject(ActivatedRoute);
  private readonly setup = inject(LabSetupService);
  private readonly staffState = inject(StaffStateService);
  private readonly toast = inject(ToastService);

  readonly units = UNITS;
  readonly tableStyles = UI_TABLE_STYLES;
  readonly loading = signal(true);
  readonly loadError = signal<string | null>(null);
  readonly test = signal<LabTestDetail | null>(null);
  readonly selectedId = signal<string | null>(null);

  readonly rows = signal<BandRow[]>([]);
  readonly source = signal('');
  readonly savedSnapshot = signal('');
  readonly saving = signal(false);
  readonly approving = signal(false);
  readonly notice = signal<{ kind: 'ok' | 'error'; text: string; reload?: boolean } | null>(null);

  // Approve all dialog
  readonly approveAllOpen = signal(false);
  readonly approveAllTicked = signal<ReadonlySet<string>>(new Set());

  // Result preview inputs
  readonly trySex = signal<LabPatientGender>('male');
  readonly tryAge = signal('35');
  readonly tryAgeUnit = signal<AgeUnit>('years');
  readonly tryValue = signal('');

  // Edit parameter dialog
  readonly editDialogOpen = signal(false);
  readonly editSaving = signal(false);
  readonly editError = signal<string | null>(null);
  readonly editParamTarget = signal<LabParameter | null>(null);
  readonly editName = signal('');
  readonly editUnit = signal('');
  readonly editDataType = signal<LabParameterDataType>('numeric');
  readonly editSelectOptions = signal('');
  readonly editMethod = signal('');
  readonly editSection = signal('');
  readonly editFormula = signal('');
  readonly editSortOrder = signal(0);
  readonly editActive = signal(true);

  // Add parameter dialog
  readonly addDialogOpen = signal(false);
  readonly addSaving = signal(false);
  readonly addError = signal<string | null>(null);
  readonly addCode = signal('');
  readonly addName = signal('');
  readonly addUnit = signal('');
  readonly addDataType = signal<LabParameterDataType>('numeric');
  readonly addSelectOptions = signal('');

  readonly isPartnerLab = computed(() => Boolean(this.staffState.isPartnerLab?.()));
  readonly canEditSetup = computed(
    () => !this.isPartnerLab() && this.staffState.hasRole('pathologist', 'catalog_manager'),
  );
  /** Explicit pathologist role only — super_admin alone or catalog_manager cannot approve ranges. */
  readonly canApproveRanges = computed(
    () => !this.isPartnerLab() && this.staffState.hasExplicitRole('pathologist'),
  );

  readonly parameters = computed(() => this.test()?.parameters ?? []);

  readonly uncheckedParameters = computed(() =>
    this.parameters().filter((p) => p.active && p.ranges_status !== 'approved'),
  );

  readonly approveAllItems = computed(() =>
    this.uncheckedParameters().map((param) => ({
      param,
      bands: param.ranges.map((r) => describeBand(r, param.unit)),
      gaps: param.ranges.length > 0 ? describeGaps(param) : null,
    })),
  );

  readonly selected = computed<LabParameter | null>(() => {
    const params = this.parameters();
    const id = this.selectedId();
    return params.find((p) => p.id === id) ?? params[0] ?? null;
  });

  readonly paramSidebarItems = computed(() => {
    let lastSection: string | null = null;
    return this.parameters().map((param) => {
      const heading = param.section && param.section !== lastSection ? param.section : null;
      if (param.section) lastSection = param.section;
      return { param, heading };
    });
  });

  readonly isNumeric = computed(() => this.selected()?.data_type === 'numeric');

  readonly options = computed(() =>
    (this.selected()?.select_options ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );

  readonly dirty = computed(() => snapshotOf(this.rows(), this.source()) !== this.savedSnapshot());

  readonly editUnitChanged = computed(() => {
    const param = this.editParamTarget();
    if (!param) return false;
    return (this.editUnit().trim() || null) !== (param.unit ?? null);
  });

  private addDiscardConfirmed = false;

  canDeactivate(): boolean {
    if (!this.dirty()) return true;
    return window.confirm('You have unsaved range changes. Leave this page and discard them?');
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.dirty()) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  readonly checked = computed(() => {
    const sel = this.selected();
    if (!sel) {
      return { ranges: [] as ReferenceRangeInput[], problemsByRow: [] as string[][], count: 0 };
    }
    const converted = this.rows().map(toStoredRange);
    const ranges = converted.map((c) => c.range);
    const validation: RangeProblem[] = validateReferenceRanges(ranges, sel.data_type);
    const problemsByRow: string[][] = this.rows().map((_, idx) => [
      ...converted[idx]!.typingProblems,
    ]);
    for (const p of validation) {
      if (p.row != null) problemsByRow[p.row]!.push(p.message);
    }
    const count = problemsByRow.reduce((sum, list) => sum + list.length, 0);
    return { ranges, problemsByRow, count };
  });

  readonly coverageGaps = computed(() => {
    const ranges = this.checked().ranges;
    return (['male', 'female'] as const)
      .map((sex) => {
        const gaps = rangeCoverageGaps(ranges, sex);
        return gaps.length > 0 ? { sex, text: formatGapsList(gaps) } : null;
      })
      .filter((x): x is { sex: 'male' | 'female'; text: string } => x !== null);
  });

  readonly coverageComplete = computed(() => this.coverageGaps().length === 0);

  readonly tryResult = computed(() => {
    const sel = this.selected();
    if (!sel) return null;
    const rawVal = this.tryValue().trim();
    if (!rawVal) return null;
    const ageNum = Number(this.tryAge());
    const ageDays =
      Number.isFinite(ageNum) && ageNum >= 0 ? ageToDays(ageNum, this.tryAgeUnit()) : 0;
    const ranges = this.checked().ranges;
    const matched = selectReferenceRange(ranges, this.trySex(), ageDays);
    const evaluated = evaluateResultFlag(rawVal, matched, sel.data_type, sel.select_options);
    return {
      flag: evaluated.flag,
      badge: flagLabel(evaluated.flag),
      referenceText: evaluated.referenceText,
    };
  });

  ngOnInit(): void {
    void this.loadTest();
  }

  sexLabel(sex: LabRangeGender | string): string {
    return SEX_LABEL[sex as LabRangeGender] ?? sex;
  }

  rowProblems(idx: number): string[] {
    return this.checked().problemsByRow[idx] ?? [];
  }

  bandAgeLabel(idx: number): string {
    const range = this.checked().ranges[idx];
    if (!range || range.minAgeDays > range.maxAgeDays) return '';
    return formatAgeBand(range.minAgeDays, range.maxAgeDays);
  }

  textPlaceholder(idx: number): string {
    const sel = this.selected();
    const r = this.checked().ranges[idx];
    if (!sel || !r) return '';
    return sel.data_type === 'numeric'
      ? (defaultRangeText(r.lowValue, r.highValue, sel.unit) ?? 'e.g. No paediatric interval set')
      : 'Expected result (e.g. Negative)';
  }

  formatTimestamp(iso: string): string {
    return new Date(iso).toLocaleString();
  }

  async loadTest(keepParameterId?: string): Promise<void> {
    const catalogItemId = this.route.snapshot.paramMap.get('catalogItemId');
    if (!catalogItemId) {
      this.loadError.set('Missing catalog test id.');
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    this.loadError.set(null);
    this.notice.set(null);
    try {
      const res = await firstValueFrom(this.setup.getTestSetup(catalogItemId));
      this.test.set(res.test);
      const preferred = keepParameterId ?? this.selectedId();
      const target =
        res.test.parameters.find((p) => p.id === preferred) ?? res.test.parameters[0] ?? null;
      this.selectedId.set(target?.id ?? null);
      this.syncEditorTo(target);
    } catch (err) {
      this.loadError.set(errorText(err, 'Could not load reference ranges for this test.'));
    } finally {
      this.loading.set(false);
    }
  }

  selectParameter(paramId: string): void {
    if (this.dirty() && !window.confirm('Discard unsaved range changes on this parameter?')) {
      return;
    }
    const target = this.parameters().find((p) => p.id === paramId) ?? null;
    this.selectedId.set(target?.id ?? null);
    this.notice.set(null);
    this.syncEditorTo(target);
  }

  private syncEditorTo(param: LabParameter | null): void {
    if (!param) {
      this.rows.set([]);
      this.source.set('');
      this.savedSnapshot.set(snapshotOf([], ''));
      return;
    }
    const nextRows = rowsForParam(param);
    const nextSource = param.reference_source ?? '';
    this.rows.set(nextRows);
    this.source.set(nextSource);
    this.savedSnapshot.set(snapshotOf(nextRows, nextSource));
  }

  /**
   * Takes over a parameter the server saved. The editor is filled again only when it still shows that parameter, and
   * what was typed since the request began (`sent`) stays, as not saved yet. Returns the message with the name of the
   * parameter when another one is open by now.
   */
  private takeSaved(param: LabParameter, sent: string, message: string): string {
    this.replaceParameterInTest(param);
    if (this.selected()?.id !== param.id) return `${param.name}: ${message}`;
    if (snapshotOf(this.rows(), this.source()) === sent) this.syncEditorTo(param);
    else this.savedSnapshot.set(snapshotOf(rowsForParam(param), param.reference_source ?? ''));
    return message;
  }

  updateRow(key: string, patch: Partial<BandRow>): void {
    this.rows.update((list) => list.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  addRow(): void {
    this.rows.update((list) => [
      ...list,
      {
        key: nextKey(),
        sex: 'any',
        fromValue: '0',
        fromUnit: 'years',
        underValue: '',
        underUnit: 'years',
        low: '',
        high: '',
        criticalLow: '',
        criticalHigh: '',
        text: '',
      },
    ]);
  }

  copyRow(key: string): void {
    const list = this.rows();
    const idx = list.findIndex((r) => r.key === key);
    if (idx < 0) return;
    const copy: BandRow = { ...list[idx]!, key: nextKey() };
    this.rows.set([...list.slice(0, idx + 1), copy, ...list.slice(idx + 1)]);
  }

  removeRow(key: string): void {
    this.rows.update((list) => list.filter((r) => r.key !== key));
  }

  discard(): void {
    this.notice.set(null);
    this.syncEditorTo(this.selected());
  }

  async saveRanges(): Promise<void> {
    const sel = this.selected();
    if (!sel || this.checked().count > 0) return;
    const sent = snapshotOf(this.rows(), this.source());
    this.saving.set(true);
    this.notice.set(null);
    try {
      const payload = {
        expected_revision: sel.ranges_revision,
        base_signature: sel.ranges_signature,
        reference_source: this.source().trim() || null,
        ranges: this.checked().ranges.map((r) => ({
          gender: r.gender,
          min_age_days: r.minAgeDays,
          max_age_days: r.maxAgeDays,
          low_value: r.lowValue,
          high_value: r.highValue,
          critical_low: r.criticalLow ?? null,
          critical_high: r.criticalHigh ?? null,
          text_range: r.textRange,
        })),
      };
      const res = await firstValueFrom(this.setup.replaceParameterRanges(sel.id, payload));
      const text = `Saved at revision ${res.parameter.ranges_revision}. Status reset to not checked by a pathologist.`;
      this.notice.set({ kind: 'ok', text: this.takeSaved(res.parameter, sent, text) });
    } catch (err) {
      this.handleConflictOrError(err, 'Could not save ranges.');
    } finally {
      this.saving.set(false);
    }
  }

  async approveRanges(): Promise<void> {
    const sel = this.selected();
    if (!sel || !this.canApproveRanges()) return;
    const sent = snapshotOf(this.rows(), this.source());
    this.approving.set(true);
    this.notice.set(null);
    try {
      const res = await firstValueFrom(
        this.setup.approveParameterRanges(sel.id, {
          expected_revision: sel.ranges_revision,
          base_signature: sel.ranges_signature,
        }),
      );
      const text = `Approved at revision ${res.parameter.ranges_approved_revision}.`;
      this.notice.set({ kind: 'ok', text: this.takeSaved(res.parameter, sent, text) });
    } catch (err) {
      this.handleConflictOrError(err, 'Could not approve ranges.');
    } finally {
      this.approving.set(false);
    }
  }

  openApproveAllDialog(): void {
    if (!this.canApproveRanges() || this.dirty()) return;
    this.notice.set(null);
    this.approveAllTicked.set(
      new Set(
        this.uncheckedParameters()
          .filter((p) => p.ranges.length > 0)
          .map((p) => p.id),
      ),
    );
    this.approveAllOpen.set(true);
  }

  tickApproveAll(parameterId: string, ticked: boolean): void {
    this.approveAllTicked.update((current) => {
      const next = new Set(current);
      if (ticked) next.add(parameterId);
      else next.delete(parameterId);
      return next;
    });
  }

  async approveAllRanges(): Promise<void> {
    const t = this.test();
    const ticked = this.uncheckedParameters().filter((p) => this.approveAllTicked().has(p.id));
    if (!t || !this.canApproveRanges() || this.approving() || ticked.length === 0) return;
    this.approving.set(true);
    try {
      const res = await firstValueFrom(
        this.setup.approveTestRanges(t.catalog_item_id, {
          parameters: ticked.map((p) => ({
            parameter_id: p.id,
            expected_revision: p.ranges_revision,
            base_signature: p.ranges_signature,
          })),
        }),
      );
      for (const param of res.parameters) this.replaceParameterInTest(param);
      this.syncEditorTo(this.selected());
      const left = this.uncheckedParameters().length;
      this.notice.set({
        kind: 'ok',
        text: `Approved ${res.parameters.length} parameters.${left ? ` ${left} still not checked.` : ''}`,
      });
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409) {
        this.notice.set({
          kind: 'error',
          text: 'Someone changed or approved one of these parameters, so nothing was approved. Reload and check them again.',
          reload: true,
        });
      } else {
        // The answer may have been lost after the server saved it, so do not claim either way.
        this.notice.set({
          kind: 'error',
          text: `${errorText(err, 'Could not approve the ranges.')} Reload to see which are approved.`,
          reload: true,
        });
      }
    } finally {
      this.approveAllOpen.set(false);
      this.approving.set(false);
    }
  }

  openEditParameterDialog(param: LabParameter): void {
    this.editParamTarget.set(param);
    this.editName.set(param.name);
    this.editUnit.set(param.unit ?? '');
    this.editDataType.set(param.data_type);
    this.editSelectOptions.set(param.select_options ?? '');
    this.editMethod.set(param.method ?? '');
    this.editSection.set(param.section ?? '');
    this.editFormula.set(param.formula ?? '');
    this.editSortOrder.set(param.sort_order);
    this.editActive.set(param.active);
    this.editError.set(null);
    this.editDialogOpen.set(true);
  }

  async saveEditedParameter(): Promise<void> {
    const param = this.editParamTarget();
    if (!param) return;
    const name = this.editName().trim();
    if (!name) {
      this.editError.set('Parameter name is required.');
      return;
    }
    if (
      this.dirty() &&
      !window.confirm(
        'You have unsaved range changes on this parameter. Saving parameter details will discard them. Continue?',
      )
    ) {
      return;
    }
    this.editSaving.set(true);
    this.editError.set(null);
    try {
      const res = await firstValueFrom(
        this.setup.updateParameter(param.id, {
          expected_revision: param.ranges_revision,
          name,
          unit: this.editUnit().trim() || null,
          data_type: this.editDataType(),
          select_options:
            this.editDataType() === 'select' ? this.editSelectOptions().trim() || null : null,
          method: this.editMethod().trim() || null,
          section: this.editSection().trim() || null,
          formula: this.editFormula().trim() || null,
          sort_order: this.editSortOrder(),
          active: this.editActive(),
        }),
      );
      this.editDialogOpen.set(false);
      await this.loadTest(res.parameter.id);
      this.toast.add({ severity: 'success', summary: 'Parameter updated' });
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'stale_parameter_revision') {
        this.editDialogOpen.set(false);
        this.notice.set({
          kind: 'error',
          text: err.message,
          reload: true,
        });
      } else {
        this.editError.set(errorText(err, 'Could not update parameter.'));
      }
    } finally {
      this.editSaving.set(false);
    }
  }

  openAddParameterDialog(): void {
    if (
      this.dirty() &&
      !window.confirm(
        'You have unsaved range changes. Adding a parameter will discard them. Continue?',
      )
    ) {
      return;
    }
    this.addDiscardConfirmed = this.dirty();
    const t = this.test();
    this.addCode.set(t?.code ? `${t.code}.` : '');
    this.addName.set('');
    this.addUnit.set('');
    this.addDataType.set('numeric');
    this.addSelectOptions.set('');
    this.addError.set(null);
    this.addDialogOpen.set(true);
  }

  async createParameter(): Promise<void> {
    const t = this.test();
    if (!t) return;
    if (
      this.dirty() &&
      !this.addDiscardConfirmed &&
      !window.confirm(
        'You have unsaved range changes. Adding a parameter will discard them. Continue?',
      )
    ) {
      return;
    }
    this.addSaving.set(true);
    this.addError.set(null);
    try {
      const res = await firstValueFrom(
        this.setup.createParameter(t.catalog_item_id, {
          code: this.addCode().trim(),
          name: this.addName().trim(),
          unit: this.addUnit().trim() || null,
          data_type: this.addDataType(),
          select_options:
            this.addDataType() === 'select' ? this.addSelectOptions().trim() || null : null,
          sort_order: t.parameters.length + 1,
        }),
      );
      this.addDiscardConfirmed = false;
      this.addDialogOpen.set(false);
      await this.loadTest(res.parameter.id);
    } catch (err) {
      this.addError.set(errorText(err, 'Could not create parameter.'));
    } finally {
      this.addSaving.set(false);
    }
  }

  private replaceParameterInTest(updated: LabParameter): void {
    this.test.update((current) => {
      if (!current) return current;
      return {
        ...current,
        parameters: current.parameters.map((p) => (p.id === updated.id ? updated : p)),
      };
    });
  }

  private handleConflictOrError(err: unknown, fallback: string): void {
    if (err instanceof ApiClientError && err.status === 409) {
      this.notice.set({ kind: 'error', text: err.message, reload: true });
      return;
    }
    this.notice.set({ kind: 'error', text: errorText(err, fallback) });
  }
}
