import { Component, EventEmitter, OnInit, Output, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { Sample, SampleStage, SamplesService } from './samples.service';
import { errorText } from '../../core/api/error-text';
import { UI_TABLE_STYLES, UiCardComponent, UiStatusBadgeComponent } from '../../shared/ui';

/** Today's date in India (YYYY-MM-DD), whatever time zone the browser is in. */
export function todayInIndia(now: Date = new Date()): string {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

export const SAMPLE_STAGE_OPTIONS: ReadonlyArray<{ value: SampleStage; label: string }> = [
  { value: 'all', label: 'All samples' },
  { value: 'to_receive', label: 'Samples to receive (all days)' },
  { value: 'with_collector', label: 'With phlebotomist' },
  { value: 'handed_over', label: 'Handed over, waiting for lab' },
  { value: 'received', label: 'Received at lab' },
  { value: 'rejected', label: 'Rejected' },
];

/** Every sample from the moment the phlebotomist scans it, and where it is now. */
@Component({
  selector: 'app-samples-list',
  standalone: true,
  imports: [CommonModule, FormsModule, UiCardComponent, UiStatusBadgeComponent],
  templateUrl: './samples-list.component.html',
})
export class SamplesListComponent implements OnInit {
  private readonly samplesService = inject(SamplesService);
  private readonly route = inject(ActivatedRoute, { optional: true });
  readonly tableStyles = UI_TABLE_STYLES;

  /** The barcode (or tube code) of the row the lab staff member wants to open for receipt. */
  @Output() readonly openSample = new EventEmitter<string>();

  readonly stageOptions = SAMPLE_STAGE_OPTIONS;
  readonly isLoading = signal<boolean>(false);
  readonly errorMessage = signal<string>('');
  readonly samples = signal<Sample[]>([]);
  /** What still has to come in, from any day: a bottle left over from yesterday must not be hidden. */
  readonly stage = signal<SampleStage>('to_receive');
  readonly date = signal<string>('');
  readonly allDays = signal<boolean>(true);
  readonly nextCursor = signal<string | null>(null);

  private generation = 0;

  async ngOnInit(): Promise<void> {
    const rawStage = this.route?.snapshot.queryParamMap.get('stage');
    const rawDate = this.route?.snapshot.queryParamMap.get('date');
    const rawAllDays = this.route?.snapshot.queryParamMap.get('all_days');
    if (rawStage && SAMPLE_STAGE_OPTIONS.some((o) => o.value === rawStage)) {
      this.stage.set(rawStage as SampleStage);
    }
    if (rawDate) {
      this.date.set(rawDate);
      this.allDays.set(false);
    } else if (rawAllDays !== 'true' && this.stage() !== 'to_receive') {
      this.date.set(todayInIndia());
      this.allDays.set(false);
    }
    await this.load();
  }

  async load(): Promise<void> {
    const generation = ++this.generation;
    this.isLoading.set(true);
    this.errorMessage.set('');
    try {
      const res = await this.samplesService.getSamples({
        stage: this.stage(),
        date: this.allDays() ? undefined : this.date() || undefined,
        all_days: this.allDays() ? 'true' : undefined,
        limit: 100,
      });
      if (generation !== this.generation) return;
      this.samples.set(res.samples);
      this.nextCursor.set(res.next_cursor);
    } catch (err: unknown) {
      if (generation !== this.generation) return;
      this.samples.set([]);
      this.nextCursor.set(null);
      this.errorMessage.set(errorText(err, 'Failed to load samples'));
    } finally {
      if (generation === this.generation) this.isLoading.set(false);
    }
  }

  async loadMore(): Promise<void> {
    const cursor = this.nextCursor();
    if (!cursor || this.isLoading()) return;
    const generation = ++this.generation;
    this.isLoading.set(true);
    try {
      const res = await this.samplesService.getSamples({
        stage: this.stage(),
        date: this.allDays() ? undefined : this.date() || undefined,
        all_days: this.allDays() ? 'true' : undefined,
        limit: 100,
        cursor,
      });
      if (generation !== this.generation) return;
      this.samples.set([...this.samples(), ...res.samples]);
      this.nextCursor.set(res.next_cursor);
    } catch (err: unknown) {
      if (generation === this.generation)
        this.errorMessage.set(errorText(err, 'Failed to load more samples'));
    } finally {
      if (generation === this.generation) this.isLoading.set(false);
    }
  }

  setStage(stage: SampleStage): void {
    this.stage.set(stage);
    if (stage === 'to_receive') {
      this.date.set('');
      this.allDays.set(true);
    } else if (this.allDays() && !this.date()) {
      this.date.set(todayInIndia());
      this.allDays.set(false);
    }
    void this.load();
  }

  setDate(date: string): void {
    const trimmed = date.trim();
    this.date.set(trimmed);
    this.allDays.set(trimmed.length === 0);
    void this.load();
  }

  showAllDays(): void {
    this.date.set('');
    this.allDays.set(true);
    void this.load();
  }

  showToday(): void {
    this.date.set(todayInIndia());
    this.allDays.set(false);
    void this.load();
  }

  /** The code on the bottle once linked, else the generated code. */
  codeOf(sample: Sample): string {
    return sample.bottle_barcode ?? sample.tube_code;
  }

  statusLabel(sample: Sample): string {
    switch (sample.status) {
      case 'scanned_at_collection':
        return 'With phlebotomist';
      case 'handed_over':
        return 'Handed over, waiting for lab';
      case 'received':
        return 'Received at lab';
      case 'rejected':
        return 'Rejected';
      default:
        return 'Not collected';
    }
  }

  statusClass(sample: Sample): string {
    switch (sample.status) {
      case 'received':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'rejected':
        return 'bg-red-50 text-red-700 border-red-200';
      case 'handed_over':
        return 'bg-blue-50 text-blue-700 border-blue-200';
      default:
        return 'bg-amber-50 text-amber-700 border-amber-200';
    }
  }

  formatTime(value: string | null): string {
    if (!value) return '—';
    return new Date(value).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
}
