import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { StaffStateService } from '../../../core/state/staff-state.service';

@Component({
  selector: 'app-partner-home',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="admin-page">
      <div
        class="mx-auto max-w-xl rounded-2xl border border-surface-200 bg-surface-0 p-8 text-center shadow-sm"
      >
        @if (lab(); as current) {
          <div
            class="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-primary-50 text-primary-700 border border-primary-200 mb-4"
          >
            {{ current.name }}
          </div>
        }
        <h2 class="text-lg font-semibold text-surface-900">Your lab's orders will appear here</h2>
        <p class="mt-2 text-xs text-surface-500">
          Assigned samples and report uploads for your lab will become available here once enabled.
        </p>
      </div>
    </div>
  `,
})
export class PartnerHomeComponent {
  private readonly staffState = inject(StaffStateService);
  readonly lab = this.staffState.lab;
}
