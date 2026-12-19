import { Component, EventEmitter, Input, Output, inject, signal } from '@angular/core';
import { errorText } from '../../../../core/api/error-text';
import {
  UI_TABLE_STYLES,
  UiButtonComponent,
  UiCardComponent,
  UiPatientCellComponent,
} from '../../../../shared/ui';
import { UiDialogComponent } from '../../../../shared/ui/ui-dialog.component';
import {
  FinishWithoutTestsReason,
  LeftOutItem,
  LeftOutPatient,
  ReportsService,
} from '../../services/reports.service';

export const FINISH_REASONS: readonly { value: FinishWithoutTestsReason; label: string }[] = [
  { value: 'refunded', label: 'The test was refunded' },
  { value: 'not_done', label: 'The test was not done' },
  { value: 'result_given_another_way', label: 'The customer got this result another way' },
];

/**
 * Paid tests that a released report leaves out. The booking stays open for them until their report is added, or a
 * report approver finishes it without them and says why.
 */
@Component({
  selector: 'app-left-out-tests',
  standalone: true,
  imports: [UiButtonComponent, UiCardComponent, UiDialogComponent, UiPatientCellComponent],
  templateUrl: './left-out-tests.component.html',
})
export class LeftOutTestsComponent {
  private readonly reportsService = inject(ReportsService);
  readonly tableStyles = UI_TABLE_STYLES;
  readonly reasons = FINISH_REASONS;

  @Input() items: LeftOutItem[] = [];
  @Input() loading = false;
  /** The list is narrowed by a search, so empty does not mean that nothing is open. */
  @Input() searching = false;
  @Input() canAdd = false;
  @Input() canFinish = false;

  @Output() readonly addReport = new EventEmitter<{ item: LeftOutItem; patient: LeftOutPatient }>();
  /** The booking reference of the booking that was finished. */
  @Output() readonly finished = new EventEmitter<string>();
  /** The list is out of date: load it again. */
  @Output() readonly changed = new EventEmitter<void>();

  readonly finishing = signal<LeftOutItem | null>(null);
  readonly reason = signal<FinishWithoutTestsReason | null>(null);
  readonly submitting = signal(false);
  readonly errorMessage = signal('');

  openFinish(item: LeftOutItem): void {
    this.reason.set(null);
    this.errorMessage.set('');
    this.finishing.set(item);
  }

  close(): void {
    this.finishing.set(null);
  }

  testNames(patient: LeftOutPatient): string {
    return patient.tests.map((test) => test.name).join(', ');
  }

  async finish(): Promise<void> {
    const item = this.finishing();
    const reason = this.reason();
    if (!item || !reason || this.submitting()) return;
    this.submitting.set(true);
    this.errorMessage.set('');
    try {
      const res = await this.reportsService.finishWithoutTests(item, reason);
      if (res.kind === 'booking_finished') {
        this.close();
        this.finished.emit(item.booking_ref);
        return;
      }
      this.errorMessage.set(
        res.reason === 'person_without_report'
          ? 'Someone on this booking has no report yet. Release that one first.'
          : 'This booking changed meanwhile. Close this window and check the list again.',
      );
      this.changed.emit();
    } catch (err: unknown) {
      this.errorMessage.set(errorText(err, 'Failed to finish the booking'));
    } finally {
      this.submitting.set(false);
    }
  }
}
