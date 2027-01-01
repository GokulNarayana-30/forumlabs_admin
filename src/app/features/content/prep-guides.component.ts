import { Component, computed, inject, signal } from '@angular/core';
import { UiButtonComponent } from '../../shared/ui';
import type { HasUnsavedChanges } from '../lab/guards/unsaved-ranges.guard';
import { ContentFieldComponent } from './content-field.component';
import { ContentPageComponent } from './content-page.component';
import { ContentRowComponent } from './content-row.component';
import { ContentService, PrepGuide, PrepGuides } from './content.service';
import { EditedContent, changed, focusSoon, moved, textProblem } from './edited-content';

/** The server has the same limits. */
const LIMITS = { guides: 20, title: 60, summary: 120, tips: 12, tip: 300 };

/** One tip per line. Empty lines stay while somebody is typing. */
const tipsOf = (guide: PrepGuide) => guide.items.map((tip) => tip.trim()).filter(Boolean);

/** How to get ready for a test: the preparation guides of the app. */
@Component({
  selector: 'app-prep-guides',
  standalone: true,
  imports: [ContentFieldComponent, ContentPageComponent, ContentRowComponent, UiButtonComponent],
  host: { class: 'block' },
  template: `
    <app-content-page [content]="content">
      @if (content.value()) {
        <section class="rounded-2xl border border-surface-200 bg-surface-0 shadow-sm">
          <h2 class="border-b border-surface-200 px-4 py-3 text-sm font-semibold text-surface-900">
            Preparation guides
          </h2>
          <ul class="divide-y divide-surface-200">
            @for (guide of guides(); track guide.id) {
              <li>
                <app-content-row
                  [name]="nameOf(guide)"
                  [note]="guide.active ? '' : 'Hidden'"
                  [isFirst]="$first"
                  [isLast]="$last"
                  (moved)="move(guide, $event)"
                  (removed)="remove(guide)"
                >
                  <ui-button
                    action
                    size="small"
                    [text]="true"
                    [label]="openId() === guide.id ? 'Close' : 'Edit'"
                    [ariaLabel]="(openId() === guide.id ? 'Close: ' : 'Edit: ') + nameOf(guide)"
                    (onClick)="openId.set(openId() === guide.id ? '' : guide.id)"
                  />
                  <ui-button
                    action
                    size="small"
                    severity="secondary"
                    [text]="true"
                    [label]="guide.active ? 'Hide' : 'Show'"
                    [ariaLabel]="(guide.active ? 'Hide: ' : 'Show: ') + nameOf(guide)"
                    (onClick)="change(guide, { active: !guide.active })"
                  />
                  @if (openId() === guide.id) {
                    <div class="mt-3 max-w-2xl space-y-4 pb-2" data-testid="entry-form">
                      <app-content-field
                        label="Title"
                        [fieldId]="guide.id + '-title'"
                        [limit]="limits.title"
                        [value]="guide.title"
                        (valueChange)="change(guide, { title: $event })"
                      />
                      <app-content-field
                        label="Short text below the title"
                        [fieldId]="guide.id + '-summary'"
                        [limit]="limits.summary"
                        [value]="guide.summary"
                        (valueChange)="change(guide, { summary: $event })"
                      />
                      <app-content-field
                        label="Tips, each on its own line"
                        [fieldId]="guide.id + '-tips'"
                        [rows]="7"
                        [limit]="limits.tips"
                        [count]="tipsOf(guide).length"
                        [value]="
                          guide.items.join(
                            '
'
                          )
                        "
                        (valueChange)="
                          change(guide, {
                            items:
                              $event.split(
                                '
'
                              ),
                          })
                        "
                      />
                    </div>
                  }
                </app-content-row>
              </li>
            } @empty {
              <li class="px-4 py-3 text-sm text-surface-600">There are no guides in the app.</li>
            }
          </ul>
          <div class="border-t border-surface-200 px-4 py-3">
            <ui-button
              label="Add a guide"
              icon="pi pi-plus"
              size="small"
              [outlined]="true"
              [disabled]="guides().length >= limits.guides"
              (onClick)="add()"
            />
          </div>
        </section>
      }
    </app-content-page>
  `,
})
export class PrepGuidesComponent implements HasUnsavedChanges {
  private readonly service = inject(ContentService);

  protected readonly limits = LIMITS;
  protected readonly tipsOf = tipsOf;
  /** The guide whose form is open. */
  protected readonly openId = signal('');

  protected readonly content = new EditedContent<PrepGuides>({
    load: () => this.service.getPrepGuides(),
    save: ({ version, guides }) =>
      this.service.savePrepGuides({
        version,
        guides: guides.map((guide) => ({ ...guide, items: tipsOf(guide) })),
      }),
    problem: ({ guides }) => {
      for (const guide of guides) {
        const name = this.nameOf(guide);
        const tips = tipsOf(guide);
        const problem =
          textProblem(name, 'the title', guide.title, LIMITS.title) ||
          textProblem(name, 'the short text', guide.summary, LIMITS.summary) ||
          (tips.length < 1 || tips.length > LIMITS.tips
            ? `“${name}”: write 1 to ${LIMITS.tips} tips. There are ${tips.length} now.`
            : '') ||
          tips.map((tip) => textProblem(name, 'one tip', tip, LIMITS.tip)).find(Boolean);
        if (problem) return (this.openId.set(guide.id), problem);
      }
      return '';
    },
    refused: ({ guides }, _list, index) => {
      this.openId.set(guides[index].id);
      return this.nameOf(guides[index]);
    },
  });

  protected readonly guides = computed(() => this.content.value()?.guides ?? []);

  canDeactivate(): boolean {
    return this.content.canLeave();
  }

  protected nameOf(guide: PrepGuide): string {
    return guide.title.trim() || 'New guide';
  }

  protected add(): void {
    const id = `guide-${crypto.randomUUID()}`;
    const guide = { id, title: '', summary: '', items: [], active: true };
    this.content.change({ guides: [...this.guides(), guide] });
    this.openId.set(id);
    focusSoon(`${id}-title`);
  }

  protected change({ id }: PrepGuide, patch: Partial<PrepGuide>): void {
    this.content.change({ guides: changed(this.guides(), id, patch) });
  }

  protected move({ id }: PrepGuide, by: 1 | -1): void {
    this.content.change({ guides: moved(this.guides(), (guide) => guide.id === id, by) });
  }

  protected remove({ id }: PrepGuide): void {
    this.content.change({ guides: this.guides().filter((guide) => guide.id !== id) });
  }
}
