import { DatePipe } from '@angular/common';
import { Component, input } from '@angular/core';
import { UiTagComponent } from '../../shared/ui';
import { lateText } from './attendance-text';
import type { OnDuty, Presence } from './phlebotomists.service';
import { presenceText } from './shift-text';

/** Whether somebody is on duty now, and what the plan says when not: late, not here, a later shift, or a day off. */
@Component({
  selector: 'app-presence',
  standalone: true,
  imports: [DatePipe, UiTagComponent],
  host: { class: 'inline-flex flex-wrap items-center gap-x-2 gap-y-1' },
  template: `
    @if (duty(); as duty) {
      @let since = duty.since | date: 'h:mm a' : '+0530';
      @if (duty.waiting) {
        <ui-tag severity="warn" [value]="'Start at ' + since + ' waits for the office'" />
      } @else {
        <ui-tag severity="success" [value]="'On duty since ' + since" />
      }
    } @else if (presence(); as presence) {
      @if (presence.state === 'not_here') {
        <ui-tag severity="danger" [value]="text(presence)" />
      } @else {
        <span class="text-surface-600">{{ text(presence) }}</span>
      }
    }
    @if (presence()?.late_minutes; as minutes) {
      <span class="font-semibold text-amber-800">{{ late(minutes) }}</span>
    }
  `,
})
export class PresenceComponent {
  readonly duty = input.required<OnDuty | null>();
  readonly presence = input.required<Presence | null>();

  protected readonly text = presenceText;
  protected readonly late = lateText;
}
