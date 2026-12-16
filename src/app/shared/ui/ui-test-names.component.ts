import { Component, computed, input } from '@angular/core';

@Component({
  selector: 'ui-test-names',
  standalone: true,
  template: `
    @if (cleanNames().length === 0) {
      <span class="text-xs text-surface-600">{{ emptyText() }}</span>
    } @else {
      <div class="flex flex-wrap items-center gap-1" [title]="fullTitle()">
        @for (name of visibleNames(); track $index) {
          <span
            class="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-surface-100 text-surface-800 border border-surface-200 max-w-[14rem] truncate"
          >
            {{ name }}
          </span>
        }
        @if (overflowCount() > 0) {
          <span
            data-testid="test-names-more"
            class="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-semibold bg-primary-50 text-primary-800 border border-primary-200"
            [title]="fullTitle()"
          >
            +{{ overflowCount() }} more
          </span>
        }
      </div>
    }
  `,
})
export class UiTestNamesComponent {
  readonly names = input<readonly string[]>([]);
  readonly max = input(2);
  readonly emptyText = input('—');

  readonly cleanNames = computed(() =>
    (this.names() ?? []).map((n) => n.trim()).filter((n) => n.length > 0),
  );

  readonly visibleNames = computed(() => {
    const limit = Math.max(1, this.max());
    return this.cleanNames().slice(0, limit);
  });

  readonly overflowCount = computed(() => {
    const limit = Math.max(1, this.max());
    return Math.max(0, this.cleanNames().length - limit);
  });

  readonly fullTitle = computed(() => this.cleanNames().join(', '));
}
