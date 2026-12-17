import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { errorText } from '../../../core/api/error-text';
import type { LabKind } from '../../../core/state/staff-state.service';
import { LabsService, type CreateLabBody, type LabRecord } from '../services/labs.service';
import { mapPointFromLinkField } from '../services/lab-map-link';

@Component({
  selector: 'app-labs-list',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  template: `
    <div class="admin-page space-y-6">
      <div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 class="text-xl font-bold text-surface-900">Labs</h2>
          <p class="text-xs text-surface-500">
            Manage Forum Labs and partner diagnostic labs, onboarding admins, and lab access status.
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <a
            routerLink="/finance/missing-prices"
            data-testid="labs-missing-prices-link"
            class="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-800 hover:bg-amber-100"
          >
            <i class="pi pi-exclamation-triangle"></i>
            <span>Price missing</span>
          </a>
          <button
            type="button"
            data-testid="add-lab-btn"
            (click)="openCreateModal()"
            class="inline-flex items-center gap-1.5 rounded-full bg-primary-600 px-4 py-2 text-xs font-medium text-surface-0 hover:bg-primary-700"
          >
            <i class="pi pi-plus"></i>
            <span>Add Partner Lab</span>
          </button>
        </div>
      </div>

      @if (errorMessage()) {
        <div
          class="rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-medium text-red-700 flex items-center justify-between"
        >
          <span>{{ errorMessage() }}</span>
          <button
            type="button"
            (click)="errorMessage.set('')"
            class="text-red-700 hover:text-red-900"
          >
            <i class="pi pi-times"></i>
          </button>
        </div>
      }

      @if (successMessage()) {
        <div
          class="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-medium text-emerald-800 flex items-center justify-between"
        >
          <span>{{ successMessage() }}</span>
          <button
            type="button"
            (click)="successMessage.set('')"
            class="text-emerald-700 hover:text-emerald-900"
          >
            <i class="pi pi-times"></i>
          </button>
        </div>
      }

      <div class="rounded-2xl border border-surface-200 bg-surface-0 shadow-sm overflow-hidden">
        <div
          class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-surface-200 p-4 bg-surface-50"
        >
          <div class="flex flex-wrap items-center gap-3">
            <input
              type="search"
              placeholder="Search name, code, city..."
              [ngModel]="search()"
              (ngModelChange)="search.set($event)"
              (keyup.enter)="loadLabs()"
              class="rounded-lg border border-surface-300 bg-surface-0 px-3 py-1.5 text-xs text-surface-900 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
            />
            <select
              aria-label="Filter by lab kind"
              [ngModel]="kindFilter()"
              (ngModelChange)="kindFilter.set($event); loadLabs()"
              class="rounded-lg border border-surface-300 bg-surface-0 px-2.5 py-1.5 text-xs text-surface-900 focus:border-primary-500 focus:outline-none"
            >
              <option value="">All Kinds</option>
              <option value="own">Own</option>
              <option value="partner">Partner</option>
            </select>
            <select
              aria-label="Filter by active status"
              [ngModel]="activeFilter()"
              (ngModelChange)="activeFilter.set($event); loadLabs()"
              class="rounded-lg border border-surface-300 bg-surface-0 px-2.5 py-1.5 text-xs text-surface-900 focus:border-primary-500 focus:outline-none"
            >
              <option value="">All Statuses</option>
              <option value="true">Active</option>
              <option value="false">Inactive</option>
            </select>
            <button
              type="button"
              (click)="loadLabs()"
              class="inline-flex items-center gap-1.5 rounded-full border border-surface-300 bg-surface-0 px-3 py-1.5 text-xs font-medium text-surface-700 hover:bg-surface-50"
            >
              Apply
            </button>
          </div>
          <button
            type="button"
            (click)="loadLabs()"
            [disabled]="loading()"
            class="inline-flex items-center gap-1.5 rounded-full border border-surface-300 bg-surface-0 px-3 py-1.5 text-xs font-medium text-surface-700 hover:bg-surface-50 disabled:opacity-50"
          >
            <i class="pi pi-refresh" [class.pi-spin]="loading()"></i>
            <span>Refresh</span>
          </button>
        </div>

        @if (loading()) {
          <div class="p-8 text-center text-xs text-surface-500">Loading labs...</div>
        } @else if (labs().length === 0) {
          <div class="p-8 text-center text-xs text-surface-500">No labs match these filters.</div>
        } @else {
          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr
                  class="border-b border-surface-200 bg-surface-50 text-[11px] font-semibold uppercase tracking-wider text-surface-500"
                >
                  <th class="px-4 py-3">Lab</th>
                  <th class="px-4 py-3">Kind</th>
                  <th class="px-4 py-3">City</th>
                  <th class="px-4 py-3">Staff</th>
                  <th class="px-4 py-3">Status</th>
                  <th class="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-surface-200 text-xs">
                @for (lab of labs(); track lab.id) {
                  <tr class="hover:bg-surface-50 transition-colors">
                    <td class="px-4 py-3">
                      <a
                        [routerLink]="['/labs', lab.id]"
                        class="font-semibold text-surface-900 hover:text-primary-700"
                      >
                        {{ lab.name }}
                      </a>
                      <div class="text-[11px] text-surface-500 font-mono">{{ lab.code }}</div>
                    </td>
                    <td class="px-4 py-3">
                      <span
                        class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border"
                        [class]="
                          lab.kind === 'own'
                            ? 'bg-primary-50 text-primary-700 border-primary-200'
                            : 'bg-surface-100 text-surface-700 border-surface-200'
                        "
                      >
                        {{ lab.kind === 'own' ? 'Forum Own' : 'Partner' }}
                      </span>
                    </td>
                    <td class="px-4 py-3 text-surface-700">{{ lab.city || '—' }}</td>
                    <td class="px-4 py-3 text-surface-700">{{ lab.staff_count }}</td>
                    <td class="px-4 py-3">
                      <span
                        class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border"
                        [class]="
                          lab.active
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-red-50 text-red-700 border-red-200'
                        "
                      >
                        {{ lab.active ? 'Active' : 'Inactive' }}
                      </span>
                    </td>
                    <td class="px-4 py-3 text-right">
                      <div class="inline-flex items-center justify-end gap-1.5">
                        <a
                          [routerLink]="['/labs', lab.id, 'prices']"
                          class="inline-flex items-center gap-1 rounded-full border border-primary-300 bg-primary-50 px-3 py-1 text-xs font-medium text-primary-800 hover:bg-primary-100"
                        >
                          Prices
                        </a>
                        <a
                          [routerLink]="['/labs', lab.id]"
                          class="inline-flex items-center gap-1 rounded-full border border-surface-300 bg-surface-0 px-3 py-1 text-xs font-medium text-surface-700 hover:bg-surface-100"
                        >
                          Manage
                        </a>
                      </div>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </div>

      @if (showCreateModal()) {
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-surface-900/50 p-4"
          role="dialog"
          aria-modal="true"
          data-testid="add-lab-modal"
        >
          <div
            class="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl bg-surface-0 p-6 shadow-xl border border-surface-200"
          >
            <div class="flex items-center justify-between border-b border-surface-200 pb-3">
              <div>
                <h3 class="text-base font-semibold text-surface-900">Add Partner Lab</h3>
                <p class="text-xs text-surface-500">
                  Register a new partner lab and optionally onboard its first Lab Admin.
                </p>
              </div>
              <button
                type="button"
                (click)="closeCreateModal()"
                class="rounded-lg p-1.5 text-surface-400 hover:bg-surface-100 hover:text-surface-700"
              >
                <span class="sr-only">Close</span>
                <i class="pi pi-times"></i>
              </button>
            </div>

            @if (modalError()) {
              <div class="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {{ modalError() }}
              </div>
            }

            <div class="mt-4 space-y-3 text-xs">
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label for="labName" class="block font-medium text-surface-700">Lab Name *</label>
                  <input
                    id="labName"
                    type="text"
                    maxlength="120"
                    [ngModel]="formName()"
                    (ngModelChange)="formName.set($event)"
                    [disabled]="submitting()"
                    class="mt-1 block w-full rounded-lg border border-surface-300 bg-surface-0 p-2 text-surface-900 focus:border-primary-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label for="labCode" class="block font-medium text-surface-700"
                    >Code * (lowercase slug)</label
                  >
                  <input
                    id="labCode"
                    type="text"
                    placeholder="e.g. apex_diag"
                    maxlength="40"
                    [ngModel]="formCode()"
                    (ngModelChange)="formCode.set($event)"
                    [disabled]="submitting()"
                    class="mt-1 block w-full rounded-lg border border-surface-300 bg-surface-0 p-2 text-surface-900 focus:border-primary-500 focus:outline-none"
                  />
                </div>
              </div>

              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label for="labCity" class="block font-medium text-surface-700">City *</label>
                  <input
                    id="labCity"
                    type="text"
                    maxlength="100"
                    [ngModel]="formCity()"
                    (ngModelChange)="formCity.set($event)"
                    [disabled]="submitting()"
                    class="mt-1 block w-full rounded-lg border border-surface-300 bg-surface-0 p-2 text-surface-900 focus:border-primary-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label for="labContactName" class="block font-medium text-surface-700"
                    >Contact Name</label
                  >
                  <input
                    id="labContactName"
                    type="text"
                    maxlength="120"
                    [ngModel]="formContactName()"
                    (ngModelChange)="formContactName.set($event)"
                    [disabled]="submitting()"
                    class="mt-1 block w-full rounded-lg border border-surface-300 bg-surface-0 p-2 text-surface-900 focus:border-primary-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label for="labAddress" class="block font-medium text-surface-700">Address</label>
                <input
                  id="labAddress"
                  type="text"
                  maxlength="500"
                  [ngModel]="formAddress()"
                  (ngModelChange)="formAddress.set($event)"
                  [disabled]="submitting()"
                  class="mt-1 block w-full rounded-lg border border-surface-300 bg-surface-0 p-2 text-surface-900 focus:border-primary-500 focus:outline-none"
                />
              </div>

              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label for="labPincode" class="block font-medium text-surface-700">Pincode</label>
                  <input
                    id="labPincode"
                    data-testid="create-lab-pincode"
                    type="text"
                    inputmode="numeric"
                    maxlength="6"
                    placeholder="500064"
                    [ngModel]="formPincode()"
                    (ngModelChange)="formPincode.set($event)"
                    [disabled]="submitting()"
                    class="mt-1 block w-full rounded-lg border border-surface-300 bg-surface-0 p-2 text-surface-900 focus:border-primary-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label for="labLocation" class="block font-medium text-surface-700"
                    >Google Maps link</label
                  >
                  <input
                    id="labLocation"
                    data-testid="create-lab-location"
                    type="text"
                    inputmode="url"
                    maxlength="2000"
                    placeholder="https://maps.app.goo.gl/..."
                    [ngModel]="formLocation()"
                    (ngModelChange)="formLocation.set($event)"
                    [disabled]="submitting()"
                    class="mt-1 block w-full rounded-lg border border-surface-300 bg-surface-0 p-2 text-surface-900 focus:border-primary-500 focus:outline-none"
                  />
                </div>
              </div>
              <p class="-mt-2 text-xs text-surface-500">
                Optional. In Google Maps, press and hold on the lab's building to drop a pin, tap
                Share, and paste the link here. Used for the nearest-lab suggestion and the
                phlebotomist app's Navigate button.
              </p>

              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label for="labContactPhone" class="block font-medium text-surface-700"
                    >Contact Phone</label
                  >
                  <input
                    id="labContactPhone"
                    type="text"
                    maxlength="30"
                    [ngModel]="formContactPhone()"
                    (ngModelChange)="formContactPhone.set($event)"
                    [disabled]="submitting()"
                    class="mt-1 block w-full rounded-lg border border-surface-300 bg-surface-0 p-2 text-surface-900 focus:border-primary-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label for="labContactEmail" class="block font-medium text-surface-700"
                    >Contact Email</label
                  >
                  <input
                    id="labContactEmail"
                    type="email"
                    maxlength="160"
                    [ngModel]="formContactEmail()"
                    (ngModelChange)="formContactEmail.set($event)"
                    [disabled]="submitting()"
                    class="mt-1 block w-full rounded-lg border border-surface-300 bg-surface-0 p-2 text-surface-900 focus:border-primary-500 focus:outline-none"
                  />
                </div>
              </div>

              <div class="pt-2 border-t border-surface-200">
                <label class="inline-flex items-center gap-2 font-medium text-surface-800">
                  <input
                    type="checkbox"
                    [ngModel]="includeInitialAdmin()"
                    (ngModelChange)="includeInitialAdmin.set($event)"
                    [disabled]="submitting()"
                  />
                  <span>Create initial Lab Admin account</span>
                </label>

                @if (includeInitialAdmin()) {
                  <div
                    class="mt-3 space-y-3 rounded-xl bg-surface-50 p-3 border border-surface-200"
                  >
                    <div>
                      <label for="initAdminName" class="block font-medium text-surface-700"
                        >Admin Display Name *</label
                      >
                      <input
                        id="initAdminName"
                        type="text"
                        maxlength="100"
                        [ngModel]="adminName()"
                        (ngModelChange)="adminName.set($event)"
                        [disabled]="submitting()"
                        class="mt-1 block w-full rounded-lg border border-surface-300 bg-surface-0 p-2 text-surface-900"
                      />
                    </div>
                    <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label for="initAdminEmail" class="block font-medium text-surface-700"
                          >Admin Email *</label
                        >
                        <input
                          id="initAdminEmail"
                          type="email"
                          maxlength="254"
                          [ngModel]="adminEmail()"
                          (ngModelChange)="adminEmail.set($event)"
                          [disabled]="submitting()"
                          class="mt-1 block w-full rounded-lg border border-surface-300 bg-surface-0 p-2 text-surface-900"
                        />
                      </div>
                      <div>
                        <label for="initAdminPassword" class="block font-medium text-surface-700"
                          >Initial Password * (8+ chars)</label
                        >
                        <input
                          id="initAdminPassword"
                          type="password"
                          autocomplete="new-password"
                          maxlength="128"
                          [ngModel]="adminPassword()"
                          (ngModelChange)="adminPassword.set($event)"
                          [disabled]="submitting()"
                          class="mt-1 block w-full rounded-lg border border-surface-300 bg-surface-0 p-2 text-surface-900"
                        />
                      </div>
                    </div>
                  </div>
                }
              </div>
            </div>

            <div class="mt-5 flex justify-end gap-2 border-t border-surface-200 pt-4">
              <button
                type="button"
                (click)="closeCreateModal()"
                class="rounded-full border border-surface-300 bg-surface-0 px-4 py-1.5 text-xs font-medium text-surface-700 hover:bg-surface-50"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="submit-add-lab-btn"
                [disabled]="submitting()"
                (click)="submitCreate()"
                class="rounded-full bg-primary-600 px-4 py-1.5 text-xs font-medium text-surface-0 hover:bg-primary-700 disabled:opacity-50"
              >
                {{ submitting() ? 'Saving...' : 'Create Lab' }}
              </button>
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export class LabsListComponent implements OnInit, OnDestroy {
  private readonly labsService = inject(LabsService);
  private generation = 0;

  readonly labs = signal<LabRecord[]>([]);
  readonly loading = signal(false);
  readonly errorMessage = signal('');
  readonly successMessage = signal('');

  readonly search = signal('');
  readonly kindFilter = signal<'' | LabKind>('');
  readonly activeFilter = signal<'' | 'true' | 'false'>('');

  readonly showCreateModal = signal(false);
  readonly submitting = signal(false);
  readonly modalError = signal('');
  readonly formName = signal('');
  readonly formCode = signal('');
  readonly formCity = signal('');
  readonly formAddress = signal('');
  readonly formPincode = signal('');
  readonly formLocation = signal('');
  readonly formContactName = signal('');
  readonly formContactPhone = signal('');
  readonly formContactEmail = signal('');
  readonly includeInitialAdmin = signal(false);
  readonly adminName = signal('');
  readonly adminEmail = signal('');
  readonly adminPassword = signal('');
  private pendingCreateKey: string | null = null;

  ngOnInit(): void {
    void this.loadLabs();
  }

  ngOnDestroy(): void {
    this.generation++;
    this.adminPassword.set('');
  }

  async loadLabs(): Promise<void> {
    const gen = ++this.generation;
    this.loading.set(true);
    this.errorMessage.set('');
    try {
      const kind = this.kindFilter();
      const activeRaw = this.activeFilter();
      const res = await this.labsService.listLabs({
        ...(kind ? { kind } : {}),
        ...(activeRaw ? { active: activeRaw === 'true' } : {}),
        ...(this.search().trim() ? { search: this.search().trim() } : {}),
      });
      if (gen !== this.generation) return;
      this.labs.set(res.labs);
    } catch (err: unknown) {
      if (gen !== this.generation) return;
      this.errorMessage.set(errorText(err, 'Failed to load labs'));
    } finally {
      if (gen === this.generation) this.loading.set(false);
    }
  }

  openCreateModal(): void {
    this.pendingCreateKey = crypto.randomUUID();
    this.modalError.set('');
    this.formName.set('');
    this.formCode.set('');
    this.formCity.set('');
    this.formAddress.set('');
    this.formPincode.set('');
    this.formLocation.set('');
    this.formContactName.set('');
    this.formContactPhone.set('');
    this.formContactEmail.set('');
    this.includeInitialAdmin.set(false);
    this.adminName.set('');
    this.adminEmail.set('');
    this.adminPassword.set('');
    this.showCreateModal.set(true);
  }

  closeCreateModal(): void {
    this.showCreateModal.set(false);
    this.adminPassword.set('');
    this.pendingCreateKey = null;
    this.modalError.set('');
  }

  async submitCreate(): Promise<void> {
    if (this.submitting()) return;
    const code = this.formCode().trim();
    const name = this.formName().trim();
    const city = this.formCity().trim();
    if (!name || !code || !city) {
      this.modalError.set('Name, code, and city are required.');
      return;
    }
    const pincode = this.formPincode().trim();
    if (pincode !== '' && !/^[1-9][0-9]{5}$/.test(pincode)) {
      this.modalError.set('Pincode must be 6 digits and cannot start with 0.');
      return;
    }

    const body: CreateLabBody = {
      code,
      name,
      city,
      ...(this.formAddress().trim() ? { address: this.formAddress().trim() } : {}),
      ...(this.formContactName().trim() ? { contact_name: this.formContactName().trim() } : {}),
      ...(this.formContactPhone().trim() ? { contact_phone: this.formContactPhone().trim() } : {}),
      ...(this.formContactEmail().trim() ? { contact_email: this.formContactEmail().trim() } : {}),
      ...(pincode ? { pincode } : {}),
    };

    if (this.includeInitialAdmin()) {
      const aName = this.adminName().trim();
      const aEmail = this.adminEmail().trim();
      const aPwd = this.adminPassword();
      if (!aName || !aEmail || aPwd.length < 8) {
        this.modalError.set('Initial Lab Admin requires name, email, and password (8+ chars).');
        return;
      }
      body.initial_admin = {
        display_name: aName,
        email: aEmail,
        initial_password: aPwd,
      };
    }

    const key = this.pendingCreateKey ?? crypto.randomUUID();
    this.pendingCreateKey = key;
    this.submitting.set(true);
    this.modalError.set('');
    try {
      const location = await mapPointFromLinkField(this.formLocation(), null, (link) =>
        this.labsService.resolveMapLink(link),
      );
      if (location) body.location = location;
      const res = await this.labsService.createLab(body, key);
      this.successMessage.set(`Lab "${res.lab.name}" created.`);
      this.closeCreateModal();
      await this.loadLabs();
    } catch (err: unknown) {
      this.modalError.set(errorText(err, 'Could not create partner lab'));
    } finally {
      this.submitting.set(false);
    }
  }
}
