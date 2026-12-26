import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../../core/api/api-client.service';

export type ReconMismatch =
  | 'no_close_entry'
  | 'cash_difference'
  | 'upi_difference'
  | 'own_upi_difference'
  | 'ledger_changed'
  | 'reopened_awaiting_handover'
  | 'unattributed_collection';

export const MISMATCH_LABELS: Record<ReconMismatch, string> = {
  no_close_entry: 'No cash close recorded',
  cash_difference: 'Cash handed over differs',
  upi_difference: 'UPI confirmed differs',
  own_upi_difference: 'Own UPI received differs',
  ledger_changed: 'Collections changed after the handover',
  reopened_awaiting_handover: 'Reopened: waiting for a new handover',
  unattributed_collection: 'Collection with no recorder',
};

export interface ReconciliationRecorder {
  staff_id: string;
  name: string;
  phone?: string | null;
}

export interface ReconciliationRow {
  date: string;
  recorder: ReconciliationRecorder | null;
  cash_collected_paise: number;
  /** Paid straight to Forum by UPI. */
  upi_collected_paise: number;
  /** Paid to the own UPI of the person who collected it. */
  own_upi_collected_paise: number;
  collections_count: number;
  refunds_paid_out_paise: number;
  close_state: 'open' | 'handover_recorded' | 'reconciled' | 'reopened';
  cash_handed_over_paise: number | null;
  upi_confirmed_paise: number | null;
  own_upi_received_paise: number | null;
  cash_difference_paise: number | null;
  upi_difference_paise: number | null;
  own_upi_difference_paise: number | null;
  status: 'ok' | 'mismatch' | 'pending';
  mismatches: string[];
}

export interface ReconciliationTotals {
  cash_collected_paise: number;
  upi_collected_paise: number;
  own_upi_collected_paise: number;
  refunds_paid_out_paise: number;
  cash_handed_over_paise: number;
  upi_confirmed_paise: number;
  own_upi_received_paise: number;
  cash_difference_paise: number;
  upi_difference_paise: number;
  own_upi_difference_paise: number;
}

const PAYU_FIGURES = [
  'transaction_count',
  'settlement_count',
  'capture_paise',
  'refund_paise',
  'settled_capture_paise',
  'settled_refund_paise',
  'fee_paise',
  'tax_paise',
  'net_paise',
  'unapplied_capture_paise',
  'unapplied_refund_paise',
  'manual_bank_paise',
] as const;

export type PayuReconciliationDay = {
  date: string;
  status: 'unavailable' | 'incomplete' | 'complete' | 'stale';
  computed_at: string | null;
  finding_codes: string[];
} & Record<(typeof PAYU_FIGURES)[number], number | null>;

function validPayuDay(day: PayuReconciliationDay): boolean {
  return (
    day != null &&
    typeof day.date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(day.date) &&
    ['unavailable', 'incomplete', 'complete', 'stale'].includes(day.status) &&
    (day.computed_at === null || typeof day.computed_at === 'string') &&
    Array.isArray(day.finding_codes) &&
    day.finding_codes.every((code) => typeof code === 'string') &&
    PAYU_FIGURES.every((field) => day[field] === null || Number.isSafeInteger(day[field]))
  );
}

export interface ReconciliationResult {
  kind: 'revenue_reconciliation';
  from: string;
  to: string;
  rows: ReconciliationRow[];
  mismatch_count: number;
  totals: ReconciliationTotals;
  payu?: PayuReconciliationDay[];
}

@Injectable({
  providedIn: 'root',
})
export class ReconciliationService {
  private readonly api = inject(ApiClient);

  async getReconciliation(params: { from: string; to: string }): Promise<ReconciliationResult> {
    const result = await firstValueFrom(
      this.api.get<ReconciliationResult>('/staff/finance/revenue/reconciliation', {
        params: {
          from: params.from,
          to: params.to,
        },
      }),
    );
    if (
      result.payu !== undefined &&
      (!Array.isArray(result.payu) || !result.payu.every(validPayuDay))
    ) {
      throw new Error('Could not read the PayU reconciliation snapshot.');
    }
    return result;
  }
}
