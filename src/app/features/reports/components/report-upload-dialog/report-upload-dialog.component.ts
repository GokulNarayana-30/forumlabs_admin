import { UiDialogComponent } from '../../../../shared/ui/ui-dialog.component';
import { UiButtonComponent } from '../../../../shared/ui/ui-button.component';
import { Component, EventEmitter, Input, Output, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  ReportsService,
  AddReportResult,
  SAMPLE_CHANGED_TEXT,
} from '../../services/reports.service';
import { errorText } from '../../../../core/api/error-text';

export const REG_NO_REGEX = /^[A-Za-z0-9/_ .-]{1,32}$/;
export const MAX_REPORT_FILE_SIZE = 10485760; // 10 MB

@Component({
  selector: 'app-report-upload-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, UiDialogComponent, UiButtonComponent],
  templateUrl: './report-upload-dialog.component.html',
})
export class ReportUploadDialogComponent {
  private readonly reportsService = inject(ReportsService);

  @Input() orderId = '';
  @Input() patientId = '';
  @Input() patientName = '';
  /** Stands in for the report number when the paper has none, as for partner labs. */
  @Input() patientCode = '';
  @Input() bookingRef = '';
  /** Set when a released report left these tests out: only their report is wanted. */
  @Input() missingTests: string[] = [];
  @Input() visible = false;

  @Output() visibleChange = new EventEmitter<boolean>();
  @Output() intakeSuccess = new EventEmitter<AddReportResult>();

  readonly regNo = signal<string>('');
  readonly selectedFile = signal<File | null>(null);
  readonly fileError = signal<string>('');
  readonly errorMessage = signal<string>('');
  readonly submitting = signal<boolean>(false);

  /** Empty is fine: the patient ID is sent instead. */
  isRegNoValid(): boolean {
    const val = this.regNo().trim();
    return val === '' || REG_NO_REGEX.test(val);
  }

  onFileInputChange(event: Event): void {
    const target = event.target as HTMLInputElement;
    if (target.files && target.files.length > 0) {
      this.onFileSelect(target.files[0]);
    }
  }

  onFileSelect(file: File): void {
    this.fileError.set('');
    this.errorMessage.set('');
    if (file.size > MAX_REPORT_FILE_SIZE) {
      this.fileError.set('File size exceeds the 10 MB limit.');
      this.selectedFile.set(null);
      return;
    }
    this.selectedFile.set(file);
  }

  canSubmit(): boolean {
    if (!this.isRegNoValid() || this.submitting()) {
      return false;
    }
    return this.selectedFile() !== null && !this.fileError();
  }

  async submit(): Promise<void> {
    if (!this.canSubmit()) {
      return;
    }

    this.submitting.set(true);
    this.errorMessage.set('');

    try {
      const res = await this.reportsService.uploadReport(
        this.orderId,
        this.patientId,
        this.regNo().trim() || this.patientCode,
        this.selectedFile()!,
      );

      if (res.kind === 'report_added' || res.kind === 'report_unchanged') {
        this.intakeSuccess.emit(res);
        this.close();
      } else {
        // Refusal kind: report_file_rejected, report_not_allowed, patient_not_on_order
        const reason = res.reason ? ` (${res.reason})` : '';
        this.errorMessage.set(
          res.reason === 'sample_changed'
            ? SAMPLE_CHANGED_TEXT
            : `Report rejected: ${res.kind}${reason}`,
        );
      }
    } catch (err: unknown) {
      this.errorMessage.set(errorText(err, 'Failed to submit report'));
    } finally {
      this.submitting.set(false);
    }
  }

  close(): void {
    this.visible = false;
    this.visibleChange.emit(false);
    this.reset();
  }

  private reset(): void {
    this.regNo.set('');
    this.selectedFile.set(null);
    this.fileError.set('');
    this.errorMessage.set('');
    this.submitting.set(false);
  }
}
