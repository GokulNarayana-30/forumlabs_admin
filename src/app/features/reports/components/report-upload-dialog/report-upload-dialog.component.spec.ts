import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ReportUploadDialogComponent } from './report-upload-dialog.component';
import { ReportsService } from '../../services/reports.service';

describe('ReportUploadDialogComponent', () => {
  let fixture: ComponentFixture<ReportUploadDialogComponent>;
  let component: ReportUploadDialogComponent;
  let mockReportsService: any;

  beforeEach(async () => {
    mockReportsService = {
      uploadReport: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [ReportUploadDialogComponent],
      providers: [{ provide: ReportsService, useValue: mockReportsService }],
    }).compileComponents();

    fixture = TestBed.createComponent(ReportUploadDialogComponent);
    component = fixture.componentInstance;
    component.orderId = 'ord-123';
    component.patientId = 'pat-456';
    component.patientName = 'Aarav Sharma';
    component.visible = true;
    fixture.detectChanges();
  });

  it('starts empty', () => {
    expect(component.regNo()).toBe('');
    expect(component.selectedFile()).toBeNull();
  });

  it('validates Reg No according to regex /^[A-Za-z0-9/_ .-]{1,32}$/', () => {
    component.regNo.set('INVALID@#$');
    expect(component.isRegNoValid()).toBe(false);

    component.regNo.set('REG_2026/01.A-B');
    expect(component.isRegNoValid()).toBe(true);

    component.regNo.set('');
    expect(component.isRegNoValid()).toBe(true);
  });

  it('rejects files larger than 10 MB', () => {
    const hugeFile = new File(['a'.repeat(100)], 'huge.pdf', { type: 'application/pdf' });
    Object.defineProperty(hugeFile, 'size', { value: 10485761 }); // 10MB + 1 byte

    component.onFileSelect(hugeFile);
    expect(component.fileError()).toContain('10 MB');
    expect(component.selectedFile()).toBeNull();
  });

  it('submits uploadReport with valid inputs and handles report_added', async () => {
    const validFile = new File(['%PDF-1.4 sample'], 'report.pdf', { type: 'application/pdf' });
    Object.defineProperty(validFile, 'size', { value: 1024 });

    component.regNo.set('REG-001');
    component.onFileSelect(validFile);

    mockReportsService.uploadReport.mockResolvedValue({
      kind: 'report_added',
      report_id: 'rep-1',
      version: 1,
      status: 'draft',
    });

    const successSpy = vi.fn();
    component.intakeSuccess.subscribe(successSpy);

    await component.submit();

    expect(mockReportsService.uploadReport).toHaveBeenCalledWith(
      'ord-123',
      'pat-456',
      'REG-001',
      validFile,
    );
    expect(successSpy).toHaveBeenCalled();
    expect(component.visible).toBe(false);
  });

  it('handles report_unchanged by emitting success and closing without false draft announcement', async () => {
    const validFile = new File(['%PDF-1.4 sample'], 'report.pdf', { type: 'application/pdf' });
    Object.defineProperty(validFile, 'size', { value: 1024 });

    component.regNo.set('REG-001');
    component.onFileSelect(validFile);

    mockReportsService.uploadReport.mockResolvedValue({
      kind: 'report_unchanged',
      report_id: 'rep-1',
      version: 1,
    });

    const successSpy = vi.fn();
    component.intakeSuccess.subscribe(successSpy);

    await component.submit();

    expect(successSpy).toHaveBeenCalled();
    expect(component.visible).toBe(false);
  });

  it('sends the patient ID when the paper has no report number', async () => {
    component.patientCode = 'P01';
    component.regNo.set('  ');
    component.onFileSelect(
      new File(['%PDF-1.4 sample'], 'report.pdf', { type: 'application/pdf' }),
    );
    mockReportsService.uploadReport.mockResolvedValue({
      kind: 'report_added',
      report_id: 'rep-2',
      version: 1,
      status: 'draft',
    });

    expect(component.canSubmit()).toBe(true);
    await component.submit();

    expect(mockReportsService.uploadReport).toHaveBeenCalledWith(
      'ord-123',
      'pat-456',
      'P01',
      expect.any(File),
    );
  });

  it('offers no "paste a link" choice: live accepts links from one old lab only', () => {
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).not.toMatch(/link/i);
    expect((fixture.nativeElement as HTMLElement).querySelector('input[type="url"]')).toBeNull();
  });

  it('keeps dialog open and shows error when report_file_rejected occurs', async () => {
    const validFile = new File(['%PDF-1.4 sample'], 'report.pdf', { type: 'application/pdf' });
    component.regNo.set('REG-001');
    component.onFileSelect(validFile);

    mockReportsService.uploadReport.mockResolvedValue({
      kind: 'report_file_rejected',
      reason: 'not_a_pdf',
    });

    const successSpy = vi.fn();
    component.intakeSuccess.subscribe(successSpy);

    await component.submit();

    expect(successSpy).not.toHaveBeenCalled();
    expect(component.errorMessage()).toContain('not_a_pdf');
    expect(component.visible).toBe(true);
  });

  // Audit R2 (2026-12-20)
  it('says that a sample was rejected meanwhile, and stays open', async () => {
    const validFile = new File(['%PDF-1.4 sample'], 'report.pdf', { type: 'application/pdf' });
    component.onFileSelect(validFile);
    mockReportsService.uploadReport.mockResolvedValue({
      kind: 'report_not_allowed',
      reason: 'sample_changed',
    });

    await component.submit();

    expect(component.errorMessage()).toContain('rejected a sample of this person');
    expect(component.errorMessage()).toContain('nothing was saved');
    expect(component.visible).toBe(true);
  });

  it('F7: warns that uploaded PDF must contain ALL patient tests because it replaces open lab draft', () => {
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain("ALL of the patient's tests");
    expect(text).toContain('withdraws and replaces any open lab draft');
  });

  it('asks only for the missing tests when a released report left them out', () => {
    fixture.componentRef.setInput('missingTests', ['TSH', 'HbA1c']);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="missing-tests-note"]')?.textContent).toContain(
      'TSH, HbA1c',
    );
    expect(el.textContent).not.toContain('withdraws and replaces');
  });
});
