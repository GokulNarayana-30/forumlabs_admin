import { Component, input, output } from '@angular/core';
import { WORK_PERIODS, WorkPeriod } from './work-period';

/** Today, this week, this month or last month. The buttons stand in the row of the page that shows them. */
@Component({
  selector: 'app-work-period-buttons',
  standalone: true,
  host: { class: 'contents' },
  template: `
    @for (p of periods; track p.id) {
      <button
        type="button"
        (click)="chosen.emit(p.id)"
        [attr.aria-pressed]="period() === p.id"
        [class]="
          'inline-flex items-center rounded-full border px-4 py-2 text-xs font-medium ' +
          (period() === p.id
            ? 'border-primary-600 bg-primary-50 text-primary-800'
            : 'border-surface-300 bg-surface-0 text-surface-700 hover:bg-surface-50')
        "
      >
        {{ p.label }}
      </button>
    }
  `,
})
export class WorkPeriodButtonsComponent {
  readonly periods = WORK_PERIODS;
  readonly period = input.required<WorkPeriod>();
  readonly chosen = output<WorkPeriod>();
}
