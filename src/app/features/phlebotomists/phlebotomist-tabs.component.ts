import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { StaffStateService } from '../../core/state/staff-state.service';

/** The pages about phlebotomists. Only finance has more than the first, so nobody else sees tabs. */
@Component({
  selector: 'app-phlebotomist-tabs',
  standalone: true,
  imports: [RouterLink, RouterLinkActive],
  host: { '[class]': "staff.hasRole('finance') ? 'block' : 'hidden'" },
  template: `
    @if (staff.hasRole('finance')) {
      <nav aria-label="Phlebotomists" class="flex gap-6 border-b border-surface-200 text-sm">
        @for (tab of tabs; track tab.path) {
          <a
            [routerLink]="tab.path"
            routerLinkActive="border-primary-600! text-primary-800"
            [routerLinkActiveOptions]="{ exact: true }"
            ariaCurrentWhenActive="page"
            class="-mb-px border-b-2 border-transparent px-1 py-3 font-semibold text-surface-600 hover:text-surface-900"
            >{{ tab.label }}</a
          >
        }
      </nav>
    }
  `,
})
export class PhlebotomistTabsComponent {
  protected readonly staff = inject(StaffStateService);
  protected readonly tabs = [
    { path: '/phlebotomists', label: 'Work and duty' },
    { path: '/phlebotomists/settlement', label: 'Settlement' },
    { path: '/phlebotomists/pay', label: 'Extra pay' },
  ];
}
