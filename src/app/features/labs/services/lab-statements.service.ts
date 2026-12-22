import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../../core/api/api-client.service';

export type LabStatementStatus = 'draft' | 'sent' | 'accepted' | 'queried' | 'approved' | 'paid';

export interface LabStatementLabDto {
  id: string;
  code: string;
  name: string;
  city?: string | null;
}

export interface LabStatementSummaryDto {
  id: string;
  lab: {
    id: string;
    code: string;
    name: string;
  };
  month: string;
  status: LabStatementStatus;
  opening_balance_paise: number;
  tests_total_paise: number;
  adjustments_total_paise: number;
  tds_section: string | null;
  tds_rate_bps: number | null;
  tds_paise: number;
  paid_paise: number;
  closing_balance_paise: number;
  missing_price_count: number;
  line_count: number;
  adjustment_count: number;
  prepared_at: string;
  sent_at: string | null;
  partner_responded_at: string | null;
  partner_note: string | null;
  approved_by: string | null;
  approved_at: string | null;
  approval_override_reason: string | null;
  paid_by: string | null;
  paid_at: string | null;
  payment_date: string | null;
  bank_reference: string | null;
  bank_account_last4: string | null;
  payment_note: string | null;
}

export interface LabStatementLineDto {
  id: string;
  booking_ref: string;
  catalog_item_id: string;
  test_code: string | null;
  test_name: string;
  completed_at: string;
  completed_ist_date: string;
  price_paise: number | null;
  price_missing: boolean;
  not_paid_reason: string | null;
  resolution_reason: string | null;
  resolved_at: string | null;
}

export interface LabStatementAdjustmentDto {
  id: string;
  amount_paise: number;
  reason: string;
  booking_ref: string | null;
  created_at: string;
}

export interface LabStatementsListResult {
  kind: 'lab_statements_list';
  labs: LabStatementLabDto[];
  statements: LabStatementSummaryDto[];
}

export interface LabStatementsPreparedResult {
  kind: 'lab_statements_prepared';
  month: string;
  processed_labs: number;
  created_count: number;
  statement_ids: string[];
  statements: LabStatementSummaryDto[];
}

export interface LabStatementDetailResult {
  kind: 'lab_statement_detail';
  statement: LabStatementSummaryDto;
  lines: LabStatementLineDto[];
  adjustments: LabStatementAdjustmentDto[];
}

export interface LabTdsRuleDto {
  id: string;
  section: string | null;
  rate_bps: number;
  starts_on: string;
  reason: string | null;
  created_at: string;
}

export interface LabTdsRulesResult {
  kind: 'lab_tds_rules';
  lab: {
    id: string;
    code: string;
    name: string;
    kind: 'own' | 'partner';
  };
  as_of: string;
  current: LabTdsRuleDto | null;
  history: LabTdsRuleDto[];
}

function keyHeaders() {
  return { 'Idempotency-Key': crypto.randomUUID() };
}

@Injectable({
  providedIn: 'root',
})
export class LabStatementsService {
  private readonly api = inject(ApiClient);

  async listStatements(filter?: {
    labId?: string;
    month?: string;
    status?: string;
  }): Promise<LabStatementsListResult> {
    const params: Record<string, string> = {};
    if (filter?.labId) params['lab_id'] = filter.labId;
    if (filter?.month) params['month'] = filter.month;
    if (filter?.status) params['status'] = filter.status;
    return firstValueFrom(
      this.api.get<LabStatementsListResult>('/staff/labs/statements', { params }),
    );
  }

  async prepareStatements(input?: {
    labId?: string;
    month?: string;
  }): Promise<LabStatementsPreparedResult> {
    const body: Record<string, string> = {};
    if (input?.labId) body['lab_id'] = input.labId;
    if (input?.month) body['month'] = input.month;
    return firstValueFrom(
      this.api.post<LabStatementsPreparedResult>('/staff/labs/statements/prepare', body, {
        headers: keyHeaders(),
      }),
    );
  }

  async getStatement(statementId: string): Promise<LabStatementDetailResult> {
    return firstValueFrom(
      this.api.get<LabStatementDetailResult>(`/staff/labs/statements/${statementId}`),
    );
  }

  async sendStatement(statementId: string): Promise<LabStatementDetailResult> {
    return firstValueFrom(
      this.api.post<LabStatementDetailResult>(
        `/staff/labs/statements/${statementId}/send`,
        {},
        { headers: keyHeaders() },
      ),
    );
  }

  async resolveMissingPrice(
    statementId: string,
    lineId: string,
    input: { price_paise: number; reason: string },
  ): Promise<LabStatementDetailResult> {
    return firstValueFrom(
      this.api.post<LabStatementDetailResult>(
        `/staff/labs/statements/${statementId}/lines/${lineId}/resolve-price`,
        input,
        { headers: keyHeaders() },
      ),
    );
  }

  async addAdjustment(
    statementId: string,
    input: { amount_paise: number; reason: string; booking_ref?: string },
  ): Promise<LabStatementDetailResult> {
    return firstValueFrom(
      this.api.post<LabStatementDetailResult>(
        `/staff/labs/statements/${statementId}/adjustments`,
        input,
        { headers: keyHeaders() },
      ),
    );
  }

  async removeAdjustment(
    statementId: string,
    adjustmentId: string,
  ): Promise<LabStatementDetailResult> {
    return firstValueFrom(
      this.api.delete<LabStatementDetailResult>(
        `/staff/labs/statements/${statementId}/adjustments/${adjustmentId}`,
        { headers: keyHeaders() },
      ),
    );
  }

  async approveStatement(
    statementId: string,
    input?: { override_reason?: string },
  ): Promise<LabStatementDetailResult> {
    return firstValueFrom(
      this.api.post<LabStatementDetailResult>(
        `/staff/labs/statements/${statementId}/approve`,
        input ?? {},
        { headers: keyHeaders() },
      ),
    );
  }

  async markPaid(
    statementId: string,
    input: {
      payment_date: string;
      paid_paise: number;
      tds_paise?: number;
      bank_reference: string;
      bank_account_last4?: string;
      payment_note?: string;
    },
  ): Promise<LabStatementDetailResult> {
    return firstValueFrom(
      this.api.post<LabStatementDetailResult>(`/staff/labs/statements/${statementId}/pay`, input, {
        headers: keyHeaders(),
      }),
    );
  }

  async downloadStatementXlsx(statementId: string): Promise<Blob> {
    return firstValueFrom(this.api.getBlob(`/staff/labs/statements/${statementId}/export.xlsx`));
  }

  async downloadStatementPdf(statementId: string): Promise<Blob> {
    return firstValueFrom(this.api.getBlob(`/staff/labs/statements/${statementId}/pdf`));
  }

  async listMyLabStatements(): Promise<LabStatementsListResult> {
    return firstValueFrom(this.api.get<LabStatementsListResult>('/staff/my-lab/statements'));
  }

  async getMyLabStatement(statementId: string): Promise<LabStatementDetailResult> {
    return firstValueFrom(
      this.api.get<LabStatementDetailResult>(`/staff/my-lab/statements/${statementId}`),
    );
  }

  async respondToMyLabStatement(
    statementId: string,
    input: { action: 'accept' | 'query'; note?: string; sent_at?: string },
  ): Promise<LabStatementDetailResult> {
    return firstValueFrom(
      this.api.post<LabStatementDetailResult>(
        `/staff/my-lab/statements/${statementId}/respond`,
        input,
        { headers: keyHeaders() },
      ),
    );
  }

  async downloadMyLabStatementXlsx(statementId: string): Promise<Blob> {
    return firstValueFrom(this.api.getBlob(`/staff/my-lab/statements/${statementId}/export.xlsx`));
  }

  async downloadMyLabStatementPdf(statementId: string): Promise<Blob> {
    return firstValueFrom(this.api.getBlob(`/staff/my-lab/statements/${statementId}/pdf`));
  }

  async getLabTdsRules(labId: string, asOf?: string): Promise<LabTdsRulesResult> {
    const params: Record<string, string> = {};
    if (asOf) params['as_of'] = asOf;
    return firstValueFrom(this.api.get<LabTdsRulesResult>(`/staff/labs/${labId}/tds`, { params }));
  }

  async createLabTdsRule(
    labId: string,
    input: { section?: string | null; rate_bps: number; starts_on: string; reason?: string },
  ): Promise<LabTdsRulesResult> {
    return firstValueFrom(
      this.api.post<LabTdsRulesResult>(`/staff/labs/${labId}/tds`, input, {
        headers: keyHeaders(),
      }),
    );
  }
}
