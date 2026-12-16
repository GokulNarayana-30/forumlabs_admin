import { Component, HostBinding, input } from '@angular/core';

export const UI_TABLE_STYLES = {
  wrap: 'overflow-x-auto',
  table: 'w-full border-collapse text-left',
  thead:
    'border-b border-surface-200 bg-surface-50 text-xs font-semibold uppercase tracking-wider text-surface-600',
  th: 'px-4 py-2.5 whitespace-nowrap',
  thRight: 'px-4 py-2.5 text-right whitespace-nowrap',
  tbody: 'divide-y divide-surface-200 text-sm text-surface-800',
  tr: 'hover:bg-surface-50 transition-colors',
  td: 'px-4 py-3 align-top',
  tdRight: 'px-4 py-3 align-top text-right whitespace-nowrap',
} as const;

@Component({
  selector: 'tr[ui-empty-row]',
  standalone: true,
  template: `
    <td [attr.colspan]="colSpan()" class="px-4 py-8 text-center text-sm text-surface-600">
      <div class="flex flex-col items-center gap-1">
        @if (icon()) {
          <i [class]="icon() + ' text-lg text-surface-500 mb-1'" aria-hidden="true"></i>
        }
        <span class="font-medium text-surface-700">{{ message() }}</span>
        @if (hint()) {
          <span class="text-xs text-surface-600">{{ hint() }}</span>
        }
      </div>
    </td>
  `,
})
export class UiEmptyRowComponent {
  readonly colSpan = input(1);
  readonly message = input('No records found.');
  readonly hint = input<string | null>(null);
  readonly icon = input<string | null>(null);

  @HostBinding('class')
  readonly hostClass = 'bg-surface-0';
}
