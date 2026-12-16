import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../../core/api/api-client.service';
import type { LabKind } from '../../../core/state/staff-state.service';

export interface LabSummaryOptionDto {
  id: string;
  code: string;
  name: string;
  kind: LabKind;
  city: string | null;
  active: boolean;
}

export interface LabSummaryOptionsResult {
  kind: 'lab_summary_options';
  labs: LabSummaryOptionDto[];
}

export interface LabMonthlySummaryCountsDto {
  samples_received: number;
  tests_completed: number;
  tests_pending: number;
  rejected_samples: number;
}

export interface LabMonthlySummaryItemDto {
  catalog_item_id: string;
  test_code: string | null;
  test_name: string;
  count: number;
  unit_price_paise?: number | null;
  amount_paise?: number;
  price_missing?: boolean;
}

export interface LabMonthlySummaryResult {
  kind: 'lab_monthly_summary';
  lab: {
    id: string;
    code: string;
    name: string;
    kind: LabKind;
  };
  month: string;
  can_view_money: boolean;
  counts: LabMonthlySummaryCountsDto;
  missing_price_count?: number;
  total_amount_paise?: number;
  items: LabMonthlySummaryItemDto[];
}

@Injectable({
  providedIn: 'root',
})
export class LabSummaryService {
  private readonly api = inject(ApiClient);

  async listSummaryLabOptions(): Promise<LabSummaryOptionDto[]> {
    const res = await firstValueFrom(
      this.api.get<LabSummaryOptionsResult>('/staff/labs/summary-options'),
    );
    return res.labs;
  }

  async getMyLabSummary(month?: string): Promise<LabMonthlySummaryResult> {
    const params: Record<string, string> = {};
    if (month) params['month'] = month;
    return firstValueFrom(
      this.api.get<LabMonthlySummaryResult>('/staff/my-lab/summary', { params }),
    );
  }

  async getLabSummary(labId: string, month?: string): Promise<LabMonthlySummaryResult> {
    const params: Record<string, string> = {};
    if (month) params['month'] = month;
    return firstValueFrom(
      this.api.get<LabMonthlySummaryResult>(`/staff/labs/${labId}/summary`, { params }),
    );
  }

  async downloadMyLabSummaryXlsx(month?: string): Promise<Blob> {
    const params: Record<string, string> = {};
    if (month) params['month'] = month;
    return firstValueFrom(this.api.getBlob('/staff/my-lab/summary/export.xlsx', { params }));
  }

  async downloadLabSummaryXlsx(labId: string, month?: string): Promise<Blob> {
    const params: Record<string, string> = {};
    if (month) params['month'] = month;
    return firstValueFrom(this.api.getBlob(`/staff/labs/${labId}/summary/export.xlsx`, { params }));
  }
}
