import { Component, computed, input, output } from '@angular/core';
import { monthLabel, shiftMonth } from './pay-text';

/** One month back or ahead. The buttons stand in the row of the page that shows them. */
@Component({
  selector: 'app-month-buttons',
  standalone: true,
  host: { class: 'contents' },
  template: `
    <button
      type="button"
      aria-label="Month before"
      (click)="move(-1)"
      class="rounded-full border border-surface-300 bg-surface-0 px-4 py-2 text-xs font-medium text-surface-700 hover:bg-surface-50"
    >
      &larr;
    </button>
    <span
      data-testid="month"
      aria-live="polite"
      class="min-w-36 text-center text-sm font-semibold text-surface-900"
      >{{ label() }}</span
    >
    <button
      type="button"
      aria-label="Month after"
      [disabled]="month() >= last()"
      (click)="move(1)"
      class="rounded-full border border-surface-300 bg-surface-0 px-4 py-2 text-xs font-medium text-surface-700 hover:bg-surface-50 disabled:opacity-50"
    >
      &rarr;
    </button>
  `,
})
export class MonthButtonsComponent {
  /** Both as YYYY-MM. */
  readonly month = input.required<string>();
  readonly last = input.required<string>();
  readonly chosen = output<string>();

  protected readonly label = computed(() => monthLabel(this.month()));

  protected move(by: number): void {
    this.chosen.emit(shiftMonth(this.month(), by));
  }
}
