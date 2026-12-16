import { CommonModule } from '@angular/common';
import { Component, input } from '@angular/core';

@Component({
  selector: 'ui-card',
  standalone: true,
  imports: [CommonModule],
  host: { class: 'block' },
  template: `
    <section
      [class]="
        'rounded-xl border border-surface-200 bg-surface-0 shadow-sm overflow-hidden ' +
        styleClass()
      "
    >
      <ng-content />
    </section>
  `,
})
export class UiCardComponent {
  readonly styleClass = input('');
}

@Component({
  selector: 'ui-card-header',
  standalone: true,
  imports: [CommonModule],
  host: { class: 'block' },
  template: `
    <div
      [class]="
        'flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-surface-200 bg-surface-50 ' +
        styleClass()
      "
    >
      <div class="min-w-0">
        <div class="flex items-center gap-2">
          <h2 class="text-sm font-semibold text-surface-900 truncate">{{ title() }}</h2>
          @if (count() !== null && count() !== undefined) {
            <span
              class="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-primary-50 text-primary-800 border border-primary-200 tabular-nums"
            >
              {{ count() }}
            </span>
          }
        </div>
        @if (subtitle()) {
          <p class="text-xs text-surface-600 mt-0.5">{{ subtitle() }}</p>
        }
      </div>
      <div class="flex items-center gap-2 shrink-0">
        <ng-content />
      </div>
    </div>
  `,
})
export class UiCardHeaderComponent {
  readonly title = input.required<string>();
  readonly subtitle = input<string | null>(null);
  readonly count = input<number | string | null>(null);
  readonly styleClass = input('');
}
