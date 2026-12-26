import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { FieldService, FieldSummaryResult } from './services/field.service';
import { errorText } from '../../core/api/error-text';
import { FieldDateBarComponent } from './components/field-date-bar/field-date-bar.component';
import { formatFieldDate, istToday } from './field-date';

@Component({
  selector: 'app-field-summary',
  standalone: true,
  imports: [CommonModule, RouterLink, FieldDateBarComponent],
  templateUrl: './field-summary.component.html',
})
export class FieldSummaryComponent implements OnInit {
  private readonly fieldService = inject(FieldService);

  readonly today = istToday();
  /** The day being shown; handing tubes over is only possible for today. */
  readonly viewDate = signal<string>(this.today);
  readonly isToday = computed(() => this.viewDate() === this.today);
  readonly viewTitle = computed(() =>
    this.isToday() ? 'Field Daily Summary' : `Summary for ${formatFieldDate(this.viewDate())}`,
  );

  readonly summary = signal<FieldSummaryResult | null>(null);
  /** The date the shown summary was loaded for; null while nothing valid is shown (audit I2). */
  readonly loadedDate = signal<string | null>(null);
  /** Handover only on today's summary, loaded for the date on screen. */
  readonly canHandover = computed(() => this.isToday() && this.loadedDate() === this.viewDate());
  private loadSeq = 0;
  readonly isLoading = signal<boolean>(false);
  readonly isSubmitting = signal<boolean>(false);
  readonly errorMessage = signal<string>('');
  readonly successMessage = signal<string>('');
  readonly showConfirmHandover = signal<boolean>(false);

  ngOnInit(): void {
    void this.loadSummary();
  }

  async loadSummary(): Promise<void> {
    const seq = ++this.loadSeq;
    const date = this.viewDate();
    this.isLoading.set(true);
    this.errorMessage.set('');
    try {
      const data = await this.fieldService.getFieldSummary(date);
      // A reply for an older request or another date is dropped.
      if (seq !== this.loadSeq) return;
      this.summary.set(data);
      this.loadedDate.set(date);
    } catch (err: unknown) {
      if (seq !== this.loadSeq) return;
      this.summary.set(null);
      this.loadedDate.set(null);
      this.showConfirmHandover.set(false);
      this.errorMessage.set(errorText(err, 'Failed to load field summary'));
    } finally {
      if (seq === this.loadSeq) this.isLoading.set(false);
    }
  }

  onDateChange(date: string): void {
    this.viewDate.set(date);
    this.successMessage.set('');
    this.showConfirmHandover.set(false);
    this.summary.set(null);
    this.loadedDate.set(null);
    void this.loadSummary();
  }

  confirmHandover(): void {
    const s = this.summary();
    if (!this.canHandover() || !s || s.pending_tube_codes.length === 0) return;
    this.showConfirmHandover.set(true);
  }

  cancelHandover(): void {
    this.showConfirmHandover.set(false);
  }

  async submitHandover(): Promise<void> {
    const s = this.summary();
    if (!this.canHandover() || !s || s.pending_tube_codes.length === 0) return;

    this.isSubmitting.set(true);
    this.errorMessage.set('');
    this.successMessage.set('');

    try {
      const res = await this.fieldService.handoverTubes(s.pending_tube_codes);
      this.showConfirmHandover.set(false);
      this.successMessage.set(
        `Successfully handed over ${res.tubes.length} tube(s) to the lab desk.`,
      );
      await this.loadSummary();
    } catch (err: unknown) {
      // The list may have changed since it was loaded: show what can still be handed over.
      this.showConfirmHandover.set(false);
      await this.loadSummary();
      this.errorMessage.set(errorText(err, 'Failed to handover sample tubes'));
    } finally {
      this.isSubmitting.set(false);
    }
  }

  readonly formatDate = formatFieldDate;

  formatRupees(paise: number): string {
    return (paise / 100).toFixed(2);
  }
}
