import { DatePipe } from '@angular/common';
import { Component, input } from '@angular/core';
import { formatInr } from '../marketing/inr';
import { payDayPaid, payDayVisits } from './pay-text';
import type { PayDay } from './phlebotomists.service';

/** The days behind an amount of extra pay. */
@Component({
  selector: 'app-pay-days',
  standalone: true,
  imports: [DatePipe],
  host: { class: 'block' },
  template: `
    <ul class="space-y-2 font-normal text-surface-700">
      @for (day of days(); track day.date) {
        <li>
          <span class="font-semibold text-surface-900"
            >{{ day.date | date: 'EEE d MMM' }}: {{ inr(day.amount_paise) }}</span
          >
          @if (dayPaid(day); as paid) {
            ({{ paid }})
          }
          <span class="block">{{ dayVisits(day) }}</span>
        </li>
      }
    </ul>
  `,
})
export class PayDaysComponent {
  readonly days = input.required<PayDay[]>();

  protected readonly inr = formatInr;
  protected readonly dayPaid = payDayPaid;
  protected readonly dayVisits = payDayVisits;
}
