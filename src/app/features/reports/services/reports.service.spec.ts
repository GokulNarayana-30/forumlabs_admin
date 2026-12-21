import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ApiClient } from '../../../core/api/api-client.service';
import { ReportsService, StaffReportQueueItem } from './reports.service';

describe('ReportsService', () => {
  let service: ReportsService;
  let mockApiClient: {
    get: ReturnType<typeof vi.fn>;
    post: ReturnType<typeof vi.fn>;
  };

  const mockIntakeQueue: StaffReportQueueItem[] = [
    {
      order_id: 'ord-1',
      booking_ref: 'BK-1001',
      status: 'received_by_lab',
      patient_id: 'pat-1',
      patient_name: 'Aarav Sharma',
      patient_code: 'P01',
      test_names: ['Complete Blood Count', 'Lipid Profile'],
      slot_date: '2026-10-19',
    },
  ];

  const mockApprovalQueue: StaffReportQueueItem[] = [
    {
      order_id: 'ord-2',
      booking_ref: 'BK-1002',
      status: 'processing',
      patient_id: 'pat-2',
      patient_name: 'Priya Patel',
      patient_code: 'P02',
      test_names: ['HbA1c'],
      report_id: 'rep-2',
      version: 1,
      reg_no: 'REG-2026-001',
      uploaded_by_user_id: 'usr-lab-1',
      uploaded_at: '2026-10-19T10:00:00Z',
    },
  ];

  beforeEach(() => {
    mockApiClient = {
      get: vi.fn(),
      post: vi.fn(),
    };

    TestBed.configureTestingModule({
      providers: [ReportsService, { provide: ApiClient, useValue: mockApiClient }],
    });

    service = TestBed.inject(ReportsService);
  });

  it('reads the lab link status', async () => {
    const status = { kind: 'lab_link', enabled: true, problems: [] };
    mockApiClient.get.mockReturnValue(of(status));
    await expect(service.getLabLink()).resolves.toEqual(status);
    expect(mockApiClient.get).toHaveBeenCalledWith('/staff/lab-link');
  });

  it('getQueuePage asks for one page of one list, with the search and the place when there are any', async () => {
    const page = { items: mockIntakeQueue, total: 140, next_cursor: 'next' };
    mockApiClient.get.mockReturnValue(of(page));

    await expect(service.getQueuePage('intake')).resolves.toEqual(page);
    expect(mockApiClient.get).toHaveBeenLastCalledWith('/staff/reports/queue/page', {
      params: { stage: 'intake' },
    });
    await service.getQueuePage('released', { search: 'asha', cursor: 'next' });
    expect(mockApiClient.get).toHaveBeenLastCalledWith('/staff/reports/queue/page', {
      params: { stage: 'released', search: 'asha', cursor: 'next' },
    });
  });

  it('getOrder calls GET /staff/orders/:order_id', async () => {
    const mockOrder = { order_id: 'ord-1', booking_ref: 'BK-1001' };
    mockApiClient.get.mockReturnValue(of(mockOrder));

    const res = await service.getOrder('ord-1');
    expect(mockApiClient.get).toHaveBeenCalledWith('/staff/orders/ord-1');
    expect(res).toEqual(mockOrder);
  });

  it('uploadReport sends FormData to POST /staff/orders/:order_id/reports/upload', async () => {
    const mockFile = new File(['%PDF-1.4 dummy'], 'report.pdf', { type: 'application/pdf' });
    const mockResponse = { kind: 'report_added', report_id: 'rep-1', version: 1, status: 'draft' };
    mockApiClient.post.mockReturnValue(of(mockResponse));

    const res = await service.uploadReport('ord-1', 'pat-1', 'REG-123', mockFile);
    expect(mockApiClient.post).toHaveBeenCalledWith(
      '/staff/orders/ord-1/reports/upload',
      expect.any(FormData),
    );
    expect(res).toEqual(mockResponse);
  });

  it('linkReport sends JSON to POST /staff/orders/:order_id/reports/link', async () => {
    const mockResponse = { kind: 'report_added', report_id: 'rep-1', version: 1, status: 'draft' };
    mockApiClient.post.mockReturnValue(of(mockResponse));

    const res = await service.linkReport(
      'ord-1',
      'pat-1',
      'REG-123',
      'https://labsmart.example.com/r/123',
    );
    expect(mockApiClient.post).toHaveBeenCalledWith('/staff/orders/ord-1/reports/link', {
      patient_id: 'pat-1',
      reg_no: 'REG-123',
      link: 'https://labsmart.example.com/r/123',
    });
    expect(res).toEqual(mockResponse);
  });

  it('getPreviewLink calls POST /staff/reports/:report_id/versions/:version/preview-link', async () => {
    const mockLink = {
      source: 'https://storage.example.com/signed-url',
      expires_at: '2026-10-19T11:00:00Z',
      version: 1,
    };
    mockApiClient.post.mockReturnValue(of(mockLink));

    const res = await service.getPreviewLink('rep-2', 1);
    expect(mockApiClient.post).toHaveBeenCalledWith('/staff/reports/rep-2/versions/1/preview-link');
    expect(res).toEqual(mockLink);
  });

  it('releaseReport calls POST /staff/reports/:report_id/versions/:version/release with idempotency', async () => {
    const mockResponse = {
      kind: 'report_released',
      report_id: 'rep-2',
      version: 1,
      order_status: 'report_ready',
    };
    mockApiClient.post.mockReturnValue(of(mockResponse));

    const res = await service.releaseReport('rep-2', 1);
    expect(mockApiClient.post).toHaveBeenCalledWith(
      '/staff/reports/rep-2/versions/1/release',
      {},
      { idempotent: true },
    );
    expect(res).toEqual(mockResponse);
  });

  it('withdrawReport calls POST /staff/reports/:report_id/withdraw with idempotency and canonical reason', async () => {
    const mockResponse = {
      kind: 'report_withdrawn',
      report_id: 'rep-2',
      versions: [1],
      order_status: 'processing',
    };
    mockApiClient.post.mockReturnValue(of(mockResponse));

    const res = await service.withdrawReport('rep-2', 'wrong_patient', 1);
    expect(mockApiClient.post).toHaveBeenCalledWith(
      '/staff/reports/rep-2/withdraw',
      { reason_code: 'wrong_patient', version: 1 },
      { idempotent: true },
    );
    expect(res).toEqual(mockResponse);
  });

  it('getLeftOut calls GET /staff/reports/left-out', async () => {
    mockApiClient.get.mockReturnValue(of([]));
    expect(await service.getLeftOut()).toEqual([]);
    expect(mockApiClient.get).toHaveBeenCalledWith('/staff/reports/left-out');
  });

  it('finishWithoutTests names each test it leaves out once, with the reason', async () => {
    mockApiClient.post.mockReturnValue(of({ kind: 'booking_finished' }));
    const patient = { patient_id: 'p-1', name: 'Asha Rao', patient_code: 'FL-P-1' };
    await service.finishWithoutTests(
      {
        order_id: 'ord-1',
        booking_ref: 'FL-1',
        status: 'processing',
        slot_date: '2026-12-19',
        can_finish: true,
        patients: [
          {
            ...patient,
            tests: [
              { key: 't-1', name: 'TSH' },
              { key: 't-2', name: 'HbA1c' },
            ],
          },
          { ...patient, patient_id: 'p-2', tests: [{ key: 't-1', name: 'TSH' }] },
        ],
      },
      'refunded',
    );
    expect(mockApiClient.post).toHaveBeenCalledWith(
      '/staff/orders/ord-1/finish-without-tests',
      { reason_code: 'refunded', test_keys: ['t-1', 't-2'] },
      { idempotent: true },
    );
  });
});
