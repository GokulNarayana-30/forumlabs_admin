import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';
import { ApiClient } from '../../../core/api/api-client.service';
import { StaffStateService } from '../../../core/state/staff-state.service';
import type {
  ApproveRangesRequest,
  ApproveTestRangesRequest,
  CreateParameterRequest,
  LabParameter,
  LabSetupStatus,
  LabTestDetail,
  LabTestListItem,
  LabTestProfile,
  ReplaceRangesRequest,
  UpdateParameterRequest,
  UpdateTestProfileRequest,
} from '../models/lab-setup.models';

export interface ListLabTestsFilters {
  search?: string;
  status?: 'all' | LabSetupStatus;
  department?: string;
  active?: 'active' | 'inactive' | 'all';
}

@Injectable({ providedIn: 'root' })
export class LabSetupService {
  private readonly api = inject(ApiClient);
  private readonly staffState = inject(StaffStateService, { optional: true });

  private readonlyBasePath(): string {
    return this.staffState?.isPartnerLab?.() ? '/staff/my-lab/lab' : '/staff/lab';
  }

  listTests(filters: ListLabTestsFilters = {}): Observable<{
    kind: 'lab_tests';
    tests: LabTestListItem[];
  }> {
    const params: Record<string, string> = {};
    if (filters.search?.trim()) params['search'] = filters.search.trim();
    if (filters.status && filters.status !== 'all') params['status'] = filters.status;
    if (filters.department?.trim()) params['department'] = filters.department.trim();
    if (filters.active) params['active'] = filters.active;
    return this.api.get<{ kind: 'lab_tests'; tests: LabTestListItem[] }>(
      `${this.readonlyBasePath()}/tests`,
      { params },
    );
  }

  getTestSetup(catalogItemId: string): Observable<{
    kind: 'lab_test_setup';
    test: LabTestDetail;
  }> {
    return this.api.get<{ kind: 'lab_test_setup'; test: LabTestDetail }>(
      `${this.readonlyBasePath()}/tests/${encodeURIComponent(catalogItemId)}`,
    );
  }

  updateTestProfile(
    catalogItemId: string,
    body: UpdateTestProfileRequest,
  ): Observable<{
    kind: 'lab_test_profile_updated';
    catalog_item_id: string;
    profile: LabTestProfile;
  }> {
    return this.api.patch<{
      kind: 'lab_test_profile_updated';
      catalog_item_id: string;
      profile: LabTestProfile;
    }>(`/staff/lab/tests/${encodeURIComponent(catalogItemId)}/profile`, body, {
      idempotent: true,
    });
  }

  createParameter(
    catalogItemId: string,
    body: CreateParameterRequest,
  ): Observable<{ kind: 'lab_parameter_created'; parameter: LabParameter }> {
    return this.api.post<{ kind: 'lab_parameter_created'; parameter: LabParameter }>(
      `/staff/lab/tests/${encodeURIComponent(catalogItemId)}/parameters`,
      body,
      { idempotent: true },
    );
  }

  updateParameter(
    parameterId: string,
    body: UpdateParameterRequest,
  ): Observable<{ kind: 'lab_parameter_updated'; parameter: LabParameter }> {
    return this.api.patch<{ kind: 'lab_parameter_updated'; parameter: LabParameter }>(
      `/staff/lab/parameters/${encodeURIComponent(parameterId)}`,
      body,
      { idempotent: true },
    );
  }

  replaceParameterRanges(
    parameterId: string,
    body: ReplaceRangesRequest,
  ): Observable<{ kind: 'lab_ranges_updated'; parameter: LabParameter }> {
    return this.api.put<{ kind: 'lab_ranges_updated'; parameter: LabParameter }>(
      `/staff/lab/parameters/${encodeURIComponent(parameterId)}/ranges`,
      body,
      { idempotent: true },
    );
  }

  approveParameterRanges(
    parameterId: string,
    body: ApproveRangesRequest,
  ): Observable<{ kind: 'lab_ranges_approved'; parameter: LabParameter }> {
    return this.api.post<{ kind: 'lab_ranges_approved'; parameter: LabParameter }>(
      `/staff/lab/parameters/${encodeURIComponent(parameterId)}/ranges/approve`,
      body,
      { idempotent: true },
    );
  }

  /** All or nothing: the server approves none of them if one changed since it was read. */
  approveTestRanges(
    catalogItemId: string,
    body: ApproveTestRangesRequest,
  ): Observable<{ kind: 'lab_test_ranges_approved'; parameters: LabParameter[] }> {
    return this.api.post<{ kind: 'lab_test_ranges_approved'; parameters: LabParameter[] }>(
      `/staff/lab/tests/${encodeURIComponent(catalogItemId)}/ranges/approve`,
      body,
      { idempotent: true },
    );
  }
}
