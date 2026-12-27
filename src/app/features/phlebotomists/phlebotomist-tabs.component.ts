import { Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { StaffStateService } from '../../core/state/staff-state.service';

/** The same roles as in app.routes.ts. */
const TABS = [
  {
    path: '/phlebotomists',
    label: 'All phlebotomists',
    roles: ['booking_dispatch', 'finance'],
  },
  {
    path: '/phlebotomists/work',
    label: 'Work and duty',
    roles: ['booking_dispatch', 'finance'],
  },
  {
    path: '/phlebotomists/attendance',
    label: 'Attendance',
    roles: ['booking_dispatch', 'finance'],
  },
  { path: '/phlebotomists/shifts', label: 'Shifts', roles: ['booking_dispatch'] },
  { path: '/phlebotomists/settlement', label: 'Settlement', roles: ['finance'] },
  { path: '/phlebotomists/pay', label: 'Extra pay', roles: ['finance'] },
];

/** The pages about phlebotomists that this person may open. */
@Component({
  selector: 'app-phlebotomist-tabs',
  standalone: true,
  imports: [RouterLink, RouterLinkActive],
  host: { class: 'block' },
  template: `
    <nav
      aria-label="Phlebotomists"
      class="flex gap-6 overflow-x-auto border-b border-surface-200 text-sm"
    >
      @for (tab of tabs(); track tab.path) {
        <a
          [routerLink]="tab.path"
          routerLinkActive="border-primary-600! text-primary-800"
          [routerLinkActiveOptions]="{ exact: true }"
          ariaCurrentWhenActive="page"
          class="whitespace-nowrap border-b-2 border-transparent px-1 py-3 font-semibold text-surface-600 hover:text-surface-900"
          >{{ tab.label }}</a
        >
      }
    </nav>
  `,
})
export class PhlebotomistTabsComponent {
  private readonly staff = inject(StaffStateService);
  protected readonly tabs = computed(() => TABS.filter((tab) => this.staff.hasRole(...tab.roles)));
}
