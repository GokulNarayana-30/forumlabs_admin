import { Component, input, output } from '@angular/core';
import { UiTagComponent } from '../../shared/ui';

/** One entry of a list whose order counts. Buttons marked "action" come before the three that every list has. */
@Component({
  selector: 'app-content-row',
  standalone: true,
  imports: [UiTagComponent],
  host: { class: 'block px-4 py-3' },
  template: `
    <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
      <div class="flex min-w-0 flex-1 basis-60 flex-wrap items-center gap-x-3 gap-y-1">
        <span class="text-sm font-medium text-surface-900 wrap-anywhere">{{ name() }}</span>
        @if (note()) {
          <ui-tag [value]="note()" [severity]="isWarning() ? 'warn' : 'secondary'" />
        }
      </div>
      <div class="flex flex-wrap items-center gap-1">
        <ng-content select="[action]" />
        <button
          type="button"
          [class]="iconButton"
          [disabled]="isFirst()"
          [attr.aria-label]="'Move up: ' + name()"
          (click)="move($event, -1)"
        >
          <i class="pi pi-arrow-up" aria-hidden="true"></i>
        </button>
        <button
          type="button"
          [class]="iconButton"
          [disabled]="isLast()"
          [attr.aria-label]="'Move down: ' + name()"
          (click)="move($event, 1)"
        >
          <i class="pi pi-arrow-down" aria-hidden="true"></i>
        </button>
        <button
          type="button"
          [class]="iconButton"
          [attr.aria-label]="'Remove: ' + name()"
          (click)="remove($event)"
        >
          <i class="pi pi-trash" aria-hidden="true"></i>
        </button>
      </div>
    </div>
    <ng-content />
  `,
})
export class ContentRowComponent {
  readonly name = input.required<string>();
  /** What to know about this entry, for example that customers do not see it. */
  readonly note = input('');
  readonly isWarning = input(false);
  readonly isFirst = input(false);
  readonly isLast = input(false);
  readonly moved = output<1 | -1>();
  readonly removed = output<void>();

  protected readonly iconButton =
    'rounded-full px-3 py-2 text-xs text-surface-700 hover:bg-surface-100 focus:outline-none focus:ring-2 focus:ring-primary-500 disabled:opacity-30';

  /** The next row comes under the pointer: a double click must not take that one out too. */
  protected remove(event: MouseEvent): void {
    if (event.detail < 2) this.removed.emit();
  }

  protected move(event: Event, by: 1 | -1): void {
    const button = event.currentTarget as HTMLButtonElement;
    this.moved.emit(by);
    // The page moves the row, and that takes the focus off its button.
    setTimeout(() => button.focus());
  }
}
