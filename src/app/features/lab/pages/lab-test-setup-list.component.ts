import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { errorText } from '../../../core/api/error-text';
import { ApiClientError } from '../../../core/api/api-client.service';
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
import type { LabParameterDataType } from '../domain/lab-domain';
import type { LabSetupStatus, LabTestDetail, LabTestListItem } from '../models/lab-setup.models';
import { LabSetupService } from '../services/lab-setup.service';

@Component({
  selector: 'app-lab-test-setup-list',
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
      <div class="admin-page-header flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 class="font-bold text-surface-900">Normal ranges &amp; test setup</h1>
          <p class="text-sm text-surface-600">
            @if (isPartnerLab()) {
              Read-only reference intervals set by Forum Labs for tests reported through the lab
              module.
            } @else {
              Configure lab parameters, units, formulas, and reference intervals per catalog test.
              Every parameter stays unverified until an explicit pathologist approves it.
            }
          </p>
        </div>
        <ui-button
          label="Refresh"
          icon="pi pi-refresh"
          [outlined]="true"
          severity="secondary"
          [disabled]="loading()"
          (onClick)="loadTests()"
        />
      </div>

      <ui-card>
        <ui-card-header
          title="Catalog tests & setup status"
          subtitle="Pathologist range approval gates diagnostic sign-off"
          [count]="filteredTests().length"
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
              aria-label="Search tests"
              placeholder="Search by test name, code, or department"
              [ngModel]="search()"
              (ngModelChange)="search.set($event)"
              class="h-10 w-full rounded-xl border border-surface-300 bg-surface-0 pl-9 pr-3 text-sm text-surface-900 focus:border-primary-600 focus:outline-none focus:ring-2 focus:ring-primary-100"
            />
          </label>

          <select
            aria-label="Verification status"
            [ngModel]="statusFilter()"
            (ngModelChange)="statusFilter.set($event)"
            class="h-10 rounded-xl border border-surface-300 bg-surface-0 px-3 text-sm text-surface-900"
          >
            <option value="all">All verification states</option>
            <option value="needs_review">Not checked by a pathologist</option>
            <option value="not_set_up">Not set up</option>
            <option value="no_ranges">No ranges (checked)</option>
            <option value="all_approved">Checked by pathologist</option>
          </select>

          <select
            aria-label="Department"
            [ngModel]="departmentFilter()"
            (ngModelChange)="departmentFilter.set($event)"
            class="h-10 rounded-xl border border-surface-300 bg-surface-0 px-3 text-sm text-surface-900"
          >
            <option value="">All departments</option>
            @for (dept of departments(); track dept) {
              <option [value]="dept">{{ dept }}</option>
            }
          </select>

          <select
            aria-label="Catalog visibility"
            [ngModel]="activeFilter()"
            (ngModelChange)="activeFilter.set($event); loadTests()"
            class="h-10 rounded-xl border border-surface-300 bg-surface-0 px-3 text-sm text-surface-900"
          >
            <option value="active">Active catalog tests</option>
            <option value="inactive">Inactive catalog tests</option>
            <option value="all">All catalog tests</option>
          </select>
        </div>

        @if (loading()) {
          <p role="status" class="px-4 py-12 text-center text-sm text-surface-600">
            Loading lab test setup…
          </p>
        } @else if (errorMessage()) {
          <div role="alert" class="space-y-3 px-4 py-12 text-center text-sm text-red-700">
            <p>{{ errorMessage() }}</p>
            <ui-button label="Retry" size="small" [outlined]="true" (onClick)="loadTests()" />
          </div>
        } @else {
          <div [class]="tableStyles.wrap">
            <table aria-label="Lab tests setup" [class]="tableStyles.table">
              <thead [class]="tableStyles.thead">
                <tr>
                  <th scope="col" [class]="tableStyles.th">Test</th>
                  <th scope="col" [class]="tableStyles.th">Department / specimen</th>
                  <th scope="col" [class]="tableStyles.th">Parameters</th>
                  <th scope="col" [class]="tableStyles.th">Pathologist check</th>
                  <th scope="col" [class]="tableStyles.thRight">Actions</th>
                </tr>
              </thead>
              <tbody [class]="tableStyles.tbody">
                @if (filteredTests().length === 0) {
                  <tr
                    ui-empty-row
                    [colSpan]="5"
                    icon="pi pi-sliders-h"
                    message="No tests match the current filters."
                    hint="Clear search or pick another verification filter."
                  ></tr>
                } @else {
                  @for (item of filteredTests(); track item.catalog_item_id) {
                    <tr [class]="tableStyles.tr">
                      <td [class]="tableStyles.td">
                        <div class="font-semibold text-surface-900">{{ item.name }}</div>
                        <div
                          class="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-xs text-surface-600"
                        >
                          <span>{{ item.code || item.catalog_item_id }}</span>
                          @if (!item.active) {
                            <ui-tag value="Inactive" severity="secondary" />
                          }
                        </div>
                      </td>
                      <td [class]="tableStyles.td + ' text-surface-800'">
                        <div>{{ item.department || '—' }}</div>
                        <div class="text-xs text-surface-600">
                          {{ item.sample_type || 'Specimen unset' }}
                          @if (item.container_type) {
                            · {{ item.container_type }}
                          }
                        </div>
                      </td>
                      <td [class]="tableStyles.td + ' tabular-nums text-surface-800'">
                        @if (item.parameter_count === 0) {
                          <span class="text-surface-600">None configured</span>
                        } @else {
                          <span>
                            {{ item.parameter_count }} parameter{{
                              item.parameter_count === 1 ? '' : 's'
                            }}
                          </span>
                          <span class="block text-xs text-surface-600">
                            {{ item.range_count }} range band{{ item.range_count === 1 ? '' : 's' }}
                            @if (item.unverified_parameter_count > 0) {
                              · {{ item.unverified_parameter_count }} unverified
                            }
                          </span>
                        }
                      </td>
                      <td [class]="tableStyles.td">
                        <ui-status-badge
                          [status]="
                            item.setup_status === 'all_approved'
                              ? 'approved'
                              : item.setup_status === 'needs_review'
                                ? 'unverified'
                                : item.setup_status === 'no_ranges'
                                  ? 'not_assessed'
                                  : 'not_setup'
                          "
                          [label]="statusLabel(item.setup_status)"
                        />
                      </td>
                      <td [class]="tableStyles.tdRight">
                        <div class="inline-flex flex-wrap justify-end gap-1.5">
                          @if (canEditSetup()) {
                            <ui-button
                              label="Profile"
                              size="small"
                              [outlined]="true"
                              severity="secondary"
                              (onClick)="openProfileDialog(item)"
                            />
                            <ui-button
                              label="Add parameter"
                              icon="pi pi-plus"
                              size="small"
                              [outlined]="true"
                              severity="secondary"
                              (onClick)="openAddParameterDialog(item)"
                            />
                          }
                          <a
                            [routerLink]="[
                              isPartnerLab() ? '/my-lab/ranges' : '/lab/setup/ranges',
                              item.catalog_item_id,
                            ]"
                            class="inline-flex items-center gap-1 rounded-lg bg-primary-700 px-3 py-1.5 text-xs font-semibold text-surface-0 hover:bg-primary-800 transition-colors"
                          >
                            {{ canEditSetup() ? 'Ranges' : 'View ranges' }}
                          </a>
                        </div>
                      </td>
                    </tr>
                  }
                }
              </tbody>
            </table>
          </div>
        }
      </ui-card>

      <!-- Edit Test Profile Dialog -->
      <ui-dialog
        [header]="'Test lab profile · ' + (profileTarget()?.name ?? '')"
        [visible]="profileDialogOpen()"
        [style]="{ 'max-width': '34rem' }"
        (visibleChange)="profileDialogOpen.set($event)"
      >
        @if (profileLoading()) {
          <p role="status" class="py-4 text-sm text-surface-500">Loading profile…</p>
        } @else if (profileLoadError()) {
          <div
            role="alert"
            class="space-y-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
          >
            <p>{{ profileLoadError() }}</p>
            <ui-button
              label="Retry"
              size="small"
              [outlined]="true"
              (onClick)="loadProfileForTarget()"
            />
          </div>
        } @else {
          <div class="space-y-3 py-1">
            <label class="grid gap-1 text-sm font-medium text-surface-700">
              Department
              <input
                type="text"
                maxlength="120"
                [ngModel]="profileDepartment()"
                (ngModelChange)="profileDepartment.set($event)"
                placeholder="e.g. Biochemistry, Haematology"
                class="h-10 rounded-xl border border-surface-300 px-3 text-sm font-normal text-surface-900"
              />
            </label>
            <label class="grid gap-1 text-sm font-medium text-surface-700">
              Container type
              <input
                type="text"
                maxlength="120"
                [ngModel]="profileContainer()"
                (ngModelChange)="profileContainer.set($event)"
                placeholder="e.g. EDTA Whole Blood (Lavender top)"
                class="h-10 rounded-xl border border-surface-300 px-3 text-sm font-normal text-surface-900"
              />
            </label>
            <label class="grid gap-1 text-sm font-medium text-surface-700">
              Report note / interpretation
              <textarea
                rows="3"
                maxlength="4000"
                [ngModel]="profileInterpretation()"
                (ngModelChange)="profileInterpretation.set($event)"
                placeholder="Printed below the test results on the patient report (optional)."
                class="rounded-xl border border-surface-300 px-3 py-2 text-sm font-normal text-surface-900"
              ></textarea>
            </label>
            @if (profileError()) {
              <p role="alert" class="text-xs text-red-700">{{ profileError() }}</p>
            }
          </div>
        }
        <div dialog-footer class="flex justify-end gap-2">
          <ui-button
            label="Cancel"
            [outlined]="true"
            severity="secondary"
            [disabled]="profileSaving()"
            (onClick)="profileDialogOpen.set(false)"
          />
          <ui-button
            label="Save profile"
            severity="primary"
            [loading]="profileSaving()"
            [disabled]="profileLoading() || !profileLoaded() || profileSaving()"
            (onClick)="saveProfile()"
          />
        </div>
      </ui-dialog>

      <!-- Add Parameter Dialog -->
      <ui-dialog
        [header]="'Add parameter · ' + (paramTarget()?.name ?? '')"
        [visible]="paramDialogOpen()"
        [style]="{ 'max-width': '38rem' }"
        (visibleChange)="paramDialogOpen.set($event)"
      >
        <div class="grid gap-3 py-1 sm:grid-cols-2">
          <label class="grid gap-1 text-sm font-medium text-surface-700">
            Code *
            <input
              type="text"
              maxlength="100"
              [ngModel]="newParamCode()"
              (ngModelChange)="newParamCode.set($event)"
              placeholder="e.g. CBC.HAEMOGLOBIN"
              class="h-10 rounded-xl border border-surface-300 px-3 font-mono text-sm font-normal text-surface-900"
            />
          </label>
          <label class="grid gap-1 text-sm font-medium text-surface-700">
            Name *
            <input
              type="text"
              maxlength="200"
              [ngModel]="newParamName()"
              (ngModelChange)="newParamName.set($event)"
              placeholder="e.g. Haemoglobin"
              class="h-10 rounded-xl border border-surface-300 px-3 text-sm font-normal text-surface-900"
            />
          </label>
          <label class="grid gap-1 text-sm font-medium text-surface-700">
            Result type
            <select
              [ngModel]="newParamDataType()"
              (ngModelChange)="newParamDataType.set($event)"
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
              [ngModel]="newParamUnit()"
              (ngModelChange)="newParamUnit.set($event)"
              placeholder="e.g. g/dL"
              class="h-10 rounded-xl border border-surface-300 px-3 text-sm font-normal text-surface-900"
            />
          </label>
          @if (newParamDataType() === 'select') {
            <label class="grid gap-1 text-sm font-medium text-surface-700 sm:col-span-2">
              Select options (comma-separated) *
              <input
                type="text"
                maxlength="500"
                [ngModel]="newParamSelectOptions()"
                (ngModelChange)="newParamSelectOptions.set($event)"
                placeholder="e.g. Negative,Trace,1+,2+"
                class="h-10 rounded-xl border border-surface-300 px-3 text-sm font-normal text-surface-900"
              />
            </label>
          }
          <label class="grid gap-1 text-sm font-medium text-surface-700">
            Method
            <input
              type="text"
              maxlength="120"
              [ngModel]="newParamMethod()"
              (ngModelChange)="newParamMethod.set($event)"
              class="h-10 rounded-xl border border-surface-300 px-3 text-sm font-normal text-surface-900"
            />
          </label>
          <label class="grid gap-1 text-sm font-medium text-surface-700">
            Section
            <input
              type="text"
              maxlength="120"
              [ngModel]="newParamSection()"
              (ngModelChange)="newParamSection.set($event)"
              class="h-10 rounded-xl border border-surface-300 px-3 text-sm font-normal text-surface-900"
            />
          </label>
          <label class="grid gap-1 text-sm font-medium text-surface-700 sm:col-span-2">
            Formula (optional)
            <input
              type="text"
              maxlength="500"
              [ngModel]="newParamFormula()"
              (ngModelChange)="newParamFormula.set($event)"
              placeholder="e.g. round({TOTAL-LEUCOCYTE-COUNT-TLC} * {NEUTROPHILS} / 100, 2)"
              class="h-10 rounded-xl border border-surface-300 px-3 font-mono text-sm font-normal text-surface-900"
            />
          </label>
          <label class="grid gap-1 text-sm font-medium text-surface-700 sm:col-span-2">
            Reference source (optional)
            <input
              type="text"
              maxlength="300"
              [ngModel]="newParamSource()"
              (ngModelChange)="newParamSource.set($event)"
              class="h-10 rounded-xl border border-surface-300 px-3 text-sm font-normal text-surface-900"
            />
          </label>
          <label class="grid gap-1 text-sm font-medium text-surface-700">
            Sort order
            <input
              type="number"
              min="0"
              max="10000"
              [ngModel]="newParamSortOrder()"
              (ngModelChange)="newParamSortOrder.set(+$event || 0)"
              class="h-10 rounded-xl border border-surface-300 px-3 text-sm font-normal text-surface-900"
            />
          </label>
        </div>
        @if (paramError()) {
          <p role="alert" class="mt-2 text-xs text-red-700">{{ paramError() }}</p>
        }
        <div dialog-footer class="flex justify-end gap-2">
          <ui-button
            label="Cancel"
            [outlined]="true"
            severity="secondary"
            [disabled]="paramSaving()"
            (onClick)="paramDialogOpen.set(false)"
          />
          <ui-button
            label="Create parameter"
            severity="primary"
            [loading]="paramSaving()"
            (onClick)="saveNewParameter()"
          />
        </div>
      </ui-dialog>
    </div>
  `,
})
export class LabTestSetupListComponent implements OnInit {
  readonly tableStyles = UI_TABLE_STYLES;
  private readonly setup = inject(LabSetupService);
  private readonly staffState = inject(StaffStateService);
  private readonly toast = inject(ToastService);

  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly tests = signal<LabTestListItem[]>([]);

  readonly search = signal('');
  readonly statusFilter = signal<'all' | LabSetupStatus>('all');
  readonly departmentFilter = signal('');
  readonly activeFilter = signal<'active' | 'inactive' | 'all'>('active');

  readonly isPartnerLab = computed(() => Boolean(this.staffState.isPartnerLab?.()));
  readonly canEditSetup = computed(
    () => !this.isPartnerLab() && this.staffState.hasRole('pathologist', 'catalog_manager'),
  );

  readonly departments = computed(() => {
    const depts = new Set<string>();
    for (const t of this.tests()) {
      if (t.department) depts.add(t.department);
    }
    return [...depts].sort((a, b) => a.localeCompare(b));
  });

  readonly filteredTests = computed(() => {
    const q = this.search().trim().toLowerCase();
    const st = this.statusFilter();
    const dept = this.departmentFilter();
    return this.tests().filter((t) => {
      if (st !== 'all' && t.setup_status !== st) return false;
      if (dept && t.department !== dept) return false;
      if (q) {
        const hay = `${t.name} ${t.code ?? ''} ${t.department ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  });

  // Profile dialog signals
  readonly profileDialogOpen = signal(false);
  readonly profileLoading = signal(false);
  readonly profileLoaded = signal(false);
  readonly profileLoadError = signal<string | null>(null);
  readonly profileSaving = signal(false);
  readonly profileError = signal<string | null>(null);
  readonly profileTarget = signal<LabTestListItem | null>(null);
  readonly profileDepartment = signal('');
  readonly profileContainer = signal('');
  readonly profileInterpretation = signal('');

  // Create parameter dialog signals
  readonly paramDialogOpen = signal(false);
  readonly paramSaving = signal(false);
  readonly paramError = signal<string | null>(null);
  readonly paramTarget = signal<LabTestListItem | null>(null);
  readonly newParamCode = signal('');
  readonly newParamName = signal('');
  readonly newParamUnit = signal('');
  readonly newParamDataType = signal<LabParameterDataType>('numeric');
  readonly newParamSelectOptions = signal('');
  readonly newParamMethod = signal('');
  readonly newParamSection = signal('');
  readonly newParamFormula = signal('');
  readonly newParamSource = signal('');
  readonly newParamSortOrder = signal(0);

  ngOnInit(): void {
    void this.loadTests();
  }

  async loadTests(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);
    try {
      const res = await firstValueFrom(this.setup.listTests({ active: this.activeFilter() }));
      this.tests.set(res.tests);
    } catch (err) {
      this.errorMessage.set(errorText(err, 'Could not load lab test setup.'));
    } finally {
      this.loading.set(false);
    }
  }

  statusLabel(status: LabSetupStatus): string {
    switch (status) {
      case 'needs_review':
        return 'Not checked by a pathologist';
      case 'all_approved':
        return 'Checked by pathologist';
      case 'no_ranges':
        return 'No ranges (checked)';
      case 'not_set_up':
        return 'Not set up';
    }
  }

  statusSeverity(status: LabSetupStatus): 'warn' | 'success' | 'info' | 'secondary' {
    switch (status) {
      case 'needs_review':
        return 'warn';
      case 'all_approved':
        return 'success';
      case 'no_ranges':
        return 'info';
      case 'not_set_up':
        return 'secondary';
    }
  }

  async openProfileDialog(item: LabTestListItem): Promise<void> {
    this.profileTarget.set(item);
    this.profileDepartment.set(item.department ?? '');
    this.profileContainer.set(item.container_type ?? '');
    this.profileInterpretation.set('');
    this.profileDialogOpen.set(true);
    await this.loadProfileForTarget();
  }

  async loadProfileForTarget(): Promise<void> {
    const item = this.profileTarget();
    if (!item) return;
    this.profileLoading.set(true);
    this.profileLoaded.set(false);
    this.profileLoadError.set(null);
    this.profileError.set(null);
    try {
      const res: { kind: 'lab_test_setup'; test: LabTestDetail } = await firstValueFrom(
        this.setup.getTestSetup(item.catalog_item_id),
      );
      this.profileDepartment.set(res.test.profile.department ?? '');
      this.profileContainer.set(res.test.profile.container_type ?? '');
      this.profileInterpretation.set(res.test.profile.interpretation ?? '');
      this.profileLoaded.set(true);
    } catch (err) {
      this.profileLoadError.set(errorText(err, 'Could not load current test profile.'));
    } finally {
      this.profileLoading.set(false);
    }
  }

  async saveProfile(): Promise<void> {
    const target = this.profileTarget();
    if (!target || !this.profileLoaded()) return;
    this.profileSaving.set(true);
    this.profileError.set(null);
    try {
      await firstValueFrom(
        this.setup.updateTestProfile(target.catalog_item_id, {
          department: this.profileDepartment().trim() || null,
          container_type: this.profileContainer().trim() || null,
          interpretation: this.profileInterpretation().trim() || null,
        }),
      );
      this.profileDialogOpen.set(false);
      this.toast.add({ severity: 'success', summary: 'Lab profile saved' });
      await this.loadTests();
    } catch (err) {
      this.profileError.set(errorText(err, 'Could not save lab profile.'));
    } finally {
      this.profileSaving.set(false);
    }
  }

  openAddParameterDialog(item: LabTestListItem): void {
    this.paramTarget.set(item);
    this.paramError.set(null);
    this.newParamCode.set(item.code ? `${item.code}.` : '');
    this.newParamName.set('');
    this.newParamUnit.set('');
    this.newParamDataType.set('numeric');
    this.newParamSelectOptions.set('');
    this.newParamMethod.set('');
    this.newParamSection.set('');
    this.newParamFormula.set('');
    this.newParamSource.set('');
    this.newParamSortOrder.set(item.parameter_count + 1);
    this.paramDialogOpen.set(true);
  }

  async saveNewParameter(): Promise<void> {
    const target = this.paramTarget();
    if (!target) return;
    const code = this.newParamCode().trim();
    const name = this.newParamName().trim();
    if (!/^[A-Za-z0-9_.-]{1,100}$/.test(code)) {
      this.paramError.set(
        'Parameter code must be 1–100 characters using letters, numbers, ".", "_" or "-".',
      );
      return;
    }
    if (!name) {
      this.paramError.set('Parameter name is required.');
      return;
    }
    if (this.newParamDataType() === 'select' && !this.newParamSelectOptions().trim()) {
      this.paramError.set('Select parameters require comma-separated options.');
      return;
    }

    this.paramSaving.set(true);
    this.paramError.set(null);
    try {
      await firstValueFrom(
        this.setup.createParameter(target.catalog_item_id, {
          code,
          name,
          unit: this.newParamUnit().trim() || null,
          data_type: this.newParamDataType(),
          select_options:
            this.newParamDataType() === 'select'
              ? this.newParamSelectOptions().trim() || null
              : null,
          method: this.newParamMethod().trim() || null,
          section: this.newParamSection().trim() || null,
          formula: this.newParamFormula().trim() || null,
          reference_source: this.newParamSource().trim() || null,
          sort_order: this.newParamSortOrder(),
        }),
      );
      this.paramDialogOpen.set(false);
      this.toast.add({
        severity: 'success',
        summary: 'Parameter created',
        detail: 'Marked unverified until a pathologist approves it.',
      });
      await this.loadTests();
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'parameter_code_exists') {
        this.paramError.set('A parameter with this code already exists on this test.');
      } else {
        this.paramError.set(errorText(err, 'Could not create parameter.'));
      }
    } finally {
      this.paramSaving.set(false);
    }
  }
}
