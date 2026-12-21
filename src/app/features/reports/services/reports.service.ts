import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../../core/api/api-client.service';
import { MessageDelivery } from './message-delivery';

export interface StaffReportQueueItem {
  order_id: string;
  booking_ref: string;
  status: string;
  patient_id: string;
  patient_name: string;
  patient_code: string;
  test_names: string[];
  /** The barcodes on this patient's bottles, so the lab matches a bottle to a report. */
  bottle_barcodes?: string[];
  slot_date?: string;
  report_id?: string;
  version?: number;
  reg_no?: string;
  source?: string;
  signed_by_user_ids?: string[];
  not_included_test_names?: string[];
  uploaded_by_user_id?: string | null;
  uploaded_at?: string;
  created_at?: string;
  has_letterhead?: boolean;
  letterhead_min_scale_pct?: number | null;
  assigned_lab?: {
    id: string;
    code: string;
    name: string;
    kind: 'own' | 'partner';
  };
  /** Released and withdrawn versions: what became of the notices about them. Missing on an older server. */
  deliveries?: MessageDelivery[];
  /** Withdrawn versions: what became of the notice that told the customer. Absent from an older server. */
  withdrawal_deliveries?: MessageDelivery[];
}

export type ReportStage = 'intake' | 'approval' | 'released' | 'withdrawn';

/** One page of a list. `total` counts the whole list for this search, not only the rows sent. */
export interface StaffReportQueuePage {
  items: StaffReportQueueItem[];
  total: number;
  next_cursor: string | null;
}

/** What the report number stands for: on our own lab's reports it is the signing doctor's registration. */
export function reportNumberText(
  item: Pick<StaffReportQueueItem, 'reg_no' | 'source'> | null | undefined,
): string {
  if (!item?.reg_no) return '-';
  return item.source === 'lab' ? `Doctor reg. ${item.reg_no}` : item.reg_no;
}

export interface LabLinkProblem {
  order_id: string;
  booking_ref: string;
  patient_code: string;
  failure: string;
  unknown_tests: string[];
  failures: number;
  last_tried_at: string;
}

export interface LabLinkStatus {
  kind: 'lab_link';
  enabled: boolean;
  problems: LabLinkProblem[];
}

export interface ReportDocumentLink {
  source: string;
  expires_at: string;
  version: number;
  original_source?: string;
  letterhead_min_scale_pct?: number | null;
  requires_match_confirmation?: boolean;
}

export type CanonicalWithdrawReasonCode =
  'wrong_patient' | 'wrong_report' | 'corrected_report_follows' | 'other';

/** Shown when the lab rejected a sample of the person while the file was being added (reason `sample_changed`). */
export const SAMPLE_CHANGED_TEXT =
  'The lab rejected a sample of this person while the file was being added, so nothing was saved. Refresh the list first.';

export interface AddReportResult {
  kind:
    | 'report_added'
    | 'report_unchanged'
    | 'patient_not_on_order'
    | 'report_not_allowed'
    | 'report_file_rejected'
    | 'report_link_rejected';
  report_id?: string;
  version?: number;
  status?: string;
  reason?: string;
}

export interface StaffReportReleased {
  kind: 'report_released';
  report_id: string;
  version: number;
  order_status: string;
  /** Paid tests that no released report covers yet: the booking stays open for them. */
  tests_without_report?: string[];
}

/** A booking that stays open because a released report leaves out a paid test. */
export interface LeftOutItem {
  order_id: string;
  booking_ref: string;
  status: string;
  slot_date: string;
  /** Everyone on the booking has a report, so it can be finished without these tests. */
  can_finish: boolean;
  patients: LeftOutPatient[];
}

export interface LeftOutPatient {
  patient_id: string;
  name: string;
  patient_code: string;
  tests: { key: string; name: string }[];
}

export type FinishWithoutTestsReason = 'refunded' | 'not_done' | 'result_given_another_way';

export interface FinishWithoutTestsResult {
  kind: 'booking_finished' | 'finish_refused';
  reason?: 'nothing_open' | 'person_without_report' | 'tests_changed';
}

export interface StaffReportWithdrawn {
  kind: 'report_withdrawn';
  report_id: string;
  versions: number[];
  order_status: string;
}

export interface StaffReportRefused {
  kind: 'release_refused' | 'withdraw_refused';
  reason: string;
}

@Injectable({
  providedIn: 'root',
})
export class ReportsService {
  private readonly api = inject(ApiClient);

  async getQueuePage(
    stage: ReportStage,
    query: { search?: string; cursor?: string } = {},
  ): Promise<StaffReportQueuePage> {
    const params: Record<string, string> = { stage };
    if (query.search) params['search'] = query.search;
    if (query.cursor) params['cursor'] = query.cursor;
    return firstValueFrom(
      this.api.get<StaffReportQueuePage>('/staff/reports/queue/page', { params }),
    );
  }

  async getLeftOut(): Promise<LeftOutItem[]> {
    return firstValueFrom(this.api.get<LeftOutItem[]>('/staff/reports/left-out'));
  }

  async finishWithoutTests(
    item: LeftOutItem,
    reason: FinishWithoutTestsReason,
  ): Promise<FinishWithoutTestsResult> {
    const keys = item.patients.flatMap((patient) => patient.tests.map((test) => test.key));
    return firstValueFrom(
      this.api.post<FinishWithoutTestsResult>(
        `/staff/orders/${item.order_id}/finish-without-tests`,
        { reason_code: reason, test_keys: [...new Set(keys)] },
        { idempotent: true },
      ),
    );
  }

  async getLabLink(): Promise<LabLinkStatus> {
    return firstValueFrom(this.api.get<LabLinkStatus>('/staff/lab-link'));
  }

  async getOrder(orderId: string): Promise<any> {
    return firstValueFrom(this.api.get<any>(`/staff/orders/${orderId}`));
  }

  async uploadReport(
    orderId: string,
    patientId: string,
    regNo: string,
    file: File,
  ): Promise<AddReportResult> {
    const formData = new FormData();
    formData.append('patient_id', patientId);
    formData.append('reg_no', regNo);
    formData.append('file', file);

    return firstValueFrom(
      this.api.post<AddReportResult>(`/staff/orders/${orderId}/reports/upload`, formData),
    );
  }

  async linkReport(
    orderId: string,
    patientId: string,
    regNo: string,
    link: string,
  ): Promise<AddReportResult> {
    return firstValueFrom(
      this.api.post<AddReportResult>(`/staff/orders/${orderId}/reports/link`, {
        patient_id: patientId,
        reg_no: regNo,
        link,
      }),
    );
  }

  async getPreviewLink(reportId: string, version: number): Promise<ReportDocumentLink> {
    return firstValueFrom(
      this.api.post<ReportDocumentLink>(
        `/staff/reports/${reportId}/versions/${version}/preview-link`,
      ),
    );
  }

  async releaseReport(
    reportId: string,
    version: number,
    options?: { match_confirmed?: boolean },
  ): Promise<StaffReportReleased | StaffReportRefused> {
    const body = options?.match_confirmed === true ? { match_confirmed: true } : {};
    return firstValueFrom(
      this.api.post<StaffReportReleased | StaffReportRefused>(
        `/staff/reports/${reportId}/versions/${version}/release`,
        body,
        { idempotent: true },
      ),
    );
  }

  async withdrawReport(
    reportId: string,
    reasonCode: CanonicalWithdrawReasonCode,
    version?: number,
  ): Promise<StaffReportWithdrawn | StaffReportRefused> {
    return firstValueFrom(
      this.api.post<StaffReportWithdrawn | StaffReportRefused>(
        `/staff/reports/${reportId}/withdraw`,
        { reason_code: reasonCode, version },
        { idempotent: true },
      ),
    );
  }
}
