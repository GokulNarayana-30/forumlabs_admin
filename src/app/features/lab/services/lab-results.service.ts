import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import { ApiClient } from '../../../core/api/api-client.service';
import { StaffStateService } from '../../../core/state/staff-state.service';
import type {
  LabCallerSignStatus,
  LabHomeResponse,
  LabReportDraftResponse,
  LabReopenWorkItemResponse,
  LabSignResultsResponse,
  LabVerifyQueueEntry,
  LabWorksheet,
  LabWorklistEntry,
  ReopenWorkItemRequest,
  SaveLabResultsRequest,
  SignLabResultsRequest,
  VerifyQueueFilterStatus,
  WorklistFilterStatus,
} from '../models/lab-results.models';

export interface ListWorklistFilters {
  search?: string;
  status?: WorklistFilterStatus;
  limit?: number;
  cursor?: string | null;
}

export interface LabWorklistResponse {
  kind: 'lab_worklist';
  items: LabWorklistEntry[];
  next_cursor: string | null;
}

export interface ListVerifyQueueFilters {
  search?: string;
  status?: VerifyQueueFilterStatus;
  critical?: boolean;
  limit?: number;
  cursor?: string | null;
}

export interface LabVerifyQueueResponse {
  kind: 'lab_verify_queue';
  items: LabVerifyQueueEntry[];
  next_cursor: string | null;
  caller_sign_status: LabCallerSignStatus;
}

@Injectable({ providedIn: 'root' })
export class LabResultsService {
  private readonly api = inject(ApiClient);
  private readonly staffState = inject(StaffStateService, { optional: true });

  private basePath(): string {
    return this.staffState?.isPartnerLab?.() ? '/staff/my-lab/lab' : '/staff/lab';
  }

  getHome(): Observable<LabHomeResponse> {
    return this.api.get<LabHomeResponse>(`${this.basePath()}/home`);
  }

  listWorklist(filters: ListWorklistFilters = {}): Observable<LabWorklistResponse> {
    const params: Record<string, string> = {};
    if (filters.search?.trim()) params['search'] = filters.search.trim();
    if (filters.status && filters.status !== 'all') params['status'] = filters.status;
    if (filters.limit != null) params['limit'] = String(filters.limit);
    if (filters.cursor) params['cursor'] = filters.cursor;
    return this.api.get<LabWorklistResponse>(`${this.basePath()}/worklist`, { params });
  }

  getWorksheet(
    orderId: string,
    patientRowId: string,
  ): Observable<{ kind: 'lab_worksheet'; worksheet: LabWorksheet }> {
    return this.api.get<{ kind: 'lab_worksheet'; worksheet: LabWorksheet }>(
      `${this.basePath()}/orders/${encodeURIComponent(orderId)}/patients/${encodeURIComponent(patientRowId)}`,
    );
  }

  saveResults(
    orderId: string,
    patientRowId: string,
    body: SaveLabResultsRequest,
  ): Observable<{ kind: 'lab_results_saved'; worksheet: LabWorksheet }> {
    return this.api.post<{ kind: 'lab_results_saved'; worksheet: LabWorksheet }>(
      `${this.basePath()}/orders/${encodeURIComponent(orderId)}/patients/${encodeURIComponent(patientRowId)}/results`,
      body,
      { idempotent: true },
    );
  }

  listVerifyQueue(filters: ListVerifyQueueFilters = {}): Observable<LabVerifyQueueResponse> {
    const params: Record<string, string> = {};
    if (filters.search?.trim()) params['search'] = filters.search.trim();
    if (filters.status && filters.status !== 'all') params['status'] = filters.status;
    if (filters.critical !== undefined) params['critical'] = String(filters.critical);
    if (filters.limit != null) params['limit'] = String(filters.limit);
    if (filters.cursor) params['cursor'] = filters.cursor;
    return this.api.get<LabVerifyQueueResponse>(`${this.basePath()}/verify-queue`, { params });
  }

  signResults(
    orderId: string,
    patientRowId: string,
    body: SignLabResultsRequest,
  ): Observable<LabSignResultsResponse> {
    return this.api.post<LabSignResultsResponse>(
      `${this.basePath()}/orders/${encodeURIComponent(orderId)}/patients/${encodeURIComponent(patientRowId)}/sign`,
      body,
      { idempotent: true },
    );
  }

  createReportDraft(orderId: string, patientRowId: string): Observable<LabReportDraftResponse> {
    return this.api.post<LabReportDraftResponse>(
      `${this.basePath()}/orders/${encodeURIComponent(orderId)}/patients/${encodeURIComponent(patientRowId)}/report-draft`,
      {},
      { idempotent: true },
    );
  }

  reopenWorkItem(
    workItemId: string,
    body: ReopenWorkItemRequest,
  ): Observable<LabReopenWorkItemResponse> {
    return this.api.post<LabReopenWorkItemResponse>(
      `${this.basePath()}/work-items/${encodeURIComponent(workItemId)}/reopen`,
      body,
      { idempotent: true },
    );
  }
}
