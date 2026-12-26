import { DatePipe } from '@angular/common';
import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { UiTagComponent } from '../../shared/ui';
import type { SettlementDay } from './phlebotomists.service';
import { settlementDayTag, settlementDayText } from './settlement-text';

/** What one person took and handed in on each day, with a link to that day in Cash Close. */
@Component({
  selector: 'app-settlement-days',
  standalone: true,
  imports: [DatePipe, RouterLink, UiTagComponent],
  host: { class: 'block' },
  template: `
    <ul class="space-y-3 font-normal text-surface-700">
      @for (day of days(); track day.date) {
        @let tag = dayTag(day);
        <li class="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div class="min-w-0">
            <span class="font-semibold text-surface-900">{{ day.date | date: 'EEE d MMM' }}</span>
            <ui-tag class="ml-2" [severity]="tag.severity" [value]="tag.label" />
            <span class="block">{{ dayText(day) }}</span>
            @if (day.note) {
              <span class="block">Note: {{ day.note }}</span>
            }
            @if (day.recorded_at) {
              <span class="block text-surface-500"
                >Recorded by {{ day.recorded_by ?? 'Finance' }},
                {{ day.recorded_at | date: 'd MMM, h:mm a' : '+0530' }}</span
              >
            }
          </div>
          <a
            routerLink="/finance/cash-close"
            [queryParams]="{ date: day.date }"
            class="rounded-full border border-surface-300 bg-surface-0 px-3 py-1 text-xs font-medium text-surface-700 hover:bg-surface-50"
            >Open in Cash Close<span class="sr-only">: {{ day.date | date: 'd MMMM' }}</span></a
          >
        </li>
      }
    </ul>
  `,
})
export class SettlementDaysComponent {
  readonly days = input.required<SettlementDay[]>();

  protected readonly dayText = settlementDayText;
  protected readonly dayTag = settlementDayTag;
}
