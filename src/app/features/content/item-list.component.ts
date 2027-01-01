import { Component, computed, input, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CatalogChoice, HomeListItem } from './content.service';
import { ContentRowComponent } from './content-row.component';
import { moved } from './edited-content';

/** The server takes no more. */
const MAX_ITEMS = 20;
/** So many names fit below the box; fewer are shown before anything is typed. */
const CHOICES_SHOWN = 8;

/** The packages or the tests of one part of Home, in the order of the app. */
@Component({
  selector: 'app-item-list',
  standalone: true,
  imports: [FormsModule, ContentRowComponent],
  host: { class: 'block rounded-2xl border border-surface-200 bg-surface-0 shadow-sm' },
  template: `
    <div class="border-b border-surface-200 px-4 py-3">
      <h2 class="text-sm font-semibold text-surface-900">{{ heading() }}</h2>
      <p class="mt-1 text-xs text-surface-600">
        The app shows the first {{ room() }} that are not hidden in the catalog.
      </p>
    </div>
    <ul class="divide-y divide-surface-200">
      @for (row of rows(); track row.item.id) {
        <li>
          <app-content-row
            [name]="row.item.name"
            [note]="row.note"
            [isWarning]="!row.item.active"
            [isFirst]="$first"
            [isLast]="$last"
            (moved)="move(row.item, $event)"
            (removed)="remove(row.item)"
          />
        </li>
      } @empty {
        <li class="px-4 py-3 text-sm text-surface-600">
          Nothing is chosen, so the app leaves this part of Home out.
        </li>
      }
    </ul>
    <div class="border-t border-surface-200 px-4 py-3">
      @if (items().length >= max) {
        <p class="text-xs text-surface-600">{{ max }} is the most. Remove one to add another.</p>
      } @else {
        <label [for]="fieldId" class="block text-xs font-medium text-surface-700">
          Add a {{ kind() }}
        </label>
        <div class="max-w-md">
          <input
            type="search"
            autocomplete="off"
            placeholder="Type a name"
            [id]="fieldId"
            [ngModel]="search()"
            (ngModelChange)="search.set($event)"
            class="mt-1 w-full rounded-lg border border-surface-300 bg-surface-0 px-3 py-2 text-sm text-surface-900 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
          />
        </div>
        <ul class="mt-2 flex flex-wrap gap-2">
          @for (choice of matches().slice(0, shown); track choice.id) {
            <li>
              <button
                type="button"
                (click)="add(choice)"
                [attr.aria-label]="'Add: ' + choice.name"
                class="rounded-full border border-primary-300 px-3 py-1.5 text-left text-xs font-medium text-primary-700 hover:bg-primary-50 focus:outline-none focus:ring-2 focus:ring-primary-500"
              >
                + {{ choice.name }}
              </button>
            </li>
          } @empty {
            @if (search().trim()) {
              <li class="text-xs text-surface-600">
                No other {{ kind() }} on sale has this name. A hidden one has to be shown in the
                catalog first.
              </li>
            }
          }
          @if (matches().length > shown) {
            <li class="self-center text-xs text-surface-600">
              {{ matches().length - shown }} more. Type more of the name.
            </li>
          }
        </ul>
      }
    </div>
  `,
})
export class ItemListComponent {
  /** As in the app. */
  readonly heading = input.required<string>();
  readonly kind = input.required<CatalogChoice['kind']>();
  /** So many of them the app shows. */
  readonly room = input.required<number>();
  readonly catalog = input.required<CatalogChoice[]>();
  readonly items = model.required<HomeListItem[]>();

  protected readonly max = MAX_ITEMS;
  protected readonly shown = CHOICES_SHOWN;
  protected readonly search = signal('');

  protected get fieldId(): string {
    return `add-${this.kind()}`;
  }

  protected readonly rows = computed(() => {
    let seen = 0;
    return this.items().map((item) => ({
      item,
      note: !item.active
        ? 'Hidden in the catalog'
        : ++seen > this.room()
          ? `After the first ${this.room()}`
          : '',
    }));
  });

  protected readonly matches = computed(() => {
    const chosen = new Set(this.items().map((item) => item.id));
    const choices = this.catalog().filter((c) => c.kind === this.kind() && !chosen.has(c.id));
    const text = this.search().trim().toLowerCase();
    if (!text) return choices.length > CHOICES_SHOWN ? [] : choices;
    const starts = (name: string) => Number(name.toLowerCase().startsWith(text));
    return choices
      .filter((choice) => choice.name.toLowerCase().includes(text))
      .sort((a, b) => starts(b.name) - starts(a.name));
  });

  protected add({ id, name }: CatalogChoice): void {
    // A double click still finds the button, but adds it once.
    if (this.items().some((item) => item.id === id)) return;
    this.items.update((items) => [...items, { id, name, active: true }]);
    this.search.set('');
  }

  protected move({ id }: HomeListItem, by: 1 | -1): void {
    this.items.update((items) => moved(items, (item) => item.id === id, by));
  }

  protected remove({ id }: HomeListItem): void {
    this.items.update((items) => items.filter((item) => item.id !== id));
  }
}
