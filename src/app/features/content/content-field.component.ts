import { Component, computed, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';

/** A text with its limit. A text that is too long stays as it was typed or pasted; Save says what is wrong. */
@Component({
  selector: 'app-content-field',
  standalone: true,
  imports: [FormsModule],
  host: { class: 'block' },
  template: `
    <div class="flex items-baseline justify-between gap-3 text-xs">
      <label [for]="fieldId()" class="font-medium text-surface-700">{{ label() }}</label>
      <span
        [id]="fieldId() + '-used'"
        [class]="used() > limit() ? 'font-semibold text-red-700' : 'text-surface-500'"
        >{{ used() }} of {{ limit() }}</span
      >
    </div>
    @if (rows() > 1) {
      <textarea
        [id]="fieldId()"
        [rows]="rows()"
        [attr.aria-describedby]="fieldId() + '-used'"
        [ngModel]="value()"
        (ngModelChange)="value.set($event)"
        [class]="box"
      ></textarea>
    } @else {
      <input
        type="text"
        autocomplete="off"
        [id]="fieldId()"
        [attr.aria-describedby]="fieldId() + '-used'"
        [ngModel]="value()"
        (ngModelChange)="value.set($event)"
        [class]="box"
      />
    }
  `,
})
export class ContentFieldComponent {
  readonly fieldId = input.required<string>();
  readonly label = input.required<string>();
  readonly limit = input.required<number>();
  readonly rows = input(1);
  /** What the limit counts when it is not letters. */
  readonly count = input<number>();
  readonly value = model.required<string>();

  protected readonly used = computed(() => this.count() ?? this.value().trim().length);
  protected readonly box =
    'mt-1 block w-full rounded-lg border border-surface-300 bg-surface-0 px-3 py-2 text-sm text-surface-900 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500';
}
