import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { UiButtonComponent } from '../../shared/ui';
import type { HasUnsavedChanges } from '../lab/guards/unsaved-ranges.guard';
import { ContentPageComponent } from './content-page.component';
import { ContentRowComponent } from './content-row.component';
import { CatalogChoice, ContentService, HomeLists } from './content.service';
import { EditedContent, moved } from './edited-content';
import { ItemListComponent } from './item-list.component';

/** The server has the same limits. */
const MAX_SEARCHES = 10;
const SEARCH_LETTERS = { min: 2, max: 40 };

const isListed = (searches: string[], search: string) =>
  searches.some((other) => other.toLowerCase() === search.toLowerCase());

/** The packages and tests on Home of the app, and the searches it suggests. */
@Component({
  selector: 'app-home-lists',
  standalone: true,
  imports: [
    FormsModule,
    ContentPageComponent,
    ContentRowComponent,
    ItemListComponent,
    UiButtonComponent,
  ],
  host: { class: 'block' },
  template: `
    <app-content-page [content]="content">
      @if (content.value(); as lists) {
        <app-item-list
          heading="Popular health checkups"
          kind="package"
          [room]="6"
          [catalog]="catalog()"
          [items]="lists.popular"
          (itemsChange)="content.change({ popular: $event })"
        />
        <app-item-list
          heading="Top tests"
          kind="test"
          [room]="5"
          [catalog]="catalog()"
          [items]="lists.top_tests"
          (itemsChange)="content.change({ top_tests: $event })"
        />

        <section
          data-testid="searches"
          class="rounded-2xl border border-surface-200 bg-surface-0 shadow-sm"
        >
          <div class="border-b border-surface-200 px-4 py-3">
            <h2 class="text-sm font-semibold text-surface-900">Popular searches</h2>
            <p class="mt-1 text-xs text-surface-600">
              Customers tap one on the search page instead of typing it.
            </p>
          </div>
          <ul class="divide-y divide-surface-200">
            @for (search of lists.popular_searches; track search) {
              <li>
                <app-content-row
                  [name]="search"
                  [note]="foundText(search)"
                  [isWarning]="found()[search] === 0"
                  [isFirst]="$first"
                  [isLast]="$last"
                  (moved)="moveSearch(search, $event)"
                  (removed)="removeSearch(search)"
                />
              </li>
            } @empty {
              <li class="px-4 py-3 text-sm text-surface-600">
                There are none, so the app leaves this part of the search page out.
              </li>
            }
          </ul>
          <form (ngSubmit)="addSearch()" class="border-t border-surface-200 px-4 py-3">
            @if (lists.popular_searches.length >= maxSearches) {
              <p class="text-xs text-surface-600">
                {{ maxSearches }} is the most. Remove one to add another.
              </p>
            } @else {
              <label for="add-search" class="block text-xs font-medium text-surface-700">
                Add a search
              </label>
              <div class="mt-1 flex flex-wrap items-center gap-2">
                <div class="min-w-0 max-w-md flex-1 basis-60">
                  <input
                    id="add-search"
                    name="search"
                    type="text"
                    autocomplete="off"
                    placeholder="For example Thyroid"
                    [ngModel]="typed()"
                    (ngModelChange)="typed.set($event)"
                    class="w-full rounded-lg border border-surface-300 bg-surface-0 px-3 py-2 text-sm text-surface-900 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
                  />
                </div>
                <ui-button label="Add" [outlined]="true" (onClick)="addSearch()" />
              </div>
              @if (searchProblem()) {
                <p class="mt-2 text-xs text-red-700" role="alert">{{ searchProblem() }}</p>
              }
            }
          </form>
        </section>
      }
    </app-content-page>
  `,
})
export class HomeListsComponent implements HasUnsavedChanges {
  private readonly service = inject(ContentService);

  protected readonly catalog = signal<CatalogChoice[]>([]);
  protected readonly typed = signal('');
  protected readonly searchProblem = signal('');
  /** How much a customer finds with each search, as far as it is known. */
  protected readonly found = signal<Record<string, number>>({});

  protected readonly maxSearches = MAX_SEARCHES;

  protected readonly content = new EditedContent<HomeLists>({
    load: async () => {
      const [lists, catalog] = await Promise.all([
        this.service.getHomeLists(),
        this.service.getCatalog(),
      ]);
      this.catalog.set(catalog);
      void this.count(lists.popular_searches);
      return lists;
    },
    save: (lists) => this.service.saveHomeLists(lists),
    problem: ({ popular_searches }) => {
      const search = this.typed().trim();
      return search && !isListed(popular_searches, search)
        ? `“${search}” is not in the list of searches yet. Press Add, or empty the box.`
        : '';
    },
    refused: (lists, list, index) =>
      list === 'popular_searches'
        ? lists.popular_searches[index]
        : lists[list as 'popular' | 'top_tests'][index].name,
  });

  private readonly searches = computed(() => this.content.value()?.popular_searches ?? []);

  canDeactivate(): boolean {
    return this.content.canLeave();
  }

  protected foundText(search: string): string {
    const count = this.found()[search];
    return count === undefined ? '' : count === 0 ? 'Finds nothing' : `Finds ${count}`;
  }

  protected moveSearch(search: string, by: 1 | -1): void {
    this.setSearches(moved(this.searches(), (other) => other === search, by));
  }

  protected removeSearch(search: string): void {
    this.setSearches(this.searches().filter((other) => other !== search));
  }

  protected addSearch(): void {
    const searches = this.searches();
    const search = this.typed().trim();
    this.searchProblem.set(
      search.length < SEARCH_LETTERS.min || search.length > SEARCH_LETTERS.max
        ? `Write ${SEARCH_LETTERS.min} to ${SEARCH_LETTERS.max} letters.`
        : isListed(searches, search)
          ? `“${search}” is in the list already.`
          : '',
    );
    if (this.searchProblem()) return;
    this.setSearches([...searches, search]);
    this.typed.set('');
    void this.count([search]);
  }

  private setSearches(popular_searches: string[]): void {
    this.content.change({ popular_searches });
  }

  /** Only a help for staff: when it fails, nothing is said about the search. */
  private async count(searches: string[]): Promise<void> {
    await Promise.allSettled(
      searches.map(async (search) => {
        const count = await this.service.countResults(search);
        this.found.update((found) => ({ ...found, [search]: count }));
      }),
    );
  }
}
