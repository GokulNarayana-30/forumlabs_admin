import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { errorText } from '../../../core/api/error-text';
import type { StaffRole } from '../../../core/state/staff-state.service';
import { ALL_STAFF_ROLES, type RoleOption } from '../../members/members-list.component';
import { MembersService, type StaffMember } from '../../members/members.service';
import { LabsService, type LabRecord } from '../services/labs.service';
import { labMapLink, mapPointFromLinkField } from '../services/lab-map-link';

const PARTNER_ROLE_OPTIONS: RoleOption[] = [
  { label: 'Lab Admin', value: 'lab_admin' },
  { label: 'Lab Staff', value: 'lab_staff' },
  { label: 'Pathologist', value: 'pathologist' },
];

@Component({
  selector: 'app-lab-detail',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  template: `
    <div class="admin-page space-y-6">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <a routerLink="/labs" class="text-xs font-medium text-primary-700 hover:underline"
            >← Back to Labs</a
          >
          <h2 class="mt-1 text-xl font-bold text-surface-900">
            {{ lab()?.name || 'Lab Details' }}
          </h2>
          @if (lab()) {
            <p class="text-xs text-surface-500 font-mono">
              {{ lab()!.code }} · {{ lab()!.kind === 'own' ? 'Forum Own Lab' : 'Partner Lab' }}
            </p>
          }
        </div>

        @if (lab(); as current) {
          <div class="flex items-center gap-2">
            <span
              class="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium border"
              [class]="
                current.active
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-red-50 text-red-700 border-red-200'
              "
            >
              {{ current.active ? 'Active' : 'Deactivated' }}
            </span>

            @if (current.kind === 'own') {
              <span class="text-xs text-surface-500">Forum own lab cannot be deactivated</span>
            } @else {
              <button
                type="button"
                data-testid="toggle-lab-status-btn"
                (click)="openStatusConfirm()"
                class="rounded-full border px-3 py-1.5 text-xs font-medium"
                [class]="
                  current.active
                    ? 'border-red-300 bg-red-50 text-red-700 hover:bg-red-100'
                    : 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                "
              >
                {{ current.active ? 'Deactivate Lab' : 'Reactivate Lab' }}
              </button>
            }
            <a
              [routerLink]="['/labs', current.id, 'prices']"
              data-testid="lab-prices-nav-link"
              class="rounded-full bg-primary-600 px-3.5 py-1.5 text-xs font-medium text-surface-0 hover:bg-primary-700"
            >
              Prices
            </a>
          </div>
        }
      </div>

      @if (lab(); as current) {
        @if (!current.active) {
          <div
            data-testid="inactive-lab-dispatch-notice"
            class="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2"
          >
            <span>
              This lab is inactive. Any not-received open orders still assigned to it appear on the
              Dispatch list so they can be moved to another lab.
            </span>
            <a
              routerLink="/dispatch"
              [queryParams]="{ tab: 'inactive_lab' }"
              data-testid="view-inactive-lab-dispatch-link"
              class="rounded-full border border-amber-400 bg-surface-0 px-3 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100 whitespace-nowrap"
            >
              View on Dispatch
            </a>
          </div>
        }
      }

      @if (errorMessage()) {
        <div
          class="rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-medium text-red-700 flex items-center justify-between"
        >
          <span>{{ errorMessage() }}</span>
          <button type="button" (click)="errorMessage.set('')" class="text-red-700">
            <i class="pi pi-times"></i>
          </button>
        </div>
      }

      @if (successMessage()) {
        <div
          class="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-medium text-emerald-800 flex items-center justify-between"
        >
          <span>{{ successMessage() }}</span>
          <button type="button" (click)="successMessage.set('')" class="text-emerald-700">
            <i class="pi pi-times"></i>
          </button>
        </div>
      }

      @if (loading()) {
        <div class="p-8 text-center text-xs text-surface-500">Loading lab...</div>
      } @else if (lab()) {
        <!-- Edit Lab Details Form -->
        <div class="rounded-2xl border border-surface-200 bg-surface-0 p-5 shadow-sm space-y-4">
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-semibold text-surface-900">Lab Profile</h3>
            <span class="text-[11px] text-surface-500">Code and kind are fixed</span>
          </div>

          <div class="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
            <div>
              <label for="editName" class="block font-medium text-surface-700">Name *</label>
              <input
                id="editName"
                type="text"
                maxlength="120"
                [ngModel]="editName()"
                (ngModelChange)="editName.set($event)"
                class="mt-1 block w-full rounded-lg border border-surface-300 bg-surface-0 p-2 text-surface-900"
              />
            </div>
            <div>
              <label for="editCity" class="block font-medium text-surface-700">City *</label>
              <input
                id="editCity"
                type="text"
                maxlength="100"
                [ngModel]="editCity()"
                (ngModelChange)="editCity.set($event)"
                class="mt-1 block w-full rounded-lg border border-surface-300 bg-surface-0 p-2 text-surface-900"
              />
            </div>
            <div>
              <label for="editAddress" class="block font-medium text-surface-700">Address</label>
              <input
                id="editAddress"
                type="text"
                maxlength="500"
                [ngModel]="editAddress()"
                (ngModelChange)="editAddress.set($event)"
                class="mt-1 block w-full rounded-lg border border-surface-300 bg-surface-0 p-2 text-surface-900"
              />
            </div>
            <div>
              <label for="editPincode" class="block font-medium text-surface-700">Pincode</label>
              <input
                id="editPincode"
                data-testid="lab-pincode-input"
                type="text"
                inputmode="numeric"
                maxlength="6"
                placeholder="500064"
                [ngModel]="editPincode()"
                (ngModelChange)="editPincode.set($event)"
                class="mt-1 block w-full rounded-lg border border-surface-300 bg-surface-0 p-2 text-surface-900"
              />
            </div>
            <div>
              <label for="editLocation" class="block font-medium text-surface-700"
                >Google Maps link</label
              >
              <input
                id="editLocation"
                data-testid="lab-location-input"
                type="text"
                inputmode="url"
                maxlength="2000"
                placeholder="https://maps.app.goo.gl/..."
                [ngModel]="editLocation()"
                (ngModelChange)="editLocation.set($event)"
                class="mt-1 block w-full rounded-lg border border-surface-300 bg-surface-0 p-2 text-surface-900"
              />
              <p class="mt-1 text-xs text-surface-500">
                Optional. In Google Maps, press and hold on the lab's building to drop a pin, tap
                Share, and paste the link here. Used for the nearest-lab suggestion and the
                phlebotomist app's Navigate button.
                @if (savedMapLink(); as link) {
                  <a
                    [href]="link"
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="lab-location-open"
                    class="font-medium text-primary-700 underline"
                    >Check the saved pin</a
                  >
                }
              </p>
            </div>
            <div>
              <label for="editContactName" class="block font-medium text-surface-700"
                >Contact Name</label
              >
              <input
                id="editContactName"
                type="text"
                maxlength="120"
                [ngModel]="editContactName()"
                (ngModelChange)="editContactName.set($event)"
                class="mt-1 block w-full rounded-lg border border-surface-300 bg-surface-0 p-2 text-surface-900"
              />
            </div>
            <div>
              <label for="editContactPhone" class="block font-medium text-surface-700"
                >Contact Phone</label
              >
              <input
                id="editContactPhone"
                type="text"
                maxlength="30"
                [ngModel]="editContactPhone()"
                (ngModelChange)="editContactPhone.set($event)"
                class="mt-1 block w-full rounded-lg border border-surface-300 bg-surface-0 p-2 text-surface-900"
              />
            </div>
            <div>
              <label for="editContactEmail" class="block font-medium text-surface-700"
                >Contact Email</label
              >
              <input
                id="editContactEmail"
                type="email"
                maxlength="160"
                [ngModel]="editContactEmail()"
                (ngModelChange)="editContactEmail.set($event)"
                class="mt-1 block w-full rounded-lg border border-surface-300 bg-surface-0 p-2 text-surface-900"
              />
            </div>
          </div>

          <div class="flex justify-end">
            <button
              type="button"
              data-testid="save-lab-btn"
              [disabled]="savingProfile()"
              (click)="saveProfile()"
              class="rounded-full bg-primary-600 px-4 py-1.5 text-xs font-medium text-surface-0 hover:bg-primary-700 disabled:opacity-50"
            >
              {{ savingProfile() ? 'Saving...' : 'Save Changes' }}
            </button>
          </div>
        </div>

        @if (lab()!.kind === 'partner') {
          <!-- Forum Report Header & Trim Settings -->
          <div class="rounded-2xl border border-surface-200 bg-surface-0 p-5 shadow-sm space-y-4">
            <div class="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 class="text-sm font-semibold text-surface-900">
                  Forum Report Header & Trim Settings
                </h3>
                <p class="text-[11px] text-surface-500 mt-0.5">
                  Customer-facing partner reports are automatically placed inside Forum's letterhead
                  with these header details and margin trims (original uploaded PDFs stay private
                  for internal audit).
                </p>
              </div>
              <button
                type="button"
                data-testid="save-header-btn"
                [disabled]="savingHeader()"
                (click)="saveHeaderSettings()"
                class="rounded-full bg-primary-600 px-4 py-1.5 text-xs font-medium text-surface-0 hover:bg-primary-700 disabled:opacity-50"
              >
                {{ savingHeader() ? 'Saving...' : 'Save Header Settings' }}
              </button>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div class="md:col-span-2">
                <label for="editReportAccreditation" class="block font-medium text-surface-700"
                  >Licence / Accreditation Text (optional)</label
                >
                <input
                  id="editReportAccreditation"
                  data-testid="edit-report-accreditation"
                  type="text"
                  maxlength="160"
                  placeholder="e.g. NABL Cert MC-1234"
                  [ngModel]="editReportAccreditationText()"
                  (ngModelChange)="editReportAccreditationText.set($event)"
                  class="mt-1 block w-full rounded-lg border border-surface-300 bg-surface-0 p-2 text-surface-900"
                />
              </div>
              <div>
                <label for="editTrimTopMm" class="block font-medium text-surface-700"
                  >Trim Top (mm, 0–60)</label
                >
                <input
                  id="editTrimTopMm"
                  data-testid="edit-trim-top-mm"
                  type="number"
                  min="0"
                  max="60"
                  step="1"
                  [ngModel]="editTrimTopMm()"
                  (ngModelChange)="editTrimTopMm.set($event)"
                  class="mt-1 block w-full rounded-lg border border-surface-300 bg-surface-0 p-2 text-surface-900 font-mono"
                />
              </div>
              <div>
                <label for="editTrimBottomMm" class="block font-medium text-surface-700"
                  >Trim Bottom (mm, 0–60)</label
                >
                <input
                  id="editTrimBottomMm"
                  data-testid="edit-trim-bottom-mm"
                  type="number"
                  min="0"
                  max="60"
                  step="1"
                  [ngModel]="editTrimBottomMm()"
                  (ngModelChange)="editTrimBottomMm.set($event)"
                  class="mt-1 block w-full rounded-lg border border-surface-300 bg-surface-0 p-2 text-surface-900 font-mono"
                />
              </div>
            </div>

            <div class="border-t border-surface-200 pt-4 space-y-3">
              <div class="text-xs font-semibold text-surface-800">
                Live Preview with Sample Partner PDF (Not Stored)
              </div>
              <div class="flex flex-wrap items-center gap-3">
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  data-testid="header-sample-file"
                  (change)="onSamplePdfSelected($event)"
                  class="text-xs text-surface-700 file:mr-3 file:rounded-lg file:border file:border-surface-300 file:bg-surface-50 file:px-3 file:py-1.5 file:text-xs file:font-medium"
                />
                <button
                  type="button"
                  data-testid="preview-header-btn"
                  [disabled]="previewingHeader() || !samplePdfFile()"
                  (click)="previewHeaderWithSample()"
                  class="rounded-full border border-primary-600 bg-surface-0 px-4 py-1.5 text-xs font-medium text-primary-700 hover:bg-primary-50 disabled:opacity-50"
                >
                  {{ previewingHeader() ? 'Rendering...' : 'Render Preview PDF' }}
                </button>
              </div>

              @if (previewError()) {
                <div class="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
                  {{ previewError() }}
                </div>
              }

              @if (previewObjectUrl() && safePreviewUrl()) {
                <div class="space-y-2">
                  <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div class="text-surface-600">
                      @if (previewPageCount() !== null) {
                        <span
                          >Pages: <strong>{{ previewPageCount() }}</strong></span
                        >
                      }
                      @if (previewMinScalePct() !== null) {
                        <span class="ml-3" data-testid="preview-print-size"
                          >Prints at <strong>{{ previewMinScalePct() }}%</strong> of original
                          size</span
                        >
                      }
                    </div>
                    <a
                      [href]="previewObjectUrl()!"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="text-primary-700 hover:underline font-medium"
                    >
                      Open Preview in New Window
                    </a>
                  </div>
                  @if (previewMinScalePct() !== null && previewMinScalePct()! < 75) {
                    <div
                      data-testid="preview-scale-warning"
                      class="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900"
                    >
                      Trim more of the lab's own header or footer to make it larger.
                    </div>
                  }
                  <iframe
                    [src]="safePreviewUrl()!"
                    class="w-full h-96 rounded-lg border border-surface-200 bg-surface-100"
                    title="Live Forum Letterhead Sample Preview"
                  ></iframe>
                </div>
              }
            </div>
          </div>
        }

        <!-- Lab Staff Section -->
        <div class="rounded-2xl border border-surface-200 bg-surface-0 shadow-sm overflow-hidden">
          <div
            class="flex items-center justify-between border-b border-surface-200 p-4 bg-surface-50"
          >
            <div>
              <h3 class="text-sm font-semibold text-surface-900">
                Lab Staff ({{ members().length }})
              </h3>
              <p class="text-[11px] text-surface-500">
                Members assigned strictly to {{ lab()!.name }}.
              </p>
            </div>

            <button
              type="button"
              data-testid="add-lab-staff-btn"
              (click)="openAddMemberModal()"
              class="inline-flex items-center gap-1.5 rounded-full bg-primary-600 px-3.5 py-1.5 text-xs font-medium text-surface-0 hover:bg-primary-700"
            >
              <i class="pi pi-user-plus"></i>
              <span>Add Staff</span>
            </button>
          </div>

          @if (members().length === 0) {
            <div class="p-6 text-center text-xs text-surface-500">
              No staff accounts exist in this lab yet.
            </div>
          } @else {
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr
                    class="border-b border-surface-200 bg-surface-50 text-[11px] font-semibold uppercase tracking-wider text-surface-500"
                  >
                    <th class="px-4 py-2.5">Member</th>
                    <th class="px-4 py-2.5">Roles</th>
                    <th class="px-4 py-2.5">Status</th>
                    <th class="px-4 py-2.5 text-right">Actions</th>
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
                      </td>
                      <td class="px-4 py-3">
                        <div class="flex flex-wrap gap-1">
                          @for (r of member.roles; track r) {
                            <span
                              class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] bg-primary-50 text-primary-700 border border-primary-200"
                            >
                              {{ r }}
                            </span>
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
                        <div class="inline-flex flex-wrap items-center justify-end gap-1.5">
                          @if (!member.is_self) {
                            <button
                              type="button"
                              (click)="openResetPasswordModal(member)"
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
                          } @else {
                            <span class="text-[11px] text-surface-500">Current user</span>
                          }
                        </div>
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </div>
      }

      <!-- Confirm Lab Deactivate / Reactivate Modal -->
      @if (showStatusConfirm() && lab(); as targetLab) {
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-surface-900/50 p-4"
          role="dialog"
          aria-modal="true"
          data-testid="lab-status-confirm-modal"
        >
          <div
            class="w-full max-w-md rounded-2xl bg-surface-0 p-6 shadow-xl border border-surface-200"
          >
            <h3 class="text-base font-semibold text-surface-900">
              {{ targetLab.active ? 'Deactivate Partner Lab?' : 'Reactivate Partner Lab?' }}
            </h3>
            <p class="mt-2 text-xs text-surface-600">
              @if (targetLab.active) {
                Deactivating <strong>{{ targetLab.name }}</strong> will immediately block all staff
                of this lab from accessing any endpoint or signing in.
              } @else {
                Reactivating <strong>{{ targetLab.name }}</strong> will allow its active staff
                members to access their allowed screens again.
              }
            </p>
            @if (deactivateOpenOrders(); as counts) {
              <div
                data-testid="lab-open-orders-warning"
                class="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 space-y-1.5"
              >
                <p class="font-semibold">This lab still has open orders:</p>
                <ul class="list-disc pl-4 space-y-1">
                  <li>
                    <strong>{{ counts.notReceived }}</strong> not-received order(s) — can be moved
                    to another lab from Dispatch.
                  </li>
                  <li>
                    <strong>{{ counts.receivedWithoutReleased }}</strong> received order(s) without
                    a released report — samples remain at this lab until finished or recollected.
                  </li>
                </ul>
              </div>
            }
            <div class="mt-5 flex justify-end gap-2">
              <button
                type="button"
                (click)="closeStatusConfirm()"
                class="rounded-full border border-surface-300 px-4 py-1.5 text-xs font-medium text-surface-700"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="confirm-lab-status-btn"
                [disabled]="togglingLab()"
                (click)="confirmToggleLabStatus()"
                class="rounded-full px-4 py-1.5 text-xs font-medium text-surface-0 disabled:opacity-50"
                [class]="
                  targetLab.active
                    ? 'bg-red-600 hover:bg-red-700'
                    : 'bg-primary-600 hover:bg-primary-700'
                "
              >
                {{
                  togglingLab()
                    ? 'Updating...'
                    : targetLab.active
                      ? deactivateOpenOrders()
                        ? 'Deactivate anyway'
                        : 'Deactivate'
                      : 'Reactivate'
                }}
              </button>
            </div>
          </div>
        </div>
      }

      <!-- Add Staff Modal -->
      @if (showAddMemberModal()) {
        <div
          class="fixed inset-0 z-50 flex items-center justify-center bg-surface-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div
            class="w-full max-w-md rounded-2xl bg-surface-0 p-6 shadow-xl border border-surface-200"
          >
            <h3 class="text-base font-semibold text-surface-900">Add Staff to {{ lab()?.name }}</h3>
            @if (memberModalError()) {
              <div class="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {{ memberModalError() }}
              </div>
            }
            <div class="mt-4 space-y-3 text-xs">
              <div>
                <label class="block font-medium text-surface-700">Display Name *</label>
                <input
                  type="text"
                  [ngModel]="newMemberName()"
                  (ngModelChange)="newMemberName.set($event)"
                  class="mt-1 block w-full rounded-lg border border-surface-300 p-2 text-surface-900"
                />
              </div>
              <div>
                <label class="block font-medium text-surface-700">Email *</label>
                <input
                  type="email"
                  [ngModel]="newMemberEmail()"
                  (ngModelChange)="newMemberEmail.set($event)"
                  class="mt-1 block w-full rounded-lg border border-surface-300 p-2 text-surface-900"
                />
              </div>
              <div>
                <label class="block font-medium text-surface-700"
                  >Initial Password * (8+ chars)</label
                >
                <input
                  type="password"
                  autocomplete="new-password"
                  [ngModel]="newMemberPassword()"
                  (ngModelChange)="newMemberPassword.set($event)"
                  class="mt-1 block w-full rounded-lg border border-surface-300 p-2 text-surface-900"
                />
              </div>
              <div>
                <span class="block font-medium text-surface-700 mb-1">Roles *</span>
                <div class="flex flex-wrap gap-2">
                  @for (opt of availableRoleOptions(); track opt.value) {
                    <label
                      class="inline-flex items-center gap-1.5 rounded-lg border border-surface-200 px-2.5 py-1"
                    >
                      <input
                        type="checkbox"
                        [checked]="newMemberRoles().includes(opt.value)"
                        (change)="toggleNewMemberRole(opt.value)"
                      />
                      <span>{{ opt.label }}</span>
                    </label>
                  }
                </div>
              </div>
            </div>
            <div class="mt-5 flex justify-end gap-2">
              <button
                type="button"
                (click)="closeAddMemberModal()"
                class="rounded-full border border-surface-300 px-4 py-1.5 text-xs font-medium text-surface-700"
              >
                Cancel
              </button>
              <button
                type="button"
                [disabled]="submittingMember()"
                (click)="submitAddMember()"
                class="rounded-full bg-primary-600 px-4 py-1.5 text-xs font-medium text-surface-0 hover:bg-primary-700 disabled:opacity-50"
              >
                {{ submittingMember() ? 'Creating...' : 'Add Staff' }}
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
                [ngModel]="resetNewPassword()"
                (ngModelChange)="resetNewPassword.set($event)"
                class="mt-1 block w-full rounded-lg border border-surface-300 p-2 text-surface-900"
              />
            </div>
            <div class="mt-5 flex justify-end gap-2">
              <button
                type="button"
                (click)="closeResetPasswordModal()"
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
                {{ resetSubmitting() ? 'Saving...' : 'Reset Password' }}
              </button>
            </div>
          </div>
        </div>
      }
    </div>
  `,
})
export class LabDetailComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly labsService = inject(LabsService);
  private readonly membersService = inject(MembersService);
  private readonly sanitizer = inject(DomSanitizer);
  private generation = 0;

  readonly lab = signal<LabRecord | null>(null);
  readonly members = signal<StaffMember[]>([]);
  readonly loading = signal(false);
  readonly errorMessage = signal('');
  readonly successMessage = signal('');

  readonly editName = signal('');
  readonly editCity = signal('');
  readonly editPincode = signal('');
  readonly editLocation = signal('');
  readonly savedMapLink = computed(() => {
    const lab = this.lab();
    return lab?.latitude != null && lab?.longitude != null
      ? labMapLink({ latitude: lab.latitude, longitude: lab.longitude })
      : null;
  });
  readonly editAddress = signal('');
  readonly editContactName = signal('');
  readonly editContactPhone = signal('');
  readonly editContactEmail = signal('');
  readonly savingProfile = signal(false);

  readonly editReportAccreditationText = signal('');
  readonly editTrimTopMm = signal<number | string>(0);
  readonly editTrimBottomMm = signal<number | string>(0);
  readonly savingHeader = signal(false);

  readonly samplePdfFile = signal<File | null>(null);
  readonly previewingHeader = signal(false);
  readonly previewError = signal('');
  readonly previewObjectUrl = signal<string | null>(null);
  readonly previewMinScalePct = signal<number | null>(null);
  readonly previewPageCount = signal<number | null>(null);
  readonly safePreviewUrl = computed<SafeResourceUrl | null>(() => {
    const url = this.previewObjectUrl();
    return url ? this.sanitizer.bypassSecurityTrustResourceUrl(url) : null;
  });

  readonly showStatusConfirm = signal(false);
  readonly togglingLab = signal(false);
  readonly deactivateOpenOrders = signal<{
    notReceived: number;
    receivedWithoutReleased: number;
  } | null>(null);

  readonly showAddMemberModal = signal(false);
  readonly submittingMember = signal(false);
  readonly memberModalError = signal('');
  readonly newMemberName = signal('');
  readonly newMemberEmail = signal('');
  readonly newMemberPassword = signal('');
  readonly newMemberRoles = signal<StaffRole[]>([]);
  private pendingMemberOpId: string | null = null;

  readonly resetTarget = signal<StaffMember | null>(null);
  readonly resetNewPassword = signal('');
  readonly resetSubmitting = signal(false);
  readonly resetError = signal('');
  private pendingResetOpId: string | null = null;

  readonly availableRoleOptions = computed(() =>
    this.lab()?.kind === 'partner' ? PARTNER_ROLE_OPTIONS : ALL_STAFF_ROLES,
  );

  ngOnInit(): void {
    void this.loadAll();
  }

  ngOnDestroy(): void {
    this.generation++;
    this.newMemberPassword.set('');
    this.resetNewPassword.set('');
    this.revokePreviewUrl();
  }

  private revokePreviewUrl(): void {
    const prev = this.previewObjectUrl();
    if (prev) {
      URL.revokeObjectURL(prev);
      this.previewObjectUrl.set(null);
    }
  }

  async loadAll(): Promise<void> {
    const labId = this.route.snapshot.paramMap.get('labId');
    if (!labId) return;
    const gen = ++this.generation;
    this.loading.set(true);
    this.errorMessage.set('');
    try {
      const [labRes, membersRes] = await Promise.all([
        this.labsService.getLab(labId),
        this.membersService.listMembers({ lab_id: labId }),
      ]);
      if (gen !== this.generation) return;
      this.applyLab(labRes.lab);
      this.members.set(membersRes.members);
    } catch (err: unknown) {
      if (gen !== this.generation) return;
      this.errorMessage.set(errorText(err, 'Failed to load lab details'));
    } finally {
      if (gen === this.generation) this.loading.set(false);
    }
  }

  private applyLab(lab: LabRecord): void {
    this.lab.set(lab);
    this.editName.set(lab.name);
    this.editCity.set(lab.city ?? '');
    this.editPincode.set(lab.pincode ?? '');
    this.editLocation.set(
      lab.latitude != null && lab.longitude != null
        ? labMapLink({ latitude: lab.latitude, longitude: lab.longitude })
        : '',
    );
    this.editAddress.set(lab.address);
    this.editContactName.set(lab.contact_name ?? '');
    this.editContactPhone.set(lab.contact_phone ?? '');
    this.editContactEmail.set(lab.contact_email ?? '');
    this.editReportAccreditationText.set(lab.report_accreditation_text ?? '');
    this.editTrimTopMm.set(lab.report_trim_top_mm ?? 0);
    this.editTrimBottomMm.set(lab.report_trim_bottom_mm ?? 0);
  }

  async saveProfile(): Promise<void> {
    const current = this.lab();
    if (!current || this.savingProfile()) return;
    const pincode = this.editPincode().trim();
    if (pincode !== '' && !/^[1-9][0-9]{5}$/.test(pincode)) {
      this.errorMessage.set('Pincode must be 6 digits and cannot start with 0.');
      return;
    }
    this.savingProfile.set(true);
    this.errorMessage.set('');
    try {
      const saved =
        current.latitude != null && current.longitude != null
          ? { latitude: current.latitude, longitude: current.longitude }
          : null;
      const location = await mapPointFromLinkField(this.editLocation(), saved, (link) =>
        this.labsService.resolveMapLink(link),
      );
      const res = await this.labsService.updateLab(current.id, {
        pincode: pincode || null,
        location,
        name: this.editName().trim(),
        city: this.editCity().trim(),
        address: this.editAddress().trim(),
        contact_name: this.editContactName().trim() || null,
        contact_phone: this.editContactPhone().trim() || null,
        contact_email: this.editContactEmail().trim() || null,
      });
      this.applyLab(res.lab);
      this.successMessage.set('Lab profile updated.');
    } catch (err: unknown) {
      this.errorMessage.set(errorText(err, 'Could not update lab'));
    } finally {
      this.savingProfile.set(false);
    }
  }

  private parseTrimValue(raw: number | string, label: string): number | null {
    const n = typeof raw === 'number' ? raw : Number(String(raw).trim());
    if (!Number.isInteger(n) || n < 0 || n > 60) {
      this.errorMessage.set(`${label} must be an integer between 0 and 60 mm.`);
      return null;
    }
    return n;
  }

  async saveHeaderSettings(): Promise<void> {
    const current = this.lab();
    if (!current || current.kind !== 'partner' || this.savingHeader()) return;
    this.errorMessage.set('');
    this.successMessage.set('');
    const topMm = this.parseTrimValue(this.editTrimTopMm(), 'Top trim');
    const bottomMm = this.parseTrimValue(this.editTrimBottomMm(), 'Bottom trim');
    if (topMm === null || bottomMm === null) return;

    this.savingHeader.set(true);
    try {
      const res = await this.labsService.updateLab(current.id, {
        report_accreditation_text: this.editReportAccreditationText().trim() || null,
        report_trim_top_mm: topMm,
        report_trim_bottom_mm: bottomMm,
      });
      this.applyLab(res.lab);
      this.successMessage.set('Forum report header and trim settings saved.');
    } catch (err: unknown) {
      this.errorMessage.set(errorText(err, 'Could not save report header settings'));
    } finally {
      this.savingHeader.set(false);
    }
  }

  onSamplePdfSelected(event: Event): void {
    this.previewError.set('');
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    this.samplePdfFile.set(file);
  }

  async previewHeaderWithSample(): Promise<void> {
    const current = this.lab();
    const file = this.samplePdfFile();
    if (!current || !file || this.previewingHeader()) return;

    this.previewError.set('');
    const rawTop = Number(String(this.editTrimTopMm()).trim());
    const rawBottom = Number(String(this.editTrimBottomMm()).trim());
    if (!Number.isInteger(rawTop) || rawTop < 0 || rawTop > 60) {
      this.previewError.set('Top trim must be between 0 and 60 mm.');
      return;
    }
    if (!Number.isInteger(rawBottom) || rawBottom < 0 || rawBottom > 60) {
      this.previewError.set('Bottom trim must be between 0 and 60 mm.');
      return;
    }

    this.previewingHeader.set(true);
    try {
      const rendered = await this.labsService.previewReportHeader(current.id, file, {
        report_accreditation_text: this.editReportAccreditationText().trim(),
        report_trim_top_mm: rawTop,
        report_trim_bottom_mm: rawBottom,
      });
      this.revokePreviewUrl();
      this.previewObjectUrl.set(URL.createObjectURL(rendered.blob));
      this.previewMinScalePct.set(rendered.minScalePct);
      this.previewPageCount.set(rendered.pageCount);
    } catch (err: unknown) {
      this.previewError.set(errorText(err, 'Could not render header preview'));
    } finally {
      this.previewingHeader.set(false);
    }
  }

  openStatusConfirm(): void {
    this.deactivateOpenOrders.set(null);
    this.showStatusConfirm.set(true);
  }

  closeStatusConfirm(): void {
    this.showStatusConfirm.set(false);
    this.deactivateOpenOrders.set(null);
  }

  async confirmToggleLabStatus(): Promise<void> {
    const current = this.lab();
    if (!current || current.kind === 'own' || this.togglingLab()) return;
    this.togglingLab.set(true);
    this.errorMessage.set('');
    try {
      const confirmedOpenOrders = this.deactivateOpenOrders() !== null;
      const res = current.active
        ? confirmedOpenOrders
          ? await this.labsService.deactivateLab(current.id, { confirm_open_orders: true })
          : await this.labsService.deactivateLab(current.id)
        : await this.labsService.reactivateLab(current.id);
      this.applyLab(res.lab);
      this.deactivateOpenOrders.set(null);
      this.showStatusConfirm.set(false);
      this.successMessage.set(
        res.lab.active ? 'Lab reactivated.' : 'Lab deactivated and staff access revoked.',
      );
    } catch (err: unknown) {
      const errBody = (
        err as {
          error?: {
            code?: string;
            details?: {
              not_received_count?: number;
              received_without_released_report_count?: number;
            };
          };
        }
      )?.error;
      if (current.active && errBody?.code === 'lab_has_open_orders' && errBody.details) {
        this.deactivateOpenOrders.set({
          notReceived: Number(errBody.details.not_received_count ?? 0),
          receivedWithoutReleased: Number(
            errBody.details.received_without_released_report_count ?? 0,
          ),
        });
      } else {
        this.errorMessage.set(errorText(err, 'Failed to change lab status'));
      }
    } finally {
      this.togglingLab.set(false);
    }
  }

  openAddMemberModal(): void {
    this.pendingMemberOpId = crypto.randomUUID();
    this.newMemberName.set('');
    this.newMemberEmail.set('');
    this.newMemberPassword.set('');
    this.newMemberRoles.set(this.lab()?.kind === 'partner' ? ['lab_admin'] : ['lab_staff']);
    this.memberModalError.set('');
    this.showAddMemberModal.set(true);
  }

  closeAddMemberModal(): void {
    this.showAddMemberModal.set(false);
    this.newMemberPassword.set('');
    this.pendingMemberOpId = null;
    this.memberModalError.set('');
  }

  toggleNewMemberRole(role: StaffRole): void {
    const current = this.newMemberRoles();
    if (current.includes(role)) {
      this.newMemberRoles.set(current.filter((r) => r !== role));
    } else {
      this.newMemberRoles.set([...current, role]);
    }
  }

  async submitAddMember(): Promise<void> {
    const current = this.lab();
    if (!current || this.submittingMember()) return;
    if (
      !this.newMemberName().trim() ||
      !this.newMemberEmail().trim() ||
      this.newMemberPassword().length < 8 ||
      this.newMemberRoles().length === 0
    ) {
      this.memberModalError.set('Name, email, password (8+ chars), and 1+ role required.');
      return;
    }

    const opId = this.pendingMemberOpId ?? crypto.randomUUID();
    this.pendingMemberOpId = opId;
    this.submittingMember.set(true);
    this.memberModalError.set('');
    try {
      const res = await this.membersService.createMember({
        operation_id: opId,
        display_name: this.newMemberName().trim(),
        email: this.newMemberEmail().trim(),
        initial_password: this.newMemberPassword(),
        lab_id: current.id,
        roles: [...this.newMemberRoles()],
      });
      if (res.kind === 'staff_member_created') {
        this.closeAddMemberModal();
        this.successMessage.set(
          `Added staff member "${res.member.display_name || res.member.email}".`,
        );
        await this.loadAll();
      } else {
        this.memberModalError.set('Cannot create an account with this email address.');
      }
    } catch (err: unknown) {
      this.memberModalError.set(errorText(err, 'Failed to add staff member'));
    } finally {
      this.submittingMember.set(false);
    }
  }

  openResetPasswordModal(member: StaffMember): void {
    this.pendingResetOpId = crypto.randomUUID();
    this.resetTarget.set(member);
    this.resetNewPassword.set('');
    this.resetError.set('');
  }

  closeResetPasswordModal(): void {
    this.resetTarget.set(null);
    this.resetNewPassword.set('');
    this.pendingResetOpId = null;
    this.resetError.set('');
  }

  async submitResetPassword(): Promise<void> {
    const target = this.resetTarget();
    if (!target || this.resetSubmitting()) return;
    if (this.resetNewPassword().length < 8) {
      this.resetError.set('Password must be 8–128 characters.');
      return;
    }
    const opId = this.pendingResetOpId ?? crypto.randomUUID();
    this.pendingResetOpId = opId;
    this.resetSubmitting.set(true);
    this.resetError.set('');
    try {
      const res = await this.membersService.resetPassword(target.member_id, {
        operation_id: opId,
        password: this.resetNewPassword(),
      });
      if (res.kind === 'staff_password_reset') {
        this.closeResetPasswordModal();
        this.successMessage.set('Password reset.');
      } else {
        this.resetError.set(`Reset refused: ${res.reason}`);
      }
    } catch (err: unknown) {
      this.resetError.set(errorText(err, 'Could not reset password'));
    } finally {
      this.resetSubmitting.set(false);
    }
  }

  async toggleMemberStatus(member: StaffMember): Promise<void> {
    this.errorMessage.set('');
    try {
      const res =
        member.status === 'active'
          ? await this.membersService.deactivateMember(member.member_id)
          : await this.membersService.reactivateMember(member.member_id);
      if (res.kind === 'staff_member_updated') {
        this.members.update((list) =>
          list.map((m) => (m.member_id === res.member.member_id ? res.member : m)),
        );
      } else {
        this.errorMessage.set(`Action not allowed: ${res.reason}`);
      }
    } catch (err: unknown) {
      this.errorMessage.set(errorText(err, 'Could not change member status'));
    }
  }
}
