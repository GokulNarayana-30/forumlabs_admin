import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { UiTagComponent } from '../../shared/ui';
import type { WorkMember } from './phlebotomists.service';

/** The name of a phlebotomist in a list. It opens the page of this person. */
@Component({
  selector: 'app-person-name',
  standalone: true,
  imports: [RouterLink, UiTagComponent],
  host: { class: 'block' },
  template: `
    <a
      [routerLink]="['/phlebotomists', member().member_id]"
      [queryParams]="{ month: month() }"
      class="font-semibold text-primary-700 hover:underline"
      >{{ member().display_name }}</a
    >
    @if (member().status === 'disabled') {
      <ui-tag class="ml-2" value="Not active any more" />
    }
  `,
})
export class PersonNameComponent {
  readonly member = input.required<WorkMember>();
  /** The month that the page opens with (YYYY-MM). Without one: this month. */
  readonly month = input<string>();
}
