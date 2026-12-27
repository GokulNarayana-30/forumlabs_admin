import { Component, computed, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';

/** `+91` and 10 digits, as the server takes it. */
export const INDIAN_MOBILE = /^\+91[6-9][0-9]{9}$/;

/** An Indian mobile number: `+91` is fixed in front, only the 10 digits are typed. */
@Component({
  selector: 'app-phone-box',
  standalone: true,
  imports: [FormsModule],
  host: { class: 'block' },
  template: `
    <div
      class="mt-1 flex w-full rounded-lg border border-surface-300 bg-surface-0 text-xs text-surface-900 focus-within:border-primary-500 focus-within:ring-1 focus-within:ring-primary-500"
    >
      <span
        data-testid="phone-prefix"
        class="select-none rounded-l-lg border-r border-surface-300 bg-surface-50 px-3 py-2 font-medium text-surface-700"
        aria-hidden="true"
        >+91</span
      >
      <input
        [id]="boxId()"
        type="tel"
        inputmode="numeric"
        autocomplete="off"
        placeholder="9876543210"
        maxlength="10"
        aria-label="Phone number, 10 digits after +91"
        [ngModel]="digits()"
        (ngModelChange)="changed.emit(withPrefix($event))"
        [disabled]="disabled()"
        class="block w-full rounded-r-lg bg-transparent p-2 focus:outline-none"
      />
    </div>
  `,
})
export class PhoneBoxComponent {
  readonly boxId = input.required<string>();
  /** The full number, or empty. */
  readonly phone = input.required<string>();
  readonly disabled = input(false);
  readonly changed = output<string>();

  readonly digits = computed(() => this.phone().replace(/^\+91/, ''));

  /** Keeps digits only (a pasted +91 or spaces are dropped), at most 10. */
  withPrefix(typed: string): string {
    let digits = (typed ?? '').replace(/\D/g, '');
    if (digits.length > 10 && digits.startsWith('91')) digits = digits.slice(2);
    digits = digits.slice(0, 10);
    return digits ? `+91${digits}` : '';
  }
}
