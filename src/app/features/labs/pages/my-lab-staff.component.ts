import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { errorText } from '../../../core/api/error-text';
import { formatRoleLabel } from '../../../core/auth/role-labels';
import type { StaffMember } from '../../members/members.service';
import { LabsService } from '../services/labs.service';

@Component({
  selector: 'app-my-lab-staff',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="admin-page space-y-6">
      <div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 class="text-xl font-bold text-surface-900">Staff</h2>
          <p class="text-xs text-surface-500">
            Manage your lab's Lab Staff and Pathologist team members.
          </p>
        </div>

        <button
          type="button"
          data-testid="add-partner-worker-btn"
          (click)="openAddModal()"
          class="inline-flex items-center gap-1.5 rounded-full bg-primary-600 px-4 py-2 text-xs font-medium text-surface-0 hover:bg-primary-700"
        >
          <i class="pi pi-user-plus"></i>
          <span>Add Staff Member</span>
        </button>
      </div>

      @if (errorMessage()) {
        <div
          class="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700 flex items-center justify-between"
        >
          <span>{{ errorMessage() }}</span>
          <button type="button" (click)="errorMessage.set('')" class="text-red-700">
            <i class="pi pi-times"></i>
          </button>
        </div>
      }

      @if (successMessage()) {
        <div
          class="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-800 flex items-center justify-between"
        >
          <span>{{ successMessage() }}</span>
          <button type="button" (click)="successMessage.set('')" class="text-emerald-700">
            <i class="pi pi-times"></i>
          </button>
        </div>
      }

      <div class="rounded-2xl border border-surface-200 bg-surface-0 shadow-sm overflow-hidden">
        @if (loading()) {
          <div class="p-8 text-center text-xs text-surface-500">Loading staff...</div>
        } @else if (members().length === 0) {
          <div class="p-8 text-center text-xs text-surface-500">No staff members found.</div>
        } @else {
          <div class="overflow-x-auto">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr
                  class="border-b border-surface-200 bg-surface-50 text-[11px] font-semibold uppercase tracking-wider text-surface-500"
                >
                  <th class="px-4 py-3">Name</th>
                  <th class="px-4 py-3">Roles</th>
                  <th class="px-4 py-3">Status</th>
                  <th class="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-surface-200 text-xs">
                @for (member of members(); track member.member_id) {
                  <tr>
                    <td class="px-4 py-3">
                      <div class="font-medium text-surface-900">
                        {{ member.display_name || member.email }}
                      </div>
                      <div class="text-[11px] text-surface-500">{{ member.email }}</div>
                      @if (member.roles.includes('pathologist')) {
                        <div class="mt-0.5 text-[11px]">
                          @if (member.signature_title && member.registration_no) {
                            <span class="text-surface-600">
                              {{ member.signature_title }} · Reg {{ member.registration_no }}
                            </span>
                          } @else {
                            <span class="text-amber-700 font-medium">
                              Signature title and reg. no. required before signing
                            </span>
                          }
                        </div>
                      }
                    </td>
                    <td class="px-4 py-3">
                      <div class="flex flex-wrap gap-1.5 items-center">
                        @if (isProtected(member)) {
                          @for (r of member.roles; track r) {
                            <span
                              class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] bg-primary-50 text-primary-700 border border-primary-200"
                            >
                              {{ roleLabel(r) }}
                            </span>
                          }
                        } @else {
                          <label
                            class="inline-flex items-center gap-1 text-[11px] text-surface-700"
                          >
                            <input
                              type="checkbox"
                              [checked]="member.roles.includes('lab_staff')"
                              (change)="toggleWorkerRole(member, 'lab_staff')"
                            />
                            <span>Lab Staff</span>
                          </label>
                          <label
                            class="inline-flex items-center gap-1 text-[11px] text-surface-700 ml-2"
                          >
                            <input
                              type="checkbox"
                              [checked]="member.roles.includes('pathologist')"
                              (change)="toggleWorkerRole(member, 'pathologist')"
                            />
                            <span>Pathologist</span>
                          </label>
                        }
                      </div>
                    </td>
                    <td class="px-4 py-3">
                      <span
                        class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border"
                        [class]="
                          member.status === 'active'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-red-50 text-red-700 border-red-200'
                        "
                      >
                        {{ member.status }}
                      </span>
                    </td>
                    <td class="px-4 py-3 text-right">
                      @if (isProtected(member)) {
                        <span class="text-[11px] text-surface-500">
                          {{ member.is_self ? 'Your account' : 'Lab Admin (protected)' }}
                        </span>
                      } @else {
                        <div class="inline-flex items-center justify-end gap-1.5">
                          @if (member.roles.includes('pathologist')) {
                            <button
                              type="button"
                              data-testid="edit-partner-creds-btn"
                              (click)="openCredentialsModal(member)"
                              class="rounded-full border border-surface-300 bg-surface-0 px-2.5 py-1 text-[11px] font-medium text-surface-700 hover:bg-surface-50"
                            >
                              Credentials
                            </button>
                          }
                          <button
                            type="button"
                            (click)="openResetModal(member)"
                            class="rounded-full border border-surface-300 bg-surface-0 px-2.5 py-1 text-[11px] font-medium text-surface-700 hover:bg-surface-50"
                          >
                            Reset Password
                          </button>
                          <button
                            type="button"
                            (click)="toggleMemberStatus(member)"
                            class="rounded-full border px-2.5 py-1 text-[11px] font-medium"
                            [class]="
                              member.status === 'active'
                                ? 'border-red-300 bg-red-50 text-red-700 hover:bg-red-100'
                                : 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                            "
                          >
                            {{ member.status === 'active' ? 'Deactivate' : 'Reactivate' }}
                          </button>
                        </div>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </div>

      <!-- Add Worker Modal -->
      @if (showAddModal()) {
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-surface-900/50 p-4"
          role="dialog"
          aria-modal="true"
          data-testid="add-partner-worker-modal"
        >
          <div
            class="w-full max-w-md rounded-2xl bg-surface-0 p-6 shadow-xl border border-surface-200"
          >
            <h3 class="text-base font-semibold text-surface-900">Add Lab Staff Member</h3>
            @if (modalError()) {
              <div class="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {{ modalError() }}
              </div>
            }
            <div class="mt-4 space-y-3 text-xs">
              <div>
                <label for="workerName" class="block font-medium text-surface-700"
                  >Full Name *</label
                >
                <input
                  id="workerName"
                  type="text"
                  maxlength="40"
                  [ngModel]="formName()"
                  (ngModelChange)="formName.set($event)"
                  class="mt-1 block w-full rounded-lg border border-surface-300 p-2 text-surface-900"
                />
              </div>
              <div>
                <label for="workerEmail" class="block font-medium text-surface-700">Email *</label>
                <input
                  id="workerEmail"
                  type="email"
                  [ngModel]="formEmail()"
                  (ngModelChange)="formEmail.set($event)"
                  class="mt-1 block w-full rounded-lg border border-surface-300 p-2 text-surface-900"
                />
              </div>
              <div>
                <label for="workerPassword" class="block font-medium text-surface-700"
                  >Initial Password * (8+ chars)</label
                >
                <input
                  id="workerPassword"
                  type="password"
                  autocomplete="new-password"
                  [ngModel]="formPassword()"
                  (ngModelChange)="formPassword.set($event)"
                  class="mt-1 block w-full rounded-lg border border-surface-300 p-2 text-surface-900"
                />
              </div>
              <div>
                <span class="block font-medium text-surface-700 mb-1">Roles *</span>
                <div class="flex gap-3">
                  <label class="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      [checked]="formRoles().includes('lab_staff')"
                      (change)="toggleFormRole('lab_staff')"
                    />
                    <span>Lab Staff</span>
                  </label>
                  <label class="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      [checked]="formRoles().includes('pathologist')"
                      (change)="toggleFormRole('pathologist')"
                    />
                    <span>Pathologist</span>
                  </label>
                </div>
              </div>
            </div>
            <div class="mt-5 flex justify-end gap-2">
              <button
                type="button"
                (click)="closeAddModal()"
                class="rounded-full border border-surface-300 px-4 py-1.5 text-xs font-medium text-surface-700"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="submit-partner-worker-btn"
                [disabled]="submitting()"
                (click)="submitCreate()"
                class="rounded-full bg-primary-600 px-4 py-1.5 text-xs font-medium text-surface-0 hover:bg-primary-700 disabled:opacity-50"
              >
                {{ submitting() ? 'Saving...' : 'Create' }}
              </button>
            </div>
          </div>
        </div>
      }

      <!-- Reset Password Modal -->
      @if (resetTarget(); as target) {
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-surface-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div
            class="w-full max-w-sm rounded-2xl bg-surface-0 p-6 shadow-xl border border-surface-200"
          >
            <h3 class="text-base font-semibold text-surface-900">
              Reset Password for {{ target.display_name || target.email }}
            </h3>
            @if (resetError()) {
              <div class="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {{ resetError() }}
              </div>
            }
            <div class="mt-4 text-xs">
              <label class="block font-medium text-surface-700">New Password (8+ chars)</label>
              <input
                type="password"
                autocomplete="new-password"
                [ngModel]="resetPassword()"
                (ngModelChange)="resetPassword.set($event)"
                class="mt-1 block w-full rounded-lg border border-surface-300 p-2 text-surface-900"
              />
            </div>
            <div class="mt-5 flex justify-end gap-2">
              <button
                type="button"
                (click)="closeResetModal()"
                class="rounded-full border border-surface-300 px-4 py-1.5 text-xs font-medium text-surface-700"
              >
                Cancel
              </button>
              <button
                type="button"
                [disabled]="resetSubmitting()"
                (click)="submitResetPassword()"
                class="rounded-full bg-primary-600 px-4 py-1.5 text-xs font-medium text-surface-0 hover:bg-primary-700 disabled:opacity-50"
              >
                {{ resetSubmitting() ? 'Saving...' : 'Save' }}
              </button>
            </div>
          </div>
        </div>
      }

      <!-- Pathologist Credentials Modal -->
      @if (credsTarget(); as target) {
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-surface-900/50 p-4"
          role="dialog"
          aria-modal="true"
          data-testid="partner-creds-modal"
        >
          <div
            class="w-full max-w-md rounded-2xl bg-surface-0 p-6 shadow-xl border border-surface-200"
          >
            <h3 class="text-base font-semibold text-surface-900">Pathologist Credentials</h3>
            <p class="mt-0.5 text-xs text-surface-500">
              {{ target.display_name || target.email }} ({{ target.email }})
            </p>
            @if (credsError()) {
              <div class="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {{ credsError() }}
              </div>
            }
            <div class="mt-4 space-y-3 text-xs">
              <div>
                <label for="partnerCredsDisplayName" class="block font-medium text-surface-700"
                  >Display Name *</label
                >
                <input
                  id="partnerCredsDisplayName"
                  type="text"
                  maxlength="40"
                  [ngModel]="credsDisplayName()"
                  (ngModelChange)="credsDisplayName.set($event)"
                  [disabled]="credsSubmitting()"
                  class="mt-1 block w-full rounded-lg border border-surface-300 p-2 text-surface-900"
                />
              </div>
              <div>
                <label for="partnerCredsTitle" class="block font-medium text-surface-700"
                  >Signature Title</label
                >
                <textarea
                  id="partnerCredsTitle"
                  rows="2"
                  maxlength="120"
                  placeholder="MBBS, MD (Pathology)&#10;Consultant Pathologist"
                  [ngModel]="credsTitle()"
                  (ngModelChange)="credsTitle.set($event)"
                  [disabled]="credsSubmitting()"
                  class="mt-1 block w-full rounded-lg border border-surface-300 p-2 text-surface-900"
                ></textarea>
                <p class="mt-1 text-xs text-surface-500">
                  Enter qualifications on the first line and designation on the second.
                </p>
              </div>
              <div>
                <label for="partnerCredsRegNo" class="block font-medium text-surface-700"
                  >Registration Number</label
                >
                <input
                  id="partnerCredsRegNo"
                  type="text"
                  maxlength="60"
                  placeholder="e.g. KMC 12345"
                  [ngModel]="credsRegNo()"
                  (ngModelChange)="credsRegNo.set($event)"
                  [disabled]="credsSubmitting()"
                  class="mt-1 block w-full rounded-lg border border-surface-300 p-2 text-surface-900"
                />
                <p class="mt-1 text-[11px] text-surface-500">
                  Printed on Forum reports signed by this pathologist. Leave blank to clear.
                </p>
              </div>
            </div>
            <div class="mt-5 flex justify-end gap-2">
              <button
                type="button"
                [disabled]="credsSubmitting()"
                (click)="closeCredentialsModal()"
                class="rounded-full border border-surface-300 px-4 py-1.5 text-xs font-medium text-surface-700"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="submit-partner-creds-btn"
                [disabled]="credsSubmitting()"
                (click)="submitCredentials()"
                class="rounded-full bg-primary-600 px-4 py-1.5 text-xs font-medium text-surface-0 hover:bg-primary-700 disabled:opacity-50"
              >
                {{ credsSubmitting() ? 'Saving...' : 'Save Credentials' }}
              </button>
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export class MyLabStaffComponent implements OnInit, OnDestroy {
  private readonly labsService = inject(LabsService);
  private generation = 0;

  readonly members = signal<StaffMember[]>([]);
  readonly loading = signal(false);
  readonly errorMessage = signal('');
  readonly successMessage = signal('');

  readonly showAddModal = signal(false);
  readonly submitting = signal(false);
  readonly modalError = signal('');
  readonly formName = signal('');
  readonly formEmail = signal('');
  readonly formPassword = signal('');
  readonly formRoles = signal<Array<'lab_staff' | 'pathologist'>>(['lab_staff']);
  private pendingCreateKey: string | null = null;

  readonly resetTarget = signal<StaffMember | null>(null);
  readonly resetPassword = signal('');
  readonly resetSubmitting = signal(false);
  readonly resetError = signal('');
  private pendingResetKey: string | null = null;

  readonly credsTarget = signal<StaffMember | null>(null);
  readonly credsDisplayName = signal('');
  readonly credsTitle = signal('');
  readonly credsRegNo = signal('');
  readonly credsSubmitting = signal(false);
  readonly credsError = signal('');

  ngOnInit(): void {
    void this.loadMembers();
  }

  ngOnDestroy(): void {
    this.generation++;
    this.formPassword.set('');
    this.resetPassword.set('');
  }

  roleLabel(role: string): string {
    return formatRoleLabel(role);
  }

  isProtected(member: StaffMember): boolean {
    return member.is_self || member.roles.includes('lab_admin');
  }

  async loadMembers(): Promise<void> {
    const gen = ++this.generation;
    this.loading.set(true);
    this.errorMessage.set('');
    try {
      const res = await this.labsService.listMyLabMembers();
      if (gen !== this.generation) return;
      this.members.set(res.members);
    } catch (err: unknown) {
      if (gen !== this.generation) return;
      this.errorMessage.set(errorText(err, 'Failed to load staff'));
    } finally {
      if (gen === this.generation) this.loading.set(false);
    }
  }

  openAddModal(): void {
    this.pendingCreateKey = crypto.randomUUID();
    this.formName.set('');
    this.formEmail.set('');
    this.formPassword.set('');
    this.formRoles.set(['lab_staff']);
    this.modalError.set('');
    this.showAddModal.set(true);
  }

  closeAddModal(): void {
    this.showAddModal.set(false);
    this.formPassword.set('');
    this.pendingCreateKey = null;
    this.modalError.set('');
  }

  toggleFormRole(role: 'lab_staff' | 'pathologist'): void {
    const curr = this.formRoles();
    if (curr.includes(role)) {
      this.formRoles.set(curr.filter((r) => r !== role));
    } else {
      this.formRoles.set([...curr, role]);
    }
  }

  async submitCreate(): Promise<void> {
    if (this.submitting()) return;
    if (
      !this.formName().trim() ||
      !this.formEmail().trim() ||
      this.formPassword().length < 8 ||
      this.formRoles().length === 0
    ) {
      this.modalError.set('Name, email, password (8+ chars), and at least one role are required.');
      return;
    }

    const key = this.pendingCreateKey ?? crypto.randomUUID();
    this.pendingCreateKey = key;
    this.submitting.set(true);
    this.modalError.set('');
    try {
      const res = await this.labsService.createMyLabMember(
        {
          display_name: this.formName().trim(),
          email: this.formEmail().trim(),
          initial_password: this.formPassword(),
          roles: [...this.formRoles()],
        },
        key,
      );
      this.successMessage.set(
        `Created account for ${res.member.display_name || res.member.email}.`,
      );
      this.closeAddModal();
      await this.loadMembers();
    } catch (err: unknown) {
      this.modalError.set(errorText(err, 'Could not create staff member'));
    } finally {
      this.submitting.set(false);
    }
  }

  async toggleWorkerRole(member: StaffMember, role: 'lab_staff' | 'pathologist'): Promise<void> {
    if (this.isProtected(member)) return;
    this.errorMessage.set('');
    const has = member.roles.includes(role);
    try {
      const res = has
        ? await this.labsService.revokeMyLabRole(member.member_id, role)
        : await this.labsService.grantMyLabRole(member.member_id, role);
      this.members.update((list) =>
        list.map((m) => (m.member_id === res.member.member_id ? res.member : m)),
      );
    } catch (err: unknown) {
      this.errorMessage.set(errorText(err, 'Failed to update role'));
    }
  }

  openResetModal(member: StaffMember): void {
    this.pendingResetKey = crypto.randomUUID();
    this.resetTarget.set(member);
    this.resetPassword.set('');
    this.resetError.set('');
  }

  closeResetModal(): void {
    this.resetTarget.set(null);
    this.resetPassword.set('');
    this.pendingResetKey = null;
    this.resetError.set('');
  }

  async submitResetPassword(): Promise<void> {
    const target = this.resetTarget();
    if (!target || this.resetSubmitting()) return;
    if (this.resetPassword().length < 8) {
      this.resetError.set('Password must be 8–128 characters.');
      return;
    }
    const key = this.pendingResetKey ?? crypto.randomUUID();
    this.pendingResetKey = key;
    this.resetSubmitting.set(true);
    this.resetError.set('');
    try {
      await this.labsService.resetMyLabPassword(target.member_id, this.resetPassword(), key);
      this.closeResetModal();
      this.successMessage.set('Password reset.');
    } catch (err: unknown) {
      this.resetError.set(errorText(err, 'Failed to reset password'));
    } finally {
      this.resetSubmitting.set(false);
    }
  }

  async toggleMemberStatus(member: StaffMember): Promise<void> {
    if (this.isProtected(member)) return;
    this.errorMessage.set('');
    try {
      const res =
        member.status === 'active'
          ? await this.labsService.deactivateMyLabMember(member.member_id)
          : await this.labsService.reactivateMyLabMember(member.member_id);
      this.members.update((list) =>
        list.map((m) => (m.member_id === res.member.member_id ? res.member : m)),
      );
    } catch (err: unknown) {
      this.errorMessage.set(errorText(err, 'Could not change member status'));
    }
  }

  openCredentialsModal(member: StaffMember): void {
    this.credsTarget.set(member);
    this.credsDisplayName.set(member.display_name ?? '');
    this.credsTitle.set(member.signature_title ?? '');
    this.credsRegNo.set(member.registration_no ?? '');
    this.credsError.set('');
    this.credsSubmitting.set(false);
  }

  closeCredentialsModal(): void {
    this.credsTarget.set(null);
    this.credsDisplayName.set('');
    this.credsTitle.set('');
    this.credsRegNo.set('');
    this.credsError.set('');
    this.credsSubmitting.set(false);
  }

  async submitCredentials(): Promise<void> {
    const target = this.credsTarget();
    if (!target || this.credsSubmitting()) return;
    const cleanName = this.credsDisplayName().trim();
    const cleanTitle = this.credsTitle().trim();
    const cleanRegNo = this.credsRegNo().trim();

    if (!cleanName || cleanName.length > 40) {
      this.credsError.set('Display name must be between 1 and 40 characters.');
      return;
    }
    if (cleanTitle.length > 120) {
      this.credsError.set('Signature title must be 120 characters or fewer.');
      return;
    }
    if (cleanRegNo.length > 60) {
      this.credsError.set('Registration number must be 60 characters or fewer.');
      return;
    }
    if (cleanRegNo && !/^[A-Za-z0-9 ./-]+$/.test(cleanRegNo)) {
      this.credsError.set(
        'Registration number may contain only letters, numbers, spaces, dots, slashes, and hyphens.',
      );
      return;
    }

    this.credsSubmitting.set(true);
    this.credsError.set('');
    try {
      const res = await this.labsService.updateMyLabWorkerCredentials(target.member_id, {
        display_name: cleanName,
        signature_title: cleanTitle ? cleanTitle : null,
        registration_no: cleanRegNo ? cleanRegNo : null,
      });
      this.members.update((list) =>
        list.map((m) => (m.member_id === res.member.member_id ? res.member : m)),
      );
      this.closeCredentialsModal();
      this.successMessage.set('Pathologist credentials updated.');
    } catch (err: unknown) {
      this.credsError.set(errorText(err, 'Failed to update pathologist credentials'));
    } finally {
      this.credsSubmitting.set(false);
    }
  }
}
