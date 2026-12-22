import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ApiClientError } from '../../../core/api/api-client.service';
import { errorText } from '../../../core/api/error-text';
import { StaffStateService } from '../../../core/state/staff-state.service';
import { UiStatCardComponent } from '../../../shared/ui';
import { todayIstDayKey } from '../../../shared/utils/ist-date';
import { formatPaise } from '../../../shared/utils/money';
import {
  type LabStatementDetailResult,
  type LabStatementLabDto,
  type LabStatementLineDto,
  type LabStatementSummaryDto,
  type LabTdsRulesResult,
  LabStatementsService,
} from '../services/lab-statements.service';

export function parsePercentInputToBps(raw: string): number | null {
  const trimmed = raw.trim();
  const match = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(trimmed);
  if (!match) return null;
  const whole = Number.parseInt(match[1]!, 10);
  const fraction = (match[2] ?? '').padEnd(2, '0');
  const bps = whole * 100 + Number.parseInt(fraction, 10);
  if (!Number.isSafeInteger(bps) || bps < 0 || bps > 10000) return null;
  return bps;
}

export function parseSignedRupeesInputToPaise(raw: string): number | null {
  const trimmed = raw.trim();
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(trimmed);
  if (!match) return null;
  const sign = match[1] === '-' ? -1 : 1;
  const rupees = Number.parseInt(match[2]!, 10);
  const fraction = (match[3] ?? '').padEnd(2, '0');
  const paise = sign * (rupees * 100 + Number.parseInt(fraction, 10));
  return Number.isSafeInteger(paise) ? paise : null;
}

@Component({
  selector: 'app-lab-statements',
  standalone: true,
  imports: [CommonModule, FormsModule, UiStatCardComponent],
  template: `
    <div class="admin-page space-y-6">
      <div class="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 class="text-xl font-bold text-surface-900">
            {{ isPartnerScope() ? 'Monthly statements' : 'Partner lab statements' }}
          </h2>
          <p class="text-xs text-surface-500">
            Completed tests grouped by first Forum report release in IST (booking references only,
            no patient names).
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          @if (!isPartnerScope()) {
            <input
              type="month"
              aria-label="Prepare statement month in IST"
              data-testid="statements-prepare-month"
              [ngModel]="prepareMonth()"
              (ngModelChange)="prepareMonth.set($event)"
              class="rounded-lg border border-surface-300 bg-surface-0 px-2.5 py-1.5 text-xs text-surface-900"
            />
            <button
              type="button"
              data-testid="statements-prepare-btn"
              [disabled]="preparing() || loading()"
              (click)="prepareDrafts()"
              class="rounded-full bg-primary-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-primary-700 disabled:opacity-50"
            >
              {{ preparing() ? 'Preparing...' : 'Prepare drafts' }}
            </button>
          }

          <button
            type="button"
            data-testid="statements-refresh-btn"
            [disabled]="loading()"
            (click)="loadList()"
            class="rounded-full border border-surface-300 bg-surface-0 px-3.5 py-1.5 text-xs font-medium text-surface-700 hover:bg-surface-50 disabled:opacity-50"
          >
            Refresh
          </button>
        </div>
      </div>

      @if (errorMessage()) {
        <div
          role="alert"
          data-testid="statements-error"
          class="rounded-xl border border-red-200 bg-red-50 p-4 text-xs font-medium text-red-700 flex items-center justify-between gap-3"
        >
          <span>{{ errorMessage() }}</span>
          <button
            type="button"
            (click)="errorMessage.set('')"
            class="rounded-full border border-red-300 bg-surface-0 px-2.5 py-1 text-[11px] font-semibold text-red-700"
          >
            Dismiss
          </button>
        </div>
      }

      @if (!isPartnerScope() && labs().length > 0) {
        <div
          class="flex flex-wrap items-center gap-3 rounded-2xl border border-surface-200 bg-surface-0 p-4 shadow-sm text-xs"
        >
          <label class="inline-flex items-center gap-2 text-surface-700">
            <span>Partner lab:</span>
            <select
              aria-label="Filter statements by partner lab"
              data-testid="statements-filter-lab"
              [ngModel]="filterLabId()"
              (ngModelChange)="filterLabId.set($event); loadList()"
              class="rounded-lg border border-surface-300 bg-surface-0 px-2.5 py-1 text-xs text-surface-900"
            >
              <option value="">All partner labs</option>
              @for (l of labs(); track l.id) {
                <option [value]="l.id">{{ l.name }}</option>
              }
            </select>
          </label>

          <label class="inline-flex items-center gap-2 text-surface-700">
            <span>Status:</span>
            <select
              aria-label="Filter statements by status"
              data-testid="statements-filter-status"
              [ngModel]="filterStatus()"
              (ngModelChange)="filterStatus.set($event); loadList()"
              class="rounded-lg border border-surface-300 bg-surface-0 px-2.5 py-1 text-xs text-surface-900"
            >
              <option value="">All statuses</option>
              <option value="draft">Draft</option>
              <option value="sent">Sent to lab</option>
              <option value="accepted">Accepted</option>
              <option value="queried">Queried</option>
              <option value="approved">Approved</option>
              <option value="paid">Paid</option>
            </select>
          </label>
        </div>

        <!-- Per-lab TDS Configuration (Finance only; empty by default; blocks approval until set) -->
        <div
          data-testid="tds-config-card"
          class="rounded-2xl border border-surface-200 bg-surface-0 p-4 shadow-sm space-y-3 text-xs"
        >
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div class="font-semibold text-surface-900">
                Partner TDS deduction settings (GST is currently off)
              </div>
              <div class="text-[11px] text-surface-500">
                TDS is off by default (No TDS). Set a rule only when finance deducts TDS for a lab;
                section is not needed for 0%.
              </div>
            </div>

            <label class="inline-flex items-center gap-2 text-surface-700">
              <span>Lab:</span>
              <select
                aria-label="Select partner lab for TDS"
                data-testid="tds-lab-select"
                [ngModel]="tdsLabId()"
                (ngModelChange)="onTdsLabChange($event)"
                class="rounded-lg border border-surface-300 bg-surface-0 px-2.5 py-1 text-xs text-surface-900"
              >
                @for (l of labs(); track l.id) {
                  <option [value]="l.id">{{ l.name }}</option>
                }
              </select>
            </label>
          </div>

          @if (tdsLoading()) {
            <div class="text-surface-500">Loading TDS settings...</div>
          } @else if (tdsRules(); as tds) {
            <div
              class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-surface-200 bg-surface-50 px-3 py-2"
            >
              @if (tds.current; as cur) {
                <span data-testid="tds-current-rule" class="font-medium text-surface-900">
                  Active rule ({{ tds.as_of }}): <strong>{{ cur.section || 'No TDS' }}</strong> @
                  <strong>{{ (cur.rate_bps / 100).toFixed(2) }}%</strong>
                  (effective {{ cur.starts_on }})
                </span>
              } @else {
                <span data-testid="tds-default-notice" class="font-medium text-surface-700">
                  No TDS configured for {{ tds.lab.name }} (default — statements approve without
                  TDS).
                </span>
              }
            </div>
          }

          <div class="grid grid-cols-1 sm:grid-cols-5 gap-2">
            <input
              type="text"
              data-testid="tds-section-input"
              [(ngModel)]="tdsSection"
              placeholder="TDS section (optional for 0%)"
              class="rounded-lg border border-surface-300 bg-surface-0 px-2.5 py-1.5 text-xs text-surface-900"
            />
            <input
              type="text"
              data-testid="tds-percent-input"
              [(ngModel)]="tdsRatePct"
              placeholder="Rate % (0 to 100)"
              class="rounded-lg border border-surface-300 bg-surface-0 px-2.5 py-1.5 text-xs text-surface-900"
            />
            <input
              type="date"
              aria-label="TDS effective start date"
              data-testid="tds-starts-on-input"
              [(ngModel)]="tdsStartsOn"
              class="rounded-lg border border-surface-300 bg-surface-0 px-2.5 py-1.5 text-xs text-surface-900"
            />
            <input
              type="text"
              data-testid="tds-reason-input"
              [(ngModel)]="tdsReason"
              placeholder="Note / certificate ref (optional)"
              class="rounded-lg border border-surface-300 bg-surface-0 px-2.5 py-1.5 text-xs text-surface-900"
            />
            <button
              type="button"
              data-testid="tds-save-btn"
              [disabled]="tdsSaving() || !tdsLabId()"
              (click)="saveTdsRule()"
              class="rounded-full bg-primary-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-primary-700 disabled:opacity-50"
            >
              {{ tdsSaving() ? 'Saving...' : 'Save TDS rule' }}
            </button>
          </div>
        </div>
      }

      <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <!-- Statements List -->
        <div
          class="lg:col-span-5 rounded-2xl border border-surface-200 bg-surface-0 shadow-sm overflow-hidden"
        >
          <div
            class="border-b border-surface-200 bg-surface-50 px-4 py-3 text-xs font-semibold text-surface-800"
          >
            Statements ({{ statements().length }})
          </div>

          @if (loading()) {
            <div class="p-6 text-center text-xs text-surface-500">Loading statements...</div>
          } @else if (statements().length === 0) {
            <div data-testid="statements-empty" class="p-6 text-center text-xs text-surface-500">
              No statements found.
            </div>
          } @else {
            <div class="divide-y divide-surface-200">
              @for (s of statements(); track s.id) {
                <button
                  type="button"
                  [attr.data-testid]="'statement-row-' + s.id"
                  (click)="selectStatement(s.id)"
                  [class]="
                    'w-full text-left px-4 py-3 transition-colors hover:bg-surface-50 ' +
                    (selectedDetail()?.statement?.id === s.id ? 'bg-primary-50' : '')
                  "
                >
                  <div class="flex items-center justify-between gap-2">
                    <span class="font-semibold text-xs text-surface-900">
                      {{ s.lab.name }} — {{ s.month }}
                    </span>
                    <span
                      [class]="statusBadgeClass(s.status)"
                      class="rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase"
                    >
                      {{ statusLabel(s.status) }}
                    </span>
                  </div>
                  <div
                    class="mt-1 flex items-center justify-between text-[11px] text-surface-600 tabular-nums"
                  >
                    <span>
                      {{ s.line_count }} test(s)
                      @if (s.missing_price_count > 0) {
                        •
                        <span class="font-semibold text-amber-700"
                          >{{ s.missing_price_count }} missing price</span
                        >
                      }
                    </span>
                    <span class="font-semibold text-surface-900">
                      {{ formatSignedMoney(s.closing_balance_paise) }}
                    </span>
                  </div>
                </button>
              }
            </div>
          }
        </div>

        <!-- Statement Detail -->
        <div class="lg:col-span-7 space-y-5">
          @if (detailLoading()) {
            <div
              class="rounded-2xl border border-surface-200 bg-surface-0 p-8 text-center text-xs text-surface-500"
            >
              Loading statement details...
            </div>
          } @else if (selectedDetail(); as d) {
            <div class="rounded-2xl border border-surface-200 bg-surface-0 p-5 shadow-sm space-y-5">
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div class="flex items-center gap-2">
                    <h3 class="text-base font-bold text-surface-900">
                      {{ d.statement.lab.name }} ({{ d.statement.month }})
                    </h3>
                    <span
                      [class]="statusBadgeClass(d.statement.status)"
                      class="rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase"
                    >
                      {{ statusLabel(d.statement.status) }}
                    </span>
                  </div>
                  @if (d.statement.partner_note) {
                    <p class="mt-1.5 text-xs text-surface-600">
                      Partner note: {{ d.statement.partner_note }}
                    </p>
                  }
                  @if (d.statement.approval_override_reason) {
                    <p
                      data-testid="approval-override-banner"
                      class="mt-1.5 text-xs font-medium text-amber-800"
                    >
                      Approved without lab's answer: {{ d.statement.approval_override_reason }}
                    </p>
                  }
                </div>

                <div class="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid="statement-pdf-btn"
                    [disabled]="downloading()"
                    (click)="downloadFile('pdf')"
                    class="rounded-full border border-surface-300 bg-surface-0 px-3 py-1 text-xs font-medium text-surface-700 hover:bg-surface-50 disabled:opacity-50"
                  >
                    PDF
                  </button>
                  <button
                    type="button"
                    data-testid="statement-xlsx-btn"
                    [disabled]="downloading()"
                    (click)="downloadFile('xlsx')"
                    class="rounded-full border border-surface-300 bg-surface-0 px-3 py-1 text-xs font-medium text-surface-700 hover:bg-surface-50 disabled:opacity-50"
                  >
                    Excel
                  </button>
                </div>
              </div>

              <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <ui-stat-card
                  label="Opening balance"
                  [value]="formatSignedMoney(d.statement.opening_balance_paise)"
                  tone="neutral"
                />
                <ui-stat-card
                  label="Tests total"
                  [value]="formatSignedMoney(d.statement.tests_total_paise)"
                  tone="emerald"
                />
                <ui-stat-card
                  label="Adjustments"
                  [value]="formatSignedMoney(d.statement.adjustments_total_paise)"
                  tone="neutral"
                />
                @if (d.statement.tds_paise > 0) {
                  <ui-stat-card
                    label="TDS"
                    [value]="formatSignedMoney(d.statement.tds_paise)"
                    [hint]="
                      d.statement.tds_section
                        ? d.statement.tds_section +
                          ' (' +
                          ((d.statement.tds_rate_bps ?? 0) / 100).toFixed(2) +
                          '%)'
                        : 'On payment'
                    "
                    tone="amber"
                  />
                } @else {
                  <ui-stat-card
                    label="Payable"
                    [value]="
                      formatSignedMoney(
                        d.statement.opening_balance_paise +
                          d.statement.tests_total_paise +
                          d.statement.adjustments_total_paise
                      )
                    "
                    hint="Tests + adjustments + opening"
                    tone="neutral"
                  />
                }
                <ui-stat-card
                  label="Paid"
                  [value]="formatSignedMoney(d.statement.paid_paise)"
                  tone="neutral"
                />
                <ui-stat-card
                  label="Closing balance"
                  [value]="formatSignedMoney(d.statement.closing_balance_paise)"
                  tone="purple"
                />
              </div>

              <!-- Partner response actions -->
              @if (isPartnerScope() && d.statement.status === 'sent') {
                <div class="rounded-xl border border-primary-200 bg-primary-50 p-4 space-y-3">
                  <div class="text-xs font-semibold text-surface-900">
                    Review statement and accept or raise a query
                  </div>
                  <input
                    type="text"
                    aria-label="Response note"
                    data-testid="partner-respond-note"
                    [(ngModel)]="partnerNoteInput"
                    placeholder="Optional for accept; required (at least 3 chars) to raise a query"
                    class="w-full rounded-lg border border-surface-300 bg-surface-0 px-3 py-1.5 text-xs text-surface-900"
                  />
                  <div class="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      data-testid="partner-accept-btn"
                      [disabled]="submitting()"
                      (click)="respondAsPartner('accept')"
                      class="rounded-full bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      Accept statement
                    </button>
                    <button
                      type="button"
                      data-testid="partner-query-btn"
                      [disabled]="submitting() || partnerNoteInput.trim().length < 3"
                      (click)="respondAsPartner('query')"
                      class="rounded-full border border-amber-400 bg-surface-0 px-4 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-50 disabled:opacity-50"
                    >
                      Raise query
                    </button>
                  </div>
                </div>
              }

              <!-- Finance actions -->
              @if (!isPartnerScope()) {
                <div class="flex flex-wrap items-center gap-2 border-t border-surface-200 pt-4">
                  @if (d.statement.status === 'draft' || d.statement.status === 'queried') {
                    <button
                      type="button"
                      data-testid="finance-send-btn"
                      [disabled]="submitting()"
                      (click)="sendToPartner(d.statement.id)"
                      class="rounded-full border border-primary-600 bg-surface-0 px-3.5 py-1.5 text-xs font-semibold text-primary-700 hover:bg-primary-50 disabled:opacity-50"
                    >
                      Send to lab
                    </button>
                  }

                  @if (d.statement.status === 'accepted') {
                    <button
                      type="button"
                      data-testid="finance-approve-btn"
                      [disabled]="submitting() || d.statement.missing_price_count > 0"
                      (click)="approve(d.statement.id)"
                      class="rounded-full bg-primary-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-primary-700 disabled:opacity-50"
                    >
                      Approve & freeze
                    </button>
                  } @else if (
                    d.statement.status === 'sent' && canOverrideSentStatement(d.statement)
                  ) {
                    <div class="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                      <input
                        type="text"
                        data-testid="approve-override-reason-input"
                        [ngModel]="approveOverrideReason()"
                        (ngModelChange)="approveOverrideReason.set($event)"
                        placeholder="Written reason to approve without lab's answer (3-500 chars)"
                        class="min-w-64 flex-1 rounded-lg border border-surface-300 bg-surface-0 px-2.5 py-1.5 text-xs text-surface-900"
                      />
                      <button
                        type="button"
                        data-testid="finance-approve-override-btn"
                        [disabled]="
                          submitting() ||
                          d.statement.missing_price_count > 0 ||
                          approveOverrideReason().trim().length < 3
                        "
                        (click)="approveWithOverride(d.statement.id)"
                        class="rounded-full bg-primary-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-primary-700 disabled:opacity-50"
                      >
                        Approve without lab's answer
                      </button>
                    </div>
                  } @else if (d.statement.status === 'draft') {
                    <span data-testid="approve-blocked-hint" class="text-[11px] text-surface-600">
                      Send this statement to the partner lab before approving.
                    </span>
                  } @else if (d.statement.status === 'queried') {
                    <span data-testid="approve-blocked-hint" class="text-[11px] text-amber-800">
                      Partner lab raised a query. Edit an adjustment or price and send it again
                      before approving.
                    </span>
                  } @else if (d.statement.status === 'sent') {
                    <span data-testid="approve-blocked-hint" class="text-[11px] text-surface-600">
                      Waiting for partner lab acceptance (manual approval without answer unlocks 7
                      days after sending).
                    </span>
                  }
                  @if (
                    d.statement.status !== 'approved' &&
                    d.statement.status !== 'paid' &&
                    d.statement.missing_price_count > 0
                  ) {
                    <span class="text-[11px] font-medium text-amber-700">
                      Resolve all "Price missing" items before approving.
                    </span>
                  }
                </div>

                @if (d.statement.status === 'approved') {
                  <div class="rounded-xl border border-surface-200 bg-surface-50 p-4 space-y-3">
                    <div class="text-xs font-semibold text-surface-900">
                      Record manual bank payment (audit only — never transfers money)
                    </div>

                    @if (sameApproverBlocked()) {
                      <div
                        data-testid="same-approver-warning"
                        class="text-xs font-medium text-amber-800"
                      >
                        Another finance user must record payment because you approved this
                        statement.
                      </div>
                    }

                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <label class="space-y-1">
                        <span class="block text-surface-600">Payment date (IST)</span>
                        <input
                          type="date"
                          data-testid="pay-date-input"
                          [(ngModel)]="payDate"
                          class="w-full rounded-lg border border-surface-300 bg-surface-0 px-2.5 py-1.5 text-xs text-surface-900"
                        />
                      </label>
                      <label class="space-y-1">
                        <span class="block text-surface-600">Paid amount (Rs)</span>
                        <input
                          type="text"
                          data-testid="pay-amount-input"
                          [ngModel]="payAmountRs()"
                          (ngModelChange)="payAmountRs.set($event)"
                          placeholder="0.00"
                          class="w-full rounded-lg border border-surface-300 bg-surface-0 px-2.5 py-1.5 text-xs text-surface-900"
                        />
                      </label>
                      @if (d.statement.tds_paise > 0) {
                        <div
                          data-testid="pay-locked-tds"
                          class="rounded-lg border border-surface-200 bg-surface-0 px-2.5 py-1.5 text-xs space-y-0.5"
                        >
                          <div class="text-surface-500">TDS deducted at approval (locked)</div>
                          <div class="font-semibold text-surface-900">
                            {{ formatSignedMoney(d.statement.tds_paise) }}
                            <span class="font-normal text-surface-500">
                              • Amount due:
                              {{ formatSignedMoney(d.statement.closing_balance_paise) }}
                            </span>
                          </div>
                        </div>
                      } @else {
                        <div
                          data-testid="pay-no-tds-due"
                          class="rounded-lg border border-surface-200 bg-surface-0 px-2.5 py-1.5 text-xs space-y-0.5"
                        >
                          <div class="text-surface-500">Payable / Amount due</div>
                          <div class="font-semibold text-surface-900">
                            {{ formatSignedMoney(d.statement.closing_balance_paise) }}
                          </div>
                        </div>
                      }
                      <label class="space-y-1">
                        <span class="block text-surface-600">Bank reference (UTR)</span>
                        <input
                          type="text"
                          data-testid="pay-utr-input"
                          [(ngModel)]="payUtr"
                          placeholder="UTR / IMPS / NEFT reference"
                          class="w-full rounded-lg border border-surface-300 bg-surface-0 px-2.5 py-1.5 text-xs text-surface-900"
                        />
                      </label>
                      <label class="space-y-1">
                        <span class="block text-surface-600">Bank account (last 4 digits)</span>
                        <input
                          type="text"
                          maxlength="4"
                          inputmode="numeric"
                          data-testid="pay-bank-last4-input"
                          [(ngModel)]="payBankLast4"
                          placeholder="e.g. 4321 (optional)"
                          class="w-full rounded-lg border border-surface-300 bg-surface-0 px-2.5 py-1.5 text-xs text-surface-900"
                        />
                      </label>
                    </div>
                    @if (payCarryForwardPaise() !== null && payCarryForwardPaise() !== 0) {
                      <div
                        data-testid="pay-difference-preview"
                        class="text-xs font-medium text-amber-800"
                      >
                        @if (payCarryForwardPaise()! > 0) {
                          Difference of {{ formatSignedMoney(payCarryForwardPaise()!) }} unpaid —
                          carries forward to next month's opening balance.
                        } @else {
                          Credit of {{ formatSignedMoney(-payCarryForwardPaise()!) }} — carries
                          forward to next month's opening balance.
                        }
                      </div>
                    }
                    <input
                      type="text"
                      data-testid="pay-note-input"
                      [(ngModel)]="payNote"
                      placeholder="Optional payment note"
                      class="w-full rounded-lg border border-surface-300 bg-surface-0 px-2.5 py-1.5 text-xs text-surface-900"
                    />
                    <button
                      type="button"
                      data-testid="finance-mark-paid-btn"
                      [disabled]="submitting() || sameApproverBlocked()"
                      (click)="recordPaid(d.statement.id)"
                      class="rounded-full bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      Mark paid (immutable)
                    </button>
                  </div>
                }
              }

              @if (d.statement.status === 'paid') {
                <div
                  data-testid="paid-status-banner"
                  class="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900"
                >
                  Paid <strong>{{ formatSignedMoney(d.statement.paid_paise) }}</strong> on
                  <strong>{{ d.statement.payment_date }}</strong> • Bank ref (UTR):
                  <strong>{{ d.statement.bank_reference }}</strong>
                  @if (d.statement.bank_account_last4) {
                    • A/C <strong>****{{ d.statement.bank_account_last4 }}</strong>
                  }
                  @if (d.statement.closing_balance_paise !== 0) {
                    • Difference carried to next month's opening balance:
                    <strong>{{ formatSignedMoney(d.statement.closing_balance_paise) }}</strong>
                  }
                  . This statement is locked.
                </div>
              }

              <!-- Test Lines Table -->
              <div class="space-y-2">
                <div class="text-xs font-semibold text-surface-800">
                  Test lines ({{ d.lines.length }})
                </div>
                @if (d.lines.length === 0) {
                  <div
                    class="rounded-xl border border-surface-200 p-4 text-center text-xs text-surface-500"
                  >
                    No test lines in this statement.
                  </div>
                } @else {
                  <div class="overflow-x-auto rounded-xl border border-surface-200">
                    <table class="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr
                          class="border-b border-surface-200 bg-surface-50 text-[11px] font-semibold uppercase tracking-wider text-surface-500"
                        >
                          <th class="px-3 py-2">Booking</th>
                          <th class="px-3 py-2">Date</th>
                          <th class="px-3 py-2">Test</th>
                          <th class="px-3 py-2 text-right">Amount</th>
                          @if (!isPartnerScope() && canEditDraft(d.statement)) {
                            <th class="px-3 py-2 text-right">Resolve</th>
                          }
                        </tr>
                      </thead>
                      <tbody class="divide-y divide-surface-200">
                        @for (line of d.lines; track line.id) {
                          <tr>
                            <td class="px-3 py-2 font-mono text-[11px] text-surface-900">
                              {{ line.booking_ref }}
                            </td>
                            <td class="px-3 py-2 text-surface-600">
                              {{ line.completed_ist_date }}
                            </td>
                            <td class="px-3 py-2 text-surface-900">
                              {{ line.test_name }}
                              @if (line.not_paid_reason) {
                                <div
                                  data-testid="line-not-paid-note"
                                  class="text-[11px] font-medium text-amber-800"
                                >
                                  {{ line.not_paid_reason }}
                                </div>
                              }
                              @if (line.resolution_reason) {
                                <div class="text-[11px] text-surface-500">
                                  Note: {{ line.resolution_reason }}
                                </div>
                              }
                            </td>
                            <td class="px-3 py-2 text-right tabular-nums">
                              @if (line.price_missing || line.price_paise === null) {
                                <span
                                  class="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800"
                                >
                                  Price missing
                                </span>
                              } @else {
                                {{ formatSignedMoney(line.price_paise) }}
                              }
                            </td>
                            @if (!isPartnerScope() && canEditDraft(d.statement)) {
                              <td class="px-3 py-2 text-right">
                                @if (line.price_missing) {
                                  <button
                                    type="button"
                                    [attr.data-testid]="'resolve-line-btn-' + line.id"
                                    (click)="startResolveLine(line)"
                                    class="text-xs font-semibold text-primary-700 hover:underline"
                                  >
                                    Set amount
                                  </button>
                                }
                              </td>
                            }
                          </tr>
                        }
                      </tbody>
                    </table>
                  </div>
                }
              </div>

              <!-- Resolve missing price inline form -->
              @if (!isPartnerScope() && resolvingLine(); as rl) {
                <div class="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-2.5 text-xs">
                  <div class="font-semibold text-surface-900">
                    Set missing price for {{ rl.booking_ref }} — {{ rl.test_name }}
                  </div>
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      data-testid="resolve-price-amount-input"
                      [(ngModel)]="resolvePriceRs"
                      placeholder="Amount in Rs (e.g. 500.00)"
                      class="rounded-lg border border-surface-300 bg-surface-0 px-2.5 py-1.5 text-xs text-surface-900"
                    />
                    <input
                      type="text"
                      data-testid="resolve-price-reason-input"
                      [(ngModel)]="resolvePriceReason"
                      placeholder="Mandatory reason (at least 3 chars)"
                      class="rounded-lg border border-surface-300 bg-surface-0 px-2.5 py-1.5 text-xs text-surface-900"
                    />
                  </div>
                  <div class="flex items-center gap-2">
                    <button
                      type="button"
                      data-testid="resolve-price-submit-btn"
                      [disabled]="submitting()"
                      (click)="submitResolveLine(d.statement.id, rl.id)"
                      class="rounded-full bg-primary-600 px-3.5 py-1 text-xs font-semibold text-white"
                    >
                      Save price
                    </button>
                    <button
                      type="button"
                      (click)="resolvingLine.set(null)"
                      class="rounded-full border border-surface-300 bg-surface-0 px-3 py-1 text-xs text-surface-700"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              }

              <!-- Manual Adjustments -->
              <div class="space-y-3 border-t border-surface-200 pt-4">
                <div class="text-xs font-semibold text-surface-800">
                  Manual adjustments ({{ d.adjustments.length }})
                </div>
                @if (!isPartnerScope() && isWithLab(d.statement)) {
                  <p data-testid="change-returns-to-draft" class="text-[11px] text-amber-800">
                    The lab already has this statement. If you change an amount, it becomes a draft
                    again: send it again so that the lab can accept the new total.
                  </p>
                }

                @if (d.adjustments.length > 0) {
                  <div class="divide-y divide-surface-200 rounded-xl border border-surface-200">
                    @for (adj of d.adjustments; track adj.id) {
                      <div class="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                        <div>
                          <div class="font-medium text-surface-900">{{ adj.reason }}</div>
                          @if (adj.booking_ref) {
                            <div class="text-[11px] text-surface-500">
                              Ref: {{ adj.booking_ref }}
                            </div>
                          }
                        </div>
                        <div class="flex items-center gap-3">
                          <span class="font-semibold tabular-nums text-surface-900">
                            {{ formatSignedMoney(adj.amount_paise) }}
                          </span>
                          @if (!isPartnerScope() && canEditDraft(d.statement)) {
                            <button
                              type="button"
                              (click)="removeAdj(d.statement.id, adj.id)"
                              class="text-[11px] font-medium text-red-700 hover:underline"
                            >
                              Remove
                            </button>
                          }
                        </div>
                      </div>
                    }
                  </div>
                }

                @if (!isPartnerScope() && canEditDraft(d.statement)) {
                  <div class="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
                    <input
                      type="text"
                      data-testid="adj-amount-input"
                      [(ngModel)]="adjAmountRs"
                      placeholder="+/- Rs (e.g. -250.00)"
                      class="rounded-lg border border-surface-300 bg-surface-0 px-2.5 py-1.5 text-xs text-surface-900"
                    />
                    <input
                      type="text"
                      data-testid="adj-reason-input"
                      [(ngModel)]="adjReason"
                      placeholder="Reason (required)"
                      class="sm:col-span-2 rounded-lg border border-surface-300 bg-surface-0 px-2.5 py-1.5 text-xs text-surface-900"
                    />
                    <button
                      type="button"
                      data-testid="adj-add-btn"
                      [disabled]="submitting()"
                      (click)="addAdj(d.statement.id)"
                      class="rounded-full border border-surface-300 bg-surface-0 px-3 py-1.5 text-xs font-semibold text-surface-800 hover:bg-surface-50 disabled:opacity-50"
                    >
                      Add adjustment
                    </button>
                  </div>
                }
              </div>
            </div>
          } @else {
            <div
              class="rounded-2xl border border-surface-200 bg-surface-0 p-8 text-center text-xs text-surface-500"
            >
              Select a monthly statement to view test lines, adjustments, and settlement actions.
            </div>
          }
        </div>
      </div>
    </div>
  `,
})
export class LabStatementsComponent implements OnInit, OnDestroy {
  private readonly statementsService = inject(LabStatementsService);
  private readonly staffState = inject(StaffStateService);

  readonly isPartnerScope = computed(() => this.staffState.isPartnerLab());
  readonly currentUserId = computed(() => this.staffState.currentUserId());
  readonly labs = signal<LabStatementLabDto[]>([]);
  readonly statements = signal<LabStatementSummaryDto[]>([]);
  readonly selectedDetail = signal<LabStatementDetailResult | null>(null);
  readonly tdsLabId = signal('');
  readonly tdsRules = signal<LabTdsRulesResult | null>(null);
  readonly tdsLoading = signal(false);
  readonly tdsSaving = signal(false);
  readonly loading = signal(false);
  readonly detailLoading = signal(false);
  readonly preparing = signal(false);
  readonly submitting = signal(false);
  readonly downloading = signal(false);
  readonly errorMessage = signal('');

  readonly filterLabId = signal('');
  readonly filterStatus = signal('');
  readonly prepareMonth = signal(todayIstDayKey().slice(0, 7));

  readonly resolvingLine = signal<LabStatementLineDto | null>(null);
  resolvePriceRs = '';
  resolvePriceReason = '';
  adjAmountRs = '';
  adjReason = '';
  partnerNoteInput = '';
  readonly approveOverrideReason = signal('');
  tdsSection = '';
  tdsRatePct = '';
  tdsStartsOn = todayIstDayKey();
  tdsReason = '';
  payDate = todayIstDayKey();
  readonly payAmountRs = signal('0.00');
  payUtr = '';
  payBankLast4 = '';
  payNote = '';

  readonly payCarryForwardPaise = computed(() => {
    const stmt = this.selectedDetail()?.statement;
    if (!stmt || stmt.status !== 'approved') return null;
    const paid = parseSignedRupeesInputToPaise(this.payAmountRs());
    if (paid === null || paid < 0) return null;
    return stmt.closing_balance_paise - paid;
  });

  readonly sameApproverBlocked = computed(() => {
    const stmt = this.selectedDetail()?.statement;
    const uid = this.currentUserId();
    return Boolean(stmt?.approved_by && uid && stmt.approved_by === uid);
  });

  private destroyed = false;

  ngOnInit(): void {
    void this.loadList();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
  }

  canEditDraft(s: LabStatementSummaryDto): boolean {
    return s.status !== 'approved' && s.status !== 'paid';
  }

  /** Changing it now takes it back from the lab. */
  isWithLab(s: LabStatementSummaryDto): boolean {
    return s.status === 'sent' || s.status === 'accepted';
  }

  canOverrideSentStatement(s: LabStatementSummaryDto): boolean {
    if (s.status !== 'sent' || !s.sent_at) return false;
    const sentMs = Date.parse(s.sent_at);
    if (!Number.isFinite(sentMs)) return false;
    return Date.now() - sentMs >= 7 * 24 * 60 * 60 * 1000;
  }

  formatSignedMoney(paise: number): string {
    if (paise < 0) return `-₹${formatPaise(-paise)}`;
    return `₹${formatPaise(paise)}`;
  }

  statusLabel(status: string): string {
    if (status === 'sent') return 'Sent to lab';
    return status;
  }

  statusBadgeClass(status: string): string {
    if (status === 'paid') return 'border-emerald-300 bg-emerald-50 text-emerald-800';
    if (status === 'approved') return 'border-primary-300 bg-primary-50 text-primary-800';
    if (status === 'queried') return 'border-red-300 bg-red-50 text-red-800';
    if (status === 'accepted') return 'border-emerald-200 bg-surface-0 text-emerald-700';
    return 'border-surface-300 bg-surface-50 text-surface-700';
  }

  async loadList(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set('');
    try {
      const res = this.isPartnerScope()
        ? await this.statementsService.listMyLabStatements()
        : await this.statementsService.listStatements({
            labId: this.filterLabId() || undefined,
            status: this.filterStatus() || undefined,
          });
      if (this.destroyed) return;
      this.labs.set(res.labs);
      this.statements.set(res.statements);
      if (!this.isPartnerScope() && res.labs.length > 0) {
        const nextTdsLab = this.filterLabId() || this.tdsLabId() || res.labs[0]!.id;
        if (nextTdsLab !== this.tdsLabId() || !this.tdsRules()) {
          this.tdsLabId.set(nextTdsLab);
          void this.loadTdsRules(nextTdsLab);
        }
      }
    } catch (err: unknown) {
      if (!this.destroyed) {
        this.errorMessage.set(errorText(err, 'Failed to load partner statements'));
      }
    } finally {
      if (!this.destroyed) this.loading.set(false);
    }
  }

  async selectStatement(statementId: string): Promise<void> {
    this.detailLoading.set(true);
    this.errorMessage.set('');
    this.resolvingLine.set(null);
    try {
      const detail = this.isPartnerScope()
        ? await this.statementsService.getMyLabStatement(statementId)
        : await this.statementsService.getStatement(statementId);
      if (this.destroyed) return;
      this.applyDetail(detail);
    } catch (err: unknown) {
      if (!this.destroyed) {
        this.errorMessage.set(errorText(err, 'Failed to load statement details'));
      }
    } finally {
      if (!this.destroyed) this.detailLoading.set(false);
    }
  }

  private applyDetail(detail: LabStatementDetailResult): void {
    this.selectedDetail.set(detail);
    const s = detail.statement;
    this.payAmountRs.set(formatPaise(Math.max(0, s.closing_balance_paise)));
    this.payBankLast4 = '';
    this.approveOverrideReason.set('');
    this.statements.update((rows) => rows.map((r) => (r.id === s.id ? s : r)));
  }

  onTdsLabChange(labId: string): void {
    this.tdsLabId.set(labId);
    void this.loadTdsRules(labId);
  }

  async loadTdsRules(labId: string): Promise<void> {
    if (!labId || this.isPartnerScope()) return;
    this.tdsLoading.set(true);
    try {
      const res = await this.statementsService.getLabTdsRules(labId);
      if (!this.destroyed) this.tdsRules.set(res);
    } catch (err: unknown) {
      if (!this.destroyed) {
        this.errorMessage.set(errorText(err, 'Failed to load TDS rules'));
      }
    } finally {
      if (!this.destroyed) this.tdsLoading.set(false);
    }
  }

  async saveTdsRule(): Promise<void> {
    const labId = this.tdsLabId();
    if (!labId) return;
    const rateBps = parsePercentInputToBps(this.tdsRatePct);
    if (rateBps === null) {
      this.errorMessage.set('Enter a valid TDS percentage between 0 and 100.');
      return;
    }
    const section = this.tdsSection.trim();
    if (section.length > 0 && section.length < 2) {
      this.errorMessage.set('Enter a valid TDS section (at least 2 characters).');
      return;
    }
    if (rateBps > 0 && section.length === 0) {
      this.errorMessage.set('Enter a valid TDS section (at least 2 characters).');
      return;
    }
    this.tdsSaving.set(true);
    this.errorMessage.set('');
    try {
      const res = await this.statementsService.createLabTdsRule(labId, {
        section: section || null,
        rate_bps: rateBps,
        starts_on: this.tdsStartsOn,
        reason: this.tdsReason.trim() || undefined,
      });
      if (!this.destroyed) {
        this.tdsRules.set(res);
        this.tdsSection = '';
        this.tdsRatePct = '';
        this.tdsReason = '';
      }
    } catch (err: unknown) {
      if (!this.destroyed) {
        this.errorMessage.set(errorText(err, 'Failed to save TDS rule'));
      }
    } finally {
      if (!this.destroyed) this.tdsSaving.set(false);
    }
  }

  async prepareDrafts(): Promise<void> {
    this.preparing.set(true);
    this.errorMessage.set('');
    try {
      await this.statementsService.prepareStatements({
        labId: this.filterLabId() || undefined,
        month: this.prepareMonth() || undefined,
      });
      if (!this.destroyed) await this.loadList();
    } catch (err: unknown) {
      if (!this.destroyed) {
        this.errorMessage.set(errorText(err, 'Failed to prepare monthly statements'));
      }
    } finally {
      if (!this.destroyed) this.preparing.set(false);
    }
  }

  async sendToPartner(statementId: string): Promise<void> {
    await this.runMutation(
      () => this.statementsService.sendStatement(statementId),
      'Failed to send',
    );
  }

  startResolveLine(line: LabStatementLineDto): void {
    this.resolvingLine.set(line);
    this.resolvePriceRs = '';
    this.resolvePriceReason = '';
  }

  async submitResolveLine(statementId: string, lineId: string): Promise<void> {
    const paise = parseSignedRupeesInputToPaise(this.resolvePriceRs);
    if (paise === null || paise < 0) {
      this.errorMessage.set('Enter a valid non-negative rupee amount (e.g. 500.00).');
      return;
    }
    if (this.resolvePriceReason.trim().length < 3) {
      this.errorMessage.set('Enter a reason of at least 3 characters.');
      return;
    }
    await this.runMutation(
      () =>
        this.statementsService.resolveMissingPrice(statementId, lineId, {
          price_paise: paise,
          reason: this.resolvePriceReason.trim(),
        }),
      'Failed to resolve missing price',
    );
    this.resolvingLine.set(null);
  }

  async addAdj(statementId: string): Promise<void> {
    const paise = parseSignedRupeesInputToPaise(this.adjAmountRs);
    if (paise === null || paise === 0) {
      this.errorMessage.set('Enter a valid non-zero +/- rupee adjustment.');
      return;
    }
    if (this.adjReason.trim().length < 3) {
      this.errorMessage.set('Adjustment reason must be at least 3 characters.');
      return;
    }
    await this.runMutation(
      () =>
        this.statementsService.addAdjustment(statementId, {
          amount_paise: paise,
          reason: this.adjReason.trim(),
        }),
      'Failed to add adjustment',
    );
    this.adjAmountRs = '';
    this.adjReason = '';
  }

  async removeAdj(statementId: string, adjustmentId: string): Promise<void> {
    await this.runMutation(
      () => this.statementsService.removeAdjustment(statementId, adjustmentId),
      'Failed to remove adjustment',
    );
  }

  async approve(statementId: string): Promise<void> {
    await this.runMutation(
      () => this.statementsService.approveStatement(statementId),
      'Failed to approve statement',
    );
  }

  async approveWithOverride(statementId: string): Promise<void> {
    const reason = this.approveOverrideReason().trim();
    if (reason.length < 3 || reason.length > 500) {
      this.errorMessage.set(
        "Enter a written reason (3 to 500 characters) to approve without the lab's answer.",
      );
      return;
    }
    await this.runMutation(
      () => this.statementsService.approveStatement(statementId, { override_reason: reason }),
      'Failed to approve statement',
    );
  }

  async recordPaid(statementId: string): Promise<void> {
    const paidPaise = parseSignedRupeesInputToPaise(this.payAmountRs());
    if (paidPaise === null || paidPaise < 0) {
      this.errorMessage.set('Enter a valid non-negative Paid amount.');
      return;
    }
    if (this.payUtr.trim().length < 2) {
      this.errorMessage.set('Enter the bank UTR / payment reference.');
      return;
    }
    const bankLast4 = this.payBankLast4.trim();
    if (bankLast4 && !/^\d{4}$/.test(bankLast4)) {
      this.errorMessage.set('Bank account must be the last 4 digits only (never the full number).');
      return;
    }
    await this.runMutation(
      () =>
        this.statementsService.markPaid(statementId, {
          payment_date: this.payDate,
          paid_paise: paidPaise,
          bank_reference: this.payUtr.trim(),
          bank_account_last4: bankLast4 || undefined,
          payment_note: this.payNote.trim() || undefined,
        }),
      'Failed to record payment',
    );
  }

  async respondAsPartner(action: 'accept' | 'query'): Promise<void> {
    const s = this.selectedDetail()?.statement;
    if (!s) return;
    const answered = await this.runMutation(
      () =>
        this.statementsService.respondToMyLabStatement(s.id, {
          action,
          note: this.partnerNoteInput.trim() || undefined,
          sent_at: s.sent_at ?? undefined,
        }),
      'Failed to submit response',
    );
    if (answered) this.partnerNoteInput = '';
    else await this.showCurrentStatement(s.id);
  }

  /** After a refused answer: what the lab has now, under the reason. A statement Forum took back is gone until resent. */
  private async showCurrentStatement(statementId: string): Promise<void> {
    try {
      const detail = await this.statementsService.getMyLabStatement(statementId);
      if (!this.destroyed) this.applyDetail(detail);
    } catch (err: unknown) {
      if (this.destroyed || !(err instanceof ApiClientError) || err.status !== 404) return;
      this.selectedDetail.set(null);
      this.statements.update((rows) => rows.filter((r) => r.id !== statementId));
      this.errorMessage.set(
        'Forum is changing this statement. It comes back here when it is sent again.',
      );
    }
  }

  async downloadFile(kind: 'pdf' | 'xlsx'): Promise<void> {
    const s = this.selectedDetail()?.statement;
    if (!s) return;
    this.downloading.set(true);
    this.errorMessage.set('');
    try {
      const blob = this.isPartnerScope()
        ? kind === 'pdf'
          ? await this.statementsService.downloadMyLabStatementPdf(s.id)
          : await this.statementsService.downloadMyLabStatementXlsx(s.id)
        : kind === 'pdf'
          ? await this.statementsService.downloadStatementPdf(s.id)
          : await this.statementsService.downloadStatementXlsx(s.id);
      if (this.destroyed) return;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `lab-statement-${s.lab.code}-${s.month}.${kind}`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      if (!this.destroyed) {
        this.errorMessage.set(errorText(err, 'Failed to download statement file'));
      }
    } finally {
      if (!this.destroyed) this.downloading.set(false);
    }
  }

  private async runMutation(
    fn: () => Promise<LabStatementDetailResult>,
    fallback: string,
  ): Promise<boolean> {
    this.submitting.set(true);
    this.errorMessage.set('');
    try {
      const detail = await fn();
      if (!this.destroyed) this.applyDetail(detail);
      return true;
    } catch (err: unknown) {
      if (!this.destroyed) this.errorMessage.set(errorText(err, fallback));
      return false;
    } finally {
      if (!this.destroyed) this.submitting.set(false);
    }
  }
}
