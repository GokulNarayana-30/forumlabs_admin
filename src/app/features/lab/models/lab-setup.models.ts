import type { LabParameterDataType, LabRangeGender } from '../domain/lab-domain';

export type LabSetupStatus = 'not_set_up' | 'needs_review' | 'no_ranges' | 'all_approved';

export interface LabTestListItem {
  catalog_item_id: string;
  code: string | null;
  name: string;
  sample_type: string | null;
  active: boolean;
  department: string | null;
  container_type: string | null;
  parameter_count: number;
  approved_parameter_count: number;
  unverified_parameter_count: number;
  range_count: number;
  setup_status: LabSetupStatus;
}

export interface LabReferenceRange {
  id: string;
  gender: LabRangeGender;
  min_age_days: number;
  max_age_days: number;
  low_value: number | null;
  high_value: number | null;
  critical_low: number | null;
  critical_high: number | null;
  text_range: string | null;
}

export interface LabParameter {
  id: string;
  catalog_item_id: string;
  code: string;
  name: string;
  unit: string | null;
  data_type: LabParameterDataType;
  select_options: string | null;
  method: string | null;
  section: string | null;
  formula: string | null;
  sort_order: number;
  reference_source: string | null;
  ranges_status: 'unverified' | 'approved';
  ranges_revision: number;
  ranges_edited_at: string | null;
  ranges_approved_at: string | null;
  ranges_approved_by_name: string | null;
  ranges_approved_revision: number | null;
  ranges_signature: string;
  active: boolean;
  ranges: LabReferenceRange[];
}

export interface LabTestProfile {
  department: string | null;
  interpretation: string | null;
  container_type: string | null;
  updated_at: string | null;
}

export interface LabTestDetail {
  catalog_item_id: string;
  code: string | null;
  name: string;
  sample_type: string | null;
  active: boolean;
  profile: LabTestProfile;
  parameters: LabParameter[];
}

export interface UpdateTestProfileRequest {
  department?: string | null;
  interpretation?: string | null;
  container_type?: string | null;
}

export interface CreateParameterRequest {
  code: string;
  name: string;
  unit?: string | null;
  data_type?: LabParameterDataType;
  select_options?: string | null;
  method?: string | null;
  section?: string | null;
  formula?: string | null;
  sort_order?: number;
  reference_source?: string | null;
}

export interface UpdateParameterRequest {
  expected_revision: number;
  name?: string;
  unit?: string | null;
  data_type?: LabParameterDataType;
  select_options?: string | null;
  method?: string | null;
  section?: string | null;
  formula?: string | null;
  sort_order?: number;
  reference_source?: string | null;
  active?: boolean;
}

export interface ReplaceRangesRequest {
  expected_revision: number;
  base_signature?: string;
  reference_source?: string | null;
  ranges: Array<{
    gender: LabRangeGender;
    min_age_days: number;
    max_age_days: number;
    low_value: number | null;
    high_value: number | null;
    critical_low?: number | null;
    critical_high?: number | null;
    text_range: string | null;
  }>;
}

export interface ApproveRangesRequest {
  expected_revision: number;
  base_signature?: string;
}

export interface ApproveTestRangesRequest {
  parameters: { parameter_id: string; expected_revision: number; base_signature: string }[];
}
