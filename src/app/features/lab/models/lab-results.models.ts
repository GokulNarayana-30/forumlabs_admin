import type { LabResultFlag } from '../domain/lab-domain';
import type { LabParameter } from './lab-setup.models';

export type WorklistStatus = 'pending' | 'in_progress' | 'ready_for_verify' | 'signed';
export type WorklistFilterStatus = 'all' | 'awaiting' | WorklistStatus;

export interface LabWorklistEntry {
  order_id: string;
  booking_ref: string;
  order_status: string;
  order_created_at: string;
  patient_row_id: string;
  patient_code: string;
  patient_name: string;
  gender: string;
  date_of_birth?: string | null;
  /** An older API sends it to partner labs only. */
  patient_age?: string;
  age_days: number;
  current_attempt: number;
  collected_at: string | null;
  tube_codes: string[];
  test_names: string[];
  not_set_up_test_names: string[];
  bench_test_count: number;
  entered_test_count: number;
  signed_test_count: number;
  not_set_up_count: number;
  missing_item_count: number;
  has_critical: boolean;
  has_abnormal: boolean;
  is_correcting_released_report: boolean;
  worklist_status: WorklistStatus;
}

export interface LabHomeCounts {
  samples_to_receive: number;
  awaiting_results: number;
  awaiting_sign_off: number;
  critical_results: number;
  reports_not_created: number;
}

export interface LabHomeResponse {
  kind: 'lab_home';
  date: string;
  counts: LabHomeCounts;
  latest_patients: LabWorklistEntry[];
}

export interface LabWorksheetResult {
  id: string;
  parameter_id: string;
  value_text: string;
  value_numeric: number | null;
  unit: string | null;
  flag: LabResultFlag | null;
  reference_text: string | null;
  comment: string | null;
  source: 'manual' | 'calculated';
  entered_by: string | null;
  entered_by_name: string | null;
  entered_at: string;
}

export interface LabWorksheetSampleTube {
  id: string;
  tube_code: string;
  bottle_barcode: string | null;
  status: string;
  test_ordinal: number;
}

export interface LabWorkItemCorrection {
  id: string;
  work_item_revision: number;
  reason: string;
  reopened_by_name: string | null;
  reopened_at: string;
  previous_signed_by_name: string;
  previous_signed_at: string;
}

export interface LabWorksheetTest {
  work_item_id: string | null;
  revision: number;
  catalog_item_id: string;
  test_code: string | null;
  test_name: string;
  department: string | null;
  sample_type: string | null;
  container_type: string | null;
  interpretation: string | null;
  order_line_id: string;
  order_line_position: number;
  package_name: string | null;
  sample_tube: LabWorksheetSampleTube | null;
  status: 'pending' | 'entered' | 'signed';
  not_set_up: boolean;
  signed_by: string | null;
  signed_at: string | null;
  signed_by_name: string | null;
  signed_by_title: string | null;
  signed_by_registration_no: string | null;
  signed_report_id: string | null;
  signed_report_version: number | null;
  corrections: LabWorkItemCorrection[];
  /** The active parameters, and any switched-off one that still has a saved result (it is printed). */
  parameters: LabParameter[];
  results: LabWorksheetResult[];
  /** Unsigned results that no longer match the setup of the test. An older API does not send it. */
  outdated_parameter_codes?: string[];
}

export interface LabMissingItemLine {
  order_line_id: string;
  position: number;
  item_name: string;
  sample_tube_id: string | null;
  tube_code: string | null;
  tube_status: string | null;
}

export interface LabUncoveredOrderLine {
  order_line_id: string;
  position: number;
  item_name: string;
}

export interface LabPriorAttemptItem {
  work_item_id: string;
  catalog_item_id: string;
  test_code: string | null;
  test_name: string;
  tube_code: string;
  status: 'pending' | 'entered' | 'signed';
  results: LabWorksheetResult[];
}

export interface LabPriorAttemptGroup {
  attempt: number;
  collected_at: string | null;
  items: LabPriorAttemptItem[];
}

export interface LabWorksheetOtherPatient {
  patient_row_id: string;
  first_name: string;
  name: string;
  patient_code: string;
  gender: string;
}

export interface LabLatestReportRef {
  report_id: string | null;
  version: number;
  status: 'draft' | 'released' | 'withdrawn';
  source: string;
  lab_attempt: number | null;
}

export interface LabCallerSignStatus {
  is_explicit_pathologist: boolean;
  has_complete_credentials: boolean;
}

export interface LabUnsupportedPdfField {
  field: string;
  message: string;
  is_patient_name: boolean;
}

export interface LabWorksheet {
  order_id: string;
  booking_ref: string;
  order_status: string;
  order_created_at: string;
  current_attempt: number;
  collected_at: string | null;
  patient: {
    patient_row_id: string;
    first_name: string;
    name: string;
    patient_code: string;
    gender: string;
    date_of_birth?: string | null;
    patient_age?: string;
    age_days: number;
  };
  other_patients?: LabWorksheetOtherPatient[];
  has_released_report: boolean;
  is_correcting_released_report: boolean;
  all_bench_tests_signed: boolean;
  has_signed_missing_report: boolean;
  unapproved_parameter_codes: string[];
  unsupported_pdf_fields: LabUnsupportedPdfField[];
  latest_lab_report: LabLatestReportRef | null;
  caller_sign_status: LabCallerSignStatus;
  missing_item_lines: LabMissingItemLine[];
  uncovered_order_lines: LabUncoveredOrderLine[];
  tests: LabWorksheetTest[];
  prior_attempts: LabPriorAttemptGroup[];
}

export type VerifyQueueStatus =
  'ready_for_verify' | 'partially_signed' | 'signed_missing_report' | 'draft_ready';

export type VerifyQueueFilterStatus = 'all' | 'awaiting_sign_off' | VerifyQueueStatus | 'reopened';

export interface LabVerifyQueueEntry {
  order_id: string;
  booking_ref: string;
  order_status: string;
  order_created_at: string;
  patient_row_id: string;
  patient_code: string;
  patient_name: string;
  gender: string;
  date_of_birth?: string | null;
  /** An older API sends it to partner labs only. */
  patient_age?: string;
  age_days: number;
  current_attempt: number;
  collected_at: string | null;
  tube_codes: string[];
  test_names: string[];
  not_set_up_test_names: string[];
  bench_test_count: number;
  entered_test_count: number;
  signed_test_count: number;
  not_set_up_count: number;
  critical_count: number;
  abnormal_count: number;
  not_assessed_count: number;
  has_critical: boolean;
  has_abnormal: boolean;
  unapproved_parameter_codes: string[];
  has_own_entered_conflict: boolean;
  is_correcting_released_report: boolean;
  has_signed_missing_report: boolean;
  latest_lab_report: LabLatestReportRef | null;
  queue_status: VerifyQueueStatus;
}

export interface SignLabResultsRequest {
  items: Array<{
    work_item_id: string;
    expected_revision: number;
  }>;
  acknowledge_missing?: boolean;
}

export interface LabSignResultsResponse {
  kind: 'lab_results_signed';
  signed_work_item_ids: string[];
  report_created: boolean;
  report: {
    report_id: string;
    version: number;
    status: 'draft' | 'released';
  } | null;
  report_error: {
    code: string;
    message: string;
  } | null;
  worksheet: LabWorksheet;
}

export interface LabReportDraftResponse {
  kind: 'lab_report_draft_result';
  report_created: boolean;
  report: {
    report_id: string;
    version: number;
    status: 'draft' | 'released';
  };
  worksheet: LabWorksheet;
}

export interface ReopenWorkItemRequest {
  expected_revision: number;
  reason: string;
}

export interface LabReopenWorkItemResponse {
  kind: 'lab_work_item_reopened';
  work_item_id: string;
  new_revision: number;
  withdrawn_draft_versions: number[];
  worksheet: LabWorksheet;
}

export interface SaveLabResultsRequest {
  items: Array<{
    catalog_item_id: string;
    expected_revision: number;
    entries: Array<{
      parameter_id: string;
      value_text: string | null;
      comment?: string | null;
    }>;
  }>;
}
