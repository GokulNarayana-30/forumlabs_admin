import { Component, model } from '@angular/core';
import { FormsModule } from '@angular/forms';

/** The search box of every list of phlebotomists. The page keeps the text and shows whoever `isPersonLike` it. */
@Component({
  selector: 'app-people-search',
  standalone: true,
  imports: [FormsModule],
  host: { class: 'block w-full sm:w-64' },
  template: `
    <label class="relative block">
      <i
        class="pi pi-search pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-surface-500"
        aria-hidden="true"
      ></i>
      <input
        type="search"
        aria-label="Search by name or phone"
        placeholder="Search by name or phone"
        autocomplete="off"
        [(ngModel)]="search"
        class="w-full rounded-full border border-surface-300 bg-surface-0 py-2 pl-8 pr-3 text-xs text-surface-900 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
      />
    </label>
  `,
})
export class PeopleSearchComponent {
  readonly search = model.required<string>();
}
