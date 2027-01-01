import { Component, OnInit, computed, inject, input } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { StaffStateService } from '../../core/state/staff-state.service';
import { UiButtonComponent } from '../../shared/ui';
import { EditedContent } from './edited-content';

/** Who looks after what; the API has the same roles. A super admin may do both. */
export const HOME_ROLES = ['marketing', 'catalog_manager'];
export const HELP_ROLES = ['support'];

const TABS = [
  { path: '/content/home', label: 'Home and search', roles: HOME_ROLES },
  { path: '/content/help', label: 'Help questions', roles: HELP_ROLES },
  { path: '/content/guides', label: 'Preparation guides', roles: HELP_ROLES },
];

/** What the three pages have in common: the title, the tabs this person may open, the messages, and Save. */
@Component({
  selector: 'app-content-page',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, UiButtonComponent],
  host: { class: 'block', '(window:beforeunload)': 'askBeforeClosing($event)' },
  template: `
    <div class="admin-page space-y-6">
      <div class="admin-page-header flex">
        <div>
          <h1 class="text-2xl font-bold text-surface-900 tracking-tight">Home &amp; help texts</h1>
          <p class="text-xs text-surface-500">
            What customers see in the app. The website has texts of its own and does not change.
          </p>
        </div>
      </div>

      <nav
        aria-label="Home and help texts"
        class="flex gap-6 overflow-x-auto border-b border-surface-200 text-sm"
      >
        @for (tab of tabs(); track tab.path) {
          <a
            [routerLink]="tab.path"
            routerLinkActive="border-primary-600! text-primary-800"
            ariaCurrentWhenActive="page"
            class="whitespace-nowrap border-b-2 border-transparent px-1 py-3 font-semibold text-surface-600 hover:text-surface-900"
            >{{ tab.label }}</a
          >
        }
      </nav>

      @if (content().error()) {
        <div
          class="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          role="alert"
        >
          {{ content().error() }}
          @if (content().isOutdated()) {
            <ui-button
              label="Load again, without my changes"
              severity="danger"
              size="small"
              [outlined]="true"
              (onClick)="content().load()"
            />
          } @else if (!content().value()) {
            <ui-button
              label="Try again"
              severity="danger"
              size="small"
              [outlined]="true"
              (onClick)="content().load()"
            />
          }
        </div>
      }
      @if (content().success()) {
        <div
          class="sticky top-0 z-10 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700"
          role="status"
        >
          {{ content().success() }}
        </div>
      }
      @if (content().isLoading()) {
        <p class="p-12 text-center text-sm text-surface-500">Loading…</p>
      }

      <!-- What is typed during a save would be lost. -->
      <div class="space-y-6" [inert]="content().isSaving()">
        <ng-content />
      </div>

      @if (content().isChanged()) {
        <div
          data-testid="save-bar"
          class="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary-300 bg-surface-0 p-4 shadow-lg"
        >
          <p class="text-sm font-semibold text-surface-900">Changes that are not saved yet</p>
          <div class="flex gap-2">
            <ui-button
              label="Undo"
              severity="secondary"
              [outlined]="true"
              [disabled]="content().isSaving()"
              (onClick)="content().undo()"
            />
            <ui-button label="Save" [loading]="content().isSaving()" (onClick)="content().save()" />
          </div>
        </div>
      }
    </div>
  `,
})
export class ContentPageComponent<T extends { version: string }> implements OnInit {
  readonly content = input.required<EditedContent<T>>();

  private readonly staff = inject(StaffStateService);
  protected readonly tabs = computed(() => TABS.filter((tab) => this.staff.hasRole(...tab.roles)));

  ngOnInit(): void {
    void this.content().load();
  }

  protected askBeforeClosing(event: BeforeUnloadEvent): void {
    if (this.content().isChanged()) event.preventDefault();
  }
}
