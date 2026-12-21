import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PartnerSamplesComponent } from './partner-samples.component';
import { PartnerSamplesService, type PartnerSampleItem } from '../services/partner-samples.service';

describe('PartnerSamplesComponent', () => {
  let fixture: ComponentFixture<PartnerSamplesComponent>;
  let component: PartnerSamplesComponent;
  let mockService: {
    listSamples: ReturnType<typeof vi.fn>;
    receiveSample: ReturnType<typeof vi.fn>;
    rejectSample: ReturnType<typeof vi.fn>;
    uploadReport: ReturnType<typeof vi.fn>;
    previewReport: ReturnType<typeof vi.fn>;
  };

  const expectedItem: PartnerSampleItem = {
    tube_id: 'tube-1',
    tube_code: 'FLT-1001-2001',
    bottle_barcode: 'BAR-1001',
    tube_status: 'scanned_at_collection',
    can_receive: true,
    can_reject: true,
    attempt: 1,
    order_id: 'ord-1',
    booking_ref: 'FL-2099-100001',
    order_status: 'collected',
    patient_row_id: 'pat-1',
    patient_code: 'FL-P-1001',
    patient_name: 'Meera Nair',
    patient_age: '36 Y',
    patient_gender: 'female',
    test_name: 'Complete Blood Count',
    patient_tests: ['Complete Blood Count', 'TSH'],
    report_id: null,
    report_version: null,
    report_status: 'none',
    can_upload_report: false,
    collected_at: '2026-12-14T05:00:00.000Z',
    received_at: null,
  };

  const receivedItem: PartnerSampleItem = {
    ...expectedItem,
    tube_id: 'tube-2',
    tube_code: 'FLT-1001-2002',
    tube_status: 'received',
    can_receive: false,
    can_reject: false,
    order_status: 'received_by_lab',
    report_id: 'rep-1',
    report_version: 1,
    report_status: 'draft',
    can_upload_report: true,
    received_at: '2026-12-14T06:00:00.000Z',
  };

  beforeEach(async () => {
    mockService = {
      listSamples: vi.fn().mockImplementation(async (q: { stage: string }) => ({
        kind: 'partner_samples',
        stage: q.stage,
        items: q.stage === 'expected' ? [expectedItem] : [receivedItem],
        next_cursor: null,
      })),
      receiveSample: vi.fn().mockResolvedValue({ kind: 'tube_received' }),
      rejectSample: vi.fn().mockResolvedValue({ kind: 'tube_rejected' }),
      uploadReport: vi.fn().mockResolvedValue({
        kind: 'report_added',
        report_id: 'rep-1',
        version: 2,
        status: 'draft',
      }),
      previewReport: vi.fn().mockResolvedValue({
        source: 'https://storage.local/signed.pdf',
        expires_at: '2026-12-14T07:00:00.000Z',
        version: 1,
      }),
    };

    await TestBed.configureTestingModule({
      imports: [PartnerSamplesComponent],
      providers: [{ provide: PartnerSamplesService, useValue: mockService }],
    }).compileComponents();

    fixture = TestBed.createComponent(PartnerSamplesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('loads Expected samples with only allowed clinical fields and no phone/address/money', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(mockService.listSamples).toHaveBeenCalledWith({
      stage: 'expected',
      search: undefined,
    });
    expect(el.textContent).toContain('FL-2099-100001');
    expect(el.textContent).toContain('Meera Nair');
    expect(el.textContent).toContain('36 Y');
    expect(el.textContent).toContain('FL-P-1001');
    expect(el.textContent).toContain('FLT-1001-2001');
    expect(el.textContent).toContain('Complete Blood Count');
    expect(el.textContent).not.toContain('₹');
    expect(el.textContent).not.toContain('report_approver');
  });

  it('submits receive confirmation and canonical rejection reason', async () => {
    component.openReceiveModal(expectedItem);
    component.receiveReason.set('Sealed and intact');
    await component.submitReceive();
    expect(mockService.receiveSample).toHaveBeenCalledWith('FLT-1001-2001', 'Sealed and intact');

    component.openRejectModal(expectedItem);
    component.rejectReasonCode.set('damaged');
    await component.submitReject();
    expect(mockService.rejectSample).toHaveBeenCalledWith('FLT-1001-2001', 'damaged');
  });

  // Audit R2 (2026-12-20)
  it('tells the lab why an upload during a rejection was refused', async () => {
    mockService.uploadReport.mockResolvedValue({
      kind: 'report_not_allowed',
      reason: 'sample_changed',
    });
    component.openUploadModal(receivedItem);
    component.uploadFile.set(
      new File(['%PDF-1.4\n%test\n'], 'report.pdf', { type: 'application/pdf' }),
    );
    await component.submitUpload();
    expect(component.modalError()).toContain('rejected a sample of this person');
    expect(component.uploadModalVisible()).toBe(true);
  });

  it('switches to Received samples, uploads PDF draft without auto-release wording, and previews', async () => {
    component.switchStage('received');
    await fixture.whenStable();
    fixture.detectChanges();

    expect(mockService.listSamples).toHaveBeenCalledWith({
      stage: 'received',
      search: undefined,
    });

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Draft v1');
    expect(el.textContent).toContain('Report approver');

    component.openUploadModal(receivedItem);
    const pdf = new File(['%PDF-1.4\n%test\n'], 'report.pdf', { type: 'application/pdf' });
    component.uploadFile.set(pdf);
    await component.submitUpload();
    expect(mockService.uploadReport).toHaveBeenCalledWith({
      orderId: 'ord-1',
      patientId: 'pat-1',
      regNo: 'FL-P-1001',
      file: pdf,
    });
  });

  it('opens dual preview modal with original and Forum header PDFs when original_source is present', async () => {
    mockService.previewReport.mockResolvedValueOnce({
      source: 'https://storage.local/letterhead.pdf',
      original_source: 'https://storage.local/original.pdf',
      letterhead_min_scale_pct: 71,
      requires_match_confirmation: true,
      expires_at: '2026-12-14T07:00:00.000Z',
      version: 1,
    });

    await component.previewPdf(receivedItem);
    fixture.detectChanges();

    expect(component.previewModalVisible()).toBe(true);
    expect(component.previewLetterheadUrl()).toBe('https://storage.local/letterhead.pdf');
    expect(component.previewOriginalUrl()).toBe('https://storage.local/original.pdf');
    expect(component.previewMinScalePct()).toBe(71);
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Original Uploaded PDF');
    expect(text).toContain('Forum Header PDF (Customer Copy)');
    expect(text).toContain('scaled to 71%');
  });

  it('shows Enter results in Module and hides Upload PDF when all_module_tests is true (N4)', async () => {
    mockService.listSamples.mockResolvedValueOnce({
      kind: 'partner_samples',
      stage: 'received',
      items: [
        {
          ...receivedItem,
          report_id: null,
          report_version: null,
          report_status: 'none',
          all_module_tests: true,
          can_upload_report: false,
        },
      ],
      next_cursor: null,
    });

    await component.switchStage('received');
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Enter results in Module');
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[data-testid="partner-upload-btn"]'),
    ).toBeNull();
  });
});
