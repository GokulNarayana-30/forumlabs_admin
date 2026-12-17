import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../../core/api/api-client.service';
import type { LabKind, StaffRole } from '../../../core/state/staff-state.service';
import type { StaffMember, StaffMembersListResult } from '../../members/members.service';
import { isUncertainError } from '../../finance/refunds.service';

export interface LabRecord {
  id: string;
  code: string;
  name: string;
  kind: LabKind;
  city: string | null;
  address: string;
  contact_name: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  report_display_name?: string | null;
  report_address_line?: string | null;
  report_accreditation_text?: string | null;
  report_trim_top_mm?: number;
  report_trim_bottom_mm?: number;
  pincode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  active: boolean;
  staff_count: number;
  created_at: string;
  updated_at: string;
}

export interface LabsListResult {
  kind: 'labs';
  labs: LabRecord[];
}

export interface LabResult {
  kind: 'lab';
  lab: LabRecord;
  initial_admin?: StaffMember;
}

export interface CreateLabBody {
  code: string;
  name: string;
  city: string;
  address?: string | null;
  contact_name?: string | null;
  contact_phone?: string | null;
  contact_email?: string | null;
  pincode?: string | null;
  location?: { latitude: number; longitude: number } | null;
  initial_admin?: {
    email: string;
    initial_password: string;
    display_name: string;
    phone?: string | null;
  };
}

export interface UpdateLabBody {
  name?: string;
  city?: string;
  address?: string;
  contact_name?: string | null;
  contact_phone?: string | null;
  contact_email?: string | null;
  report_display_name?: string | null;
  report_address_line?: string | null;
  report_accreditation_text?: string | null;
  report_trim_top_mm?: number;
  report_trim_bottom_mm?: number;
  pincode?: string | null;
  location?: { latitude: number; longitude: number } | null;
}

export interface MyLabMemberCreatedResult {
  kind: 'staff_member_created';
  member: StaffMember;
}

export interface MyLabMemberUpdatedResult {
  kind: 'staff_member_updated';
  member: StaffMember;
}

export type EffectivePriceStatus = 'priced' | 'paused' | 'missing';
export type LabResultMode = 'module' | 'pdf';

export interface AdminLabPriceItemDto {
  catalog_item_id: string;
  code: string | null;
  name: string;
  kind: 'test' | 'package';
  item_active: boolean;
  mrp_paise: number;
  offer_price_paise: number | null;
  customer_price_paise: number;
  effective_status: EffectivePriceStatus;
  price_paise: number | null;
  starts_on: string | null;
  difference_paise: number | null;
  exceeds_customer_price: boolean;
  upcoming_count: number;
  result_mode: LabResultMode | null;
  result_mode_starts_at: string | null;
  result_mode_upcoming_count: number;
  module_setup_ready: boolean;
}

export interface LabPricesListResult {
  kind: 'lab_prices';
  lab: LabRecord;
  as_of_date: string;
  items: AdminLabPriceItemDto[];
}

export interface MyLabPriceItemDto {
  catalog_item_id: string;
  code: string | null;
  name: string;
  kind: 'test' | 'package';
  item_active: boolean;
  effective_status: EffectivePriceStatus;
  price_paise: number | null;
  starts_on: string | null;
  upcoming_count: number;
  result_mode: LabResultMode | null;
  result_mode_starts_at: string | null;
  result_mode_upcoming_count: number;
}

export interface LabResultModeHistoryEntryDto {
  id: string;
  mode: LabResultMode;
  starts_at: string;
  reason: string;
  set_by: string;
  set_by_name: string | null;
  set_at: string;
}

export interface LabResultModeHistoryResult {
  kind: 'lab_result_mode_history';
  lab_id: string;
  catalog_item_id: string;
  code: string | null;
  name: string;
  effective_mode: LabResultMode;
  starts_at: string | null;
  effective_at: string;
  module_setup_ready: boolean;
  entries: LabResultModeHistoryEntryDto[];
}

export interface MyLabResultModeHistoryResult {
  kind: 'my_lab_result_mode_history';
  lab_id: string;
  catalog_item_id: string;
  code: string | null;
  name: string;
  effective_mode: LabResultMode;
  starts_at: string | null;
  effective_at: string;
  entries: LabResultModeHistoryEntryDto[];
}

export interface LabResultModeSetBody {
  catalog_item_id: string;
  mode: LabResultMode;
  reason: string;
  starts_at?: string;
}

export interface LabResultModeEntryResult {
  kind: 'lab_result_mode_entry';
  lab_id: string;
  catalog_item_id: string;
  entry: LabResultModeHistoryEntryDto;
}

export interface MyLabPricesListResult {
  kind: 'my_lab_prices';
  lab_id: string;
  as_of_date: string;
  items: MyLabPriceItemDto[];
}

export interface LabPriceHistoryEntryDto {
  id: string;
  paused: boolean;
  price_paise: number | null;
  starts_on: string;
  created_by: string;
  created_by_name: string | null;
  created_at: string;
}

export interface LabPriceHistoryResult {
  kind: 'lab_price_history';
  lab_id: string;
  catalog_item_id: string;
  code: string | null;
  name: string;
  item_kind: 'test' | 'package';
  customer_price_paise: number;
  as_of_date: string;
  effective_status: EffectivePriceStatus;
  price_paise: number | null;
  starts_on: string | null;
  entries: LabPriceHistoryEntryDto[];
}

export interface MyLabPriceHistoryResult {
  kind: 'my_lab_price_history';
  lab_id: string;
  catalog_item_id: string;
  code: string | null;
  name: string;
  item_kind: 'test' | 'package';
  as_of_date: string;
  effective_status: EffectivePriceStatus;
  price_paise: number | null;
  starts_on: string | null;
  entries: LabPriceHistoryEntryDto[];
}

export interface LabPriceSetBody {
  catalog_item_id: string;
  paused?: boolean;
  price_paise?: number | null;
  starts_on?: string;
}

export interface LabPriceEntryResult {
  kind: 'lab_price_entry';
  lab_id: string;
  catalog_item_id: string;
  entry: LabPriceHistoryEntryDto;
  customer_price_paise: number;
  warning_exceeds_customer_price: boolean;
}

export interface LabPriceImportRowPreviewDto {
  row: number;
  code: string;
  catalog_item_id: string | null;
  catalog_item_name: string | null;
  catalog_item_kind: 'test' | 'package' | null;
  status: 'new' | 'changed' | 'unchanged' | 'error';
  paused: boolean | null;
  price_paise: number | null;
  starts_on: string | null;
  previous_status: EffectivePriceStatus | null;
  previous_price_paise: number | null;
  previous_starts_on: string | null;
  messages: Array<{ level: 'error' | 'info'; field: string | null; code: string }>;
}

export type LabPriceImportPreviewResult =
  | {
      kind: 'lab_price_import_preview';
      import_id: string;
      lab_id: string;
      file_sha256: string;
      expires_at: string;
      default_starts_on: string;
      can_apply: boolean;
      counts: {
        total: number;
        new_count: number;
        changed_count: number;
        unchanged_count: number;
        error_count: number;
      };
      rows: LabPriceImportRowPreviewDto[];
    }
  | { kind: 'import_file_unreadable'; reason: string; sheet: string | null };

export type LabPriceImportApplyResult =
  | {
      kind: 'import_applied';
      import_id: string;
      counts: {
        applied_count: number;
        new_count: number;
        changed_count: number;
        unchanged_count: number;
      };
    }
  | {
      kind: 'import_already_applied' | 'import_expired' | 'import_has_errors';
      import_id: string;
    };

export interface MyLabPasswordResetResult {
  kind: 'staff_password_reset';
  member_id: string;
}

export interface LabMissingPriceItemDto {
  id: string;
  order_id: string;
  booking_ref: string;
  patient_row_id: string;
  patient_code: string;
  attempt: number;
  sample_tube_id: string;
  tube_code: string;
  lab: { id: string; code: string; name: string; kind: LabKind };
  catalog_item_id: string;
  test_code: string | null;
  test_name: string;
  parent_package_id: string | null;
  parent_package_name: string | null;
  price_ist_date: string;
  recorded_at: string;
  has_price_now: boolean;
}

export interface LabMissingPricesResult {
  kind: 'lab_missing_prices';
  items: LabMissingPriceItemDto[];
}

@Injectable({
  providedIn: 'root',
})
export class LabsService {
  private readonly api = inject(ApiClient);
  private readonly pendingKeys = new Map<string, string>();

  private async postIdempotent<T>(
    actionSignature: string,
    call: (idempotencyKey: string) => Promise<T>,
  ): Promise<T> {
    const key = this.pendingKeys.get(actionSignature) ?? crypto.randomUUID();
    this.pendingKeys.set(actionSignature, key);
    try {
      const result = await call(key);
      this.pendingKeys.delete(actionSignature);
      return result;
    } catch (error) {
      if (!isUncertainError(error)) {
        this.pendingKeys.delete(actionSignature);
      }
      throw error;
    }
  }

  async listLabs(params?: {
    kind?: LabKind;
    active?: boolean;
    search?: string;
  }): Promise<LabsListResult> {
    const query: Record<string, string> = {};
    if (params?.kind) query['kind'] = params.kind;
    if (params?.active !== undefined) query['active'] = String(params.active);
    if (params?.search?.trim()) query['search'] = params.search.trim();
    return firstValueFrom(this.api.get<LabsListResult>('/staff/labs', { params: query }));
  }

  async getLab(labId: string): Promise<LabResult> {
    return firstValueFrom(this.api.get<LabResult>(`/staff/labs/${labId}`));
  }

  async createLab(body: CreateLabBody, idempotencyKey: string): Promise<LabResult> {
    return firstValueFrom(
      this.api.post<LabResult>('/staff/labs', body, {
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    );
  }

  /** Reads a lab's map point from a pasted Google Maps link (or "lat, lng"); saves nothing. */
  async resolveMapLink(link: string): Promise<{ latitude: number; longitude: number }> {
    return firstValueFrom(
      this.api.post<{ kind: 'map_point'; latitude: number; longitude: number }>(
        '/staff/labs/map-link',
        { link },
      ),
    );
  }

  async updateLab(labId: string, body: UpdateLabBody): Promise<LabResult> {
    const sig = `PATCH:/staff/labs/${labId}:${JSON.stringify(body)}`;
    return this.postIdempotent(sig, (key) =>
      firstValueFrom(
        this.api.patch<LabResult>(`/staff/labs/${labId}`, body, {
          headers: { 'Idempotency-Key': key },
        }),
      ),
    );
  }

  async previewReportHeader(
    labId: string,
    file: File,
    overrides?: {
      report_display_name?: string;
      report_address_line?: string;
      report_accreditation_text?: string;
      report_trim_top_mm?: number;
      report_trim_bottom_mm?: number;
    },
  ): Promise<{ blob: Blob; minScalePct: number | null; pageCount: number | null }> {
    const formData = new FormData();
    if (overrides?.report_display_name !== undefined) {
      formData.append('report_display_name', overrides.report_display_name);
    }
    if (overrides?.report_address_line !== undefined) {
      formData.append('report_address_line', overrides.report_address_line);
    }
    if (overrides?.report_accreditation_text !== undefined) {
      formData.append('report_accreditation_text', overrides.report_accreditation_text);
    }
    if (overrides?.report_trim_top_mm !== undefined) {
      formData.append('report_trim_top_mm', String(overrides.report_trim_top_mm));
    }
    if (overrides?.report_trim_bottom_mm !== undefined) {
      formData.append('report_trim_bottom_mm', String(overrides.report_trim_bottom_mm));
    }
    formData.append('file', file);

    const res = await firstValueFrom(
      this.api.postBlobResponse(`/staff/labs/${labId}/report-header/preview`, formData),
    );
    const scaleRaw = res.headers.get('X-Letterhead-Min-Scale-Pct');
    const pagesRaw = res.headers.get('X-Letterhead-Page-Count');
    return {
      blob: res.body ?? new Blob([], { type: 'application/pdf' }),
      minScalePct: scaleRaw ? Number(scaleRaw) : null,
      pageCount: pagesRaw ? Number(pagesRaw) : null,
    };
  }

  async deactivateLab(labId: string, opts?: { confirm_open_orders?: boolean }): Promise<LabResult> {
    return this.postIdempotent(`POST:/staff/labs/${labId}/deactivate`, (key) =>
      firstValueFrom(
        this.api.post<LabResult>(
          `/staff/labs/${labId}/deactivate`,
          opts?.confirm_open_orders ? { confirm_open_orders: true } : {},
          {
            headers: { 'Idempotency-Key': key },
          },
        ),
      ),
    );
  }

  async reactivateLab(labId: string): Promise<LabResult> {
    return this.postIdempotent(`POST:/staff/labs/${labId}/reactivate`, (key) =>
      firstValueFrom(
        this.api.post<LabResult>(
          `/staff/labs/${labId}/reactivate`,
          {},
          {
            headers: { 'Idempotency-Key': key },
          },
        ),
      ),
    );
  }

  // Partner lab_admin endpoints

  async getMyLab(): Promise<LabResult> {
    return firstValueFrom(this.api.get<LabResult>('/staff/my-lab'));
  }

  async listMyLabMembers(params?: {
    role?: StaffRole;
    status?: 'active' | 'disabled';
  }): Promise<StaffMembersListResult> {
    const query: Record<string, string> = {};
    if (params?.role) query['role'] = params.role;
    if (params?.status) query['status'] = params.status;
    return firstValueFrom(
      this.api.get<StaffMembersListResult>('/staff/my-lab/members', { params: query }),
    );
  }

  async createMyLabMember(
    body: {
      email: string;
      initial_password: string;
      display_name: string;
      phone?: string | null;
      roles: Array<'lab_staff' | 'pathologist'>;
    },
    idempotencyKey: string,
  ): Promise<MyLabMemberCreatedResult> {
    return firstValueFrom(
      this.api.post<MyLabMemberCreatedResult>('/staff/my-lab/members', body, {
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    );
  }

  async grantMyLabRole(
    memberId: string,
    role: 'lab_staff' | 'pathologist',
  ): Promise<MyLabMemberUpdatedResult> {
    return this.postIdempotent(`POST:/staff/my-lab/members/${memberId}/roles:${role}`, (key) =>
      firstValueFrom(
        this.api.post<MyLabMemberUpdatedResult>(
          `/staff/my-lab/members/${memberId}/roles`,
          { role },
          { headers: { 'Idempotency-Key': key } },
        ),
      ),
    );
  }

  async revokeMyLabRole(
    memberId: string,
    role: 'lab_staff' | 'pathologist',
  ): Promise<MyLabMemberUpdatedResult> {
    return this.postIdempotent(`DELETE:/staff/my-lab/members/${memberId}/roles/${role}`, (key) =>
      firstValueFrom(
        this.api.delete<MyLabMemberUpdatedResult>(
          `/staff/my-lab/members/${memberId}/roles/${role}`,
          { headers: { 'Idempotency-Key': key } },
        ),
      ),
    );
  }

  async resetMyLabPassword(
    memberId: string,
    password: string,
    idempotencyKey: string,
  ): Promise<MyLabPasswordResetResult> {
    return firstValueFrom(
      this.api.post<MyLabPasswordResetResult>(
        `/staff/my-lab/members/${memberId}/password`,
        { password },
        { headers: { 'Idempotency-Key': idempotencyKey } },
      ),
    );
  }

  async deactivateMyLabMember(memberId: string): Promise<MyLabMemberUpdatedResult> {
    return this.postIdempotent(`POST:/staff/my-lab/members/${memberId}/deactivate`, (key) =>
      firstValueFrom(
        this.api.post<MyLabMemberUpdatedResult>(
          `/staff/my-lab/members/${memberId}/deactivate`,
          {},
          { headers: { 'Idempotency-Key': key } },
        ),
      ),
    );
  }

  async reactivateMyLabMember(memberId: string): Promise<MyLabMemberUpdatedResult> {
    return this.postIdempotent(`POST:/staff/my-lab/members/${memberId}/reactivate`, (key) =>
      firstValueFrom(
        this.api.post<MyLabMemberUpdatedResult>(
          `/staff/my-lab/members/${memberId}/reactivate`,
          {},
          { headers: { 'Idempotency-Key': key } },
        ),
      ),
    );
  }

  async updateMyLabWorkerCredentials(
    memberId: string,
    body: {
      display_name?: string;
      signature_title?: string | null;
      registration_no?: string | null;
    },
  ): Promise<MyLabMemberUpdatedResult> {
    return this.postIdempotent(
      `PATCH:/staff/my-lab/members/${memberId}/credentials:${JSON.stringify(body)}`,
      (key) =>
        firstValueFrom(
          this.api.patch<MyLabMemberUpdatedResult>(
            `/staff/my-lab/members/${memberId}/credentials`,
            body,
            { headers: { 'Idempotency-Key': key } },
          ),
        ),
    );
  }

  // ===== Round 3 Part A: Lab Prices (super_admin & partner lab_admin read-only) =====

  async listLabPrices(
    labId: string,
    params?: {
      search?: string;
      kind?: 'test' | 'package';
      status?: 'all' | 'priced' | 'missing' | 'paused';
      as_of?: string;
      exceeds_customer?: boolean;
    },
  ): Promise<LabPricesListResult> {
    const query: Record<string, string> = {};
    if (params?.search) query['search'] = params.search;
    if (params?.kind) query['kind'] = params.kind;
    if (params?.status) query['status'] = params.status;
    if (params?.as_of) query['as_of'] = params.as_of;
    if (params?.exceeds_customer !== undefined) {
      query['exceeds_customer'] = params.exceeds_customer ? 'true' : 'false';
    }
    return firstValueFrom(
      this.api.get<LabPricesListResult>(`/staff/labs/${labId}/prices`, { params: query }),
    );
  }

  async getLabPriceHistory(
    labId: string,
    catalogItemId: string,
    asOf?: string,
  ): Promise<LabPriceHistoryResult> {
    const params: Record<string, string> = {};
    if (asOf) params['as_of'] = asOf;
    return firstValueFrom(
      this.api.get<LabPriceHistoryResult>(`/staff/labs/${labId}/prices/${catalogItemId}/history`, {
        params,
      }),
    );
  }

  async setLabPrice(labId: string, body: LabPriceSetBody): Promise<LabPriceEntryResult> {
    const sig = `POST:/staff/labs/${labId}/prices:${JSON.stringify(body)}`;
    return this.postIdempotent(sig, (key) =>
      firstValueFrom(
        this.api.post<LabPriceEntryResult>(`/staff/labs/${labId}/prices`, body, {
          headers: { 'Idempotency-Key': key },
        }),
      ),
    );
  }

  async downloadLabPricesTemplate(labId: string): Promise<Blob> {
    return firstValueFrom(this.api.getBlob(`/staff/labs/${labId}/prices/template`));
  }

  async previewLabPricesImport(
    labId: string,
    file: File,
    defaultStartsOn?: string,
  ): Promise<LabPriceImportPreviewResult> {
    const formData = new FormData();
    formData.append('file', file);
    const params: Record<string, string> = {};
    if (defaultStartsOn) params['default_starts_on'] = defaultStartsOn;
    return firstValueFrom(
      this.api.post<LabPriceImportPreviewResult>(
        `/staff/labs/${labId}/prices/import-preview`,
        formData,
        { params },
      ),
    );
  }

  async applyLabPricesImport(labId: string, importId: string): Promise<LabPriceImportApplyResult> {
    return this.postIdempotent(
      `POST:/staff/labs/${labId}/prices/imports/${importId}/apply`,
      (key) =>
        firstValueFrom(
          this.api.post<LabPriceImportApplyResult>(
            `/staff/labs/${labId}/prices/imports/${importId}/apply`,
            {},
            { headers: { 'Idempotency-Key': key } },
          ),
        ),
    );
  }

  async listMyLabPrices(params?: {
    search?: string;
    kind?: 'test' | 'package';
    status?: 'all' | 'priced' | 'missing' | 'paused';
    as_of?: string;
  }): Promise<MyLabPricesListResult> {
    const query: Record<string, string> = {};
    if (params?.search) query['search'] = params.search;
    if (params?.kind) query['kind'] = params.kind;
    if (params?.status) query['status'] = params.status;
    if (params?.as_of) query['as_of'] = params.as_of;
    return firstValueFrom(
      this.api.get<MyLabPricesListResult>('/staff/my-lab/prices', { params: query }),
    );
  }

  async getMyLabPriceHistory(
    catalogItemId: string,
    asOf?: string,
  ): Promise<MyLabPriceHistoryResult> {
    const params: Record<string, string> = {};
    if (asOf) params['as_of'] = asOf;
    return firstValueFrom(
      this.api.get<MyLabPriceHistoryResult>(`/staff/my-lab/prices/${catalogItemId}/history`, {
        params,
      }),
    );
  }

  async getLabResultModeHistory(
    labId: string,
    catalogItemId: string,
    asOf?: string,
  ): Promise<LabResultModeHistoryResult> {
    const params: Record<string, string> = {};
    if (asOf) params['as_of'] = asOf;
    return firstValueFrom(
      this.api.get<LabResultModeHistoryResult>(
        `/staff/labs/${labId}/result-modes/${catalogItemId}/history`,
        { params },
      ),
    );
  }

  async setLabResultMode(
    labId: string,
    body: LabResultModeSetBody,
  ): Promise<LabResultModeEntryResult> {
    const sig = `POST:/staff/labs/${labId}/result-modes:${JSON.stringify(body)}`;
    return this.postIdempotent(sig, (key) =>
      firstValueFrom(
        this.api.post<LabResultModeEntryResult>(`/staff/labs/${labId}/result-modes`, body, {
          headers: { 'Idempotency-Key': key },
        }),
      ),
    );
  }

  async getMyLabResultModeHistory(
    catalogItemId: string,
    asOf?: string,
  ): Promise<MyLabResultModeHistoryResult> {
    const params: Record<string, string> = {};
    if (asOf) params['as_of'] = asOf;
    return firstValueFrom(
      this.api.get<MyLabResultModeHistoryResult>(
        `/staff/my-lab/result-modes/${catalogItemId}/history`,
        { params },
      ),
    );
  }

  async listMissingPrices(params?: {
    labId?: string;
    limit?: number;
  }): Promise<LabMissingPricesResult> {
    const query: Record<string, string | number> = {};
    if (params?.labId) query['lab_id'] = params.labId;
    if (params?.limit !== undefined) query['limit'] = params.limit;
    return firstValueFrom(
      this.api.get<LabMissingPricesResult>('/staff/labs/missing-prices', { params: query }),
    );
  }
}
