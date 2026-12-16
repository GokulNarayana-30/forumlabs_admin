import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../../core/api/api-client.service';
import type { AddReportResult, ReportDocumentLink } from '../../reports/services/reports.service';
import type { SampleRejectionReasonCode } from '../../samples/samples.service';

export type PartnerSampleStage = 'expected' | 'received';

export interface PartnerSampleItem {
  tube_id: string;
  tube_code: string;
  bottle_barcode: string | null;
  tube_status: 'generated' | 'scanned_at_collection' | 'handed_over' | 'received';
  can_receive: boolean;
  can_reject: boolean;
  attempt: number;
  order_id: string;
  booking_ref: string;
  order_status: string;
  patient_row_id: string;
  patient_code: string;
  patient_name: string;
  patient_age: string;
  patient_gender: string | null;
  test_name: string;
  patient_tests: string[];
  report_id: string | null;
  report_version: number | null;
  report_status: 'none' | 'draft' | 'released';
  all_module_tests?: boolean;
  can_upload_report: boolean;
  collected_at: string | null;
  received_at: string | null;
}

export interface PartnerSamplesListResult {
  kind: 'partner_samples';
  stage: PartnerSampleStage;
  items: PartnerSampleItem[];
  next_cursor: string | null;
}

export interface RedactedPartnerTube {
  id: string;
  tube_code: string;
  bottle_barcode: string | null;
  order_id: string;
  attempt: number;
  patient_row_id: string;
  test_ordinal: number;
  status: string;
  created_at: string;
  booking_ref: string;
  patient_label: string;
  test_name: string;
  collected_at: string | null;
}

export interface PartnerSampleReceiveResult {
  kind: 'tube_received';
  tube: RedactedPartnerTube;
}

export interface PartnerSampleRejectResult {
  kind: 'tube_rejected';
  tube: RedactedPartnerTube;
}

@Injectable({
  providedIn: 'root',
})
export class PartnerSamplesService {
  private readonly api = inject(ApiClient);

  async listSamples(query: {
    stage: PartnerSampleStage;
    search?: string;
    limit?: number;
    cursor?: string;
  }): Promise<PartnerSamplesListResult> {
    const params: Record<string, string | number> = { stage: query.stage };
    if (query.search?.trim()) params['search'] = query.search.trim();
    if (query.limit !== undefined) params['limit'] = query.limit;
    if (query.cursor) params['cursor'] = query.cursor;
    return firstValueFrom(
      this.api.get<PartnerSamplesListResult>('/staff/my-lab/samples', { params }),
    );
  }

  async receiveSample(tubeCode: string, reason: string): Promise<PartnerSampleReceiveResult> {
    return firstValueFrom(
      this.api.post<PartnerSampleReceiveResult>(
        `/staff/my-lab/samples/${encodeURIComponent(tubeCode)}/receive`,
        { reason },
        {
          headers: {
            'Idempotency-Key': crypto.randomUUID(),
          },
        },
      ),
    );
  }

  async rejectSample(
    tubeCode: string,
    reasonCode: SampleRejectionReasonCode,
  ): Promise<PartnerSampleRejectResult> {
    return firstValueFrom(
      this.api.post<PartnerSampleRejectResult>(
        `/staff/my-lab/samples/${encodeURIComponent(tubeCode)}/reject`,
        { reason_code: reasonCode },
        {
          headers: {
            'Idempotency-Key': crypto.randomUUID(),
          },
        },
      ),
    );
  }

  async uploadReport(input: {
    orderId: string;
    patientId: string;
    regNo?: string;
    file: File;
  }): Promise<AddReportResult> {
    const formData = new FormData();
    formData.append('patient_id', input.patientId);
    if (input.regNo?.trim()) {
      formData.append('reg_no', input.regNo.trim());
    }
    formData.append('file', input.file);
    return firstValueFrom(
      this.api.post<AddReportResult>(
        `/staff/my-lab/orders/${encodeURIComponent(input.orderId)}/reports/upload`,
        formData,
      ),
    );
  }

  async previewReport(reportId: string, version: number): Promise<ReportDocumentLink> {
    return firstValueFrom(
      this.api.post<ReportDocumentLink>(
        `/staff/my-lab/reports/${encodeURIComponent(reportId)}/versions/${version}/preview-link`,
        {},
      ),
    );
  }
}
