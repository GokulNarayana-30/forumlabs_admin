import { Component, computed, input, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { CouponCatalog } from './coupons.service';

const SHOWN = 8;

/**
 * Which categories, tests and packages a coupon is for: chosen by name, kept as ids. One that is not sold any more is
 * shown by its id, so that it can be taken out, and it stays until somebody does.
 */
@Component({
  selector: 'app-coupon-scope',
  standalone: true,
  imports: [FormsModule],
  template: `
    <fieldset>
      <legend class="text-xs font-medium text-surface-700">Categories</legend>
      <div class="mt-2 flex flex-wrap gap-2">
        @for (category of categories(); track category.id) {
          <label
            class="flex cursor-pointer items-center gap-2 rounded-full border border-surface-300 px-3 py-1.5 text-sm text-surface-800 hover:bg-surface-50 has-checked:border-primary-500 has-checked:bg-primary-50"
          >
            <input
              type="checkbox"
              class="accent-primary-600"
              [checked]="categoryIds().includes(category.id)"
              (change)="toggleCategory(category.id)"
            />
            {{ category.name }}
          </label>
        }
      </div>
    </fieldset>

    <div class="mt-5">
      <label for="coupon-test-search" class="block text-xs font-medium text-surface-700">
        Tests and packages
      </label>
      @if (chosen().length > 0) {
        <ul class="mt-2 flex flex-wrap gap-2" data-testid="chosen-items">
          @for (item of chosen(); track item.id) {
            <li
              class="flex items-center gap-1 rounded-full border border-primary-500 bg-primary-50 py-1 pl-3 pr-1 text-sm text-surface-800"
            >
              {{ item.name }}
              <button
                type="button"
                class="rounded-full px-2 py-1 text-surface-500 hover:bg-primary-100 hover:text-surface-900 focus:outline-none focus:ring-2 focus:ring-primary-500"
                [attr.aria-label]="'Remove ' + item.name"
                (click)="removeItem(item.id)"
              >
                <i class="pi pi-times text-xs" aria-hidden="true"></i>
              </button>
            </li>
          }
        </ul>
      }
      <input
        id="coupon-test-search"
        type="search"
        autocomplete="off"
        placeholder="Type a name, for example HbA1c"
        [ngModel]="search()"
        (ngModelChange)="search.set($event)"
        class="mt-2 w-full rounded-lg border border-surface-300 p-2 text-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
      />
      @if (search().trim() && catalog()) {
        <ul class="mt-1 divide-y divide-surface-100 rounded-lg border border-surface-200">
          @for (item of matches().slice(0, shown); track item.id) {
            <li>
              <button
                type="button"
                class="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm text-surface-800 hover:bg-surface-50 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-primary-500"
                (click)="addItem(item.id)"
              >
                <span>{{ item.name }}</span>
                <span class="shrink-0 text-xs text-surface-500">
                  {{ item.kind === 'package' ? 'Package' : 'Test' }}
                </span>
              </button>
            </li>
          } @empty {
            <li class="px-3 py-2 text-sm text-surface-500">Nothing else on sale has this name.</li>
          }
          @if (matches().length > shown) {
            <li class="px-3 py-2 text-xs text-surface-500">
              {{ matches().length - shown }} more. Type more of the name.
            </li>
          }
        </ul>
      }
    </div>
  `,
})
export class CouponScopeComponent {
  readonly catalog = input<CouponCatalog | null>(null);
  readonly itemIds = model<string[]>([]);
  readonly categoryIds = model<string[]>([]);

  protected readonly shown = SHOWN;
  protected readonly search = signal('');

  protected readonly categories = computed(() => {
    const known = this.catalog()?.categories ?? [];
    const others = this.categoryIds().filter((id) => !known.some((c) => c.id === id));
    return [...known, ...others.map((id) => ({ id, name: this.nameless(id) }))];
  });

  protected readonly chosen = computed(() =>
    this.itemIds().map((id) => ({
      id,
      name: this.catalog()?.items.find((item) => item.id === id)?.name ?? this.nameless(id),
    })),
  );

  protected readonly matches = computed(() => {
    const text = this.search().trim().toLowerCase();
    const starts = (name: string) => Number(name.toLowerCase().startsWith(text));
    return (this.catalog()?.items ?? [])
      .filter((i) => i.name.toLowerCase().includes(text) && !this.itemIds().includes(i.id))
      .sort((a, b) => starts(b.name) - starts(a.name));
  });

  private nameless(id: string): string {
    return this.catalog() ? `${id} (not sold now)` : id;
  }

  protected addItem(id: string): void {
    this.itemIds.update((ids) => [...ids, id]);
  }

  protected removeItem(id: string): void {
    this.itemIds.update((ids) => ids.filter((other) => other !== id));
  }

  protected toggleCategory(id: string): void {
    this.categoryIds.update((ids) =>
      ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id],
    );
  }
}
