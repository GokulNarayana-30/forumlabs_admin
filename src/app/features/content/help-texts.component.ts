import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { UiButtonComponent } from '../../shared/ui';
import type { HasUnsavedChanges } from '../lab/guards/unsaved-ranges.guard';
import { ContentFieldComponent } from './content-field.component';
import { ContentPageComponent } from './content-page.component';
import { ContentRowComponent } from './content-row.component';
import { ContentService, Faq, FaqTopic, Faqs } from './content.service';
import { EditedContent, changed, focusSoon, moved, textProblem } from './edited-content';

/** The headings of Help, in the order of the app. */
const TOPICS: { topic: FaqTopic; heading: string }[] = [
  { topic: 'booking', heading: 'Booking' },
  { topic: 'payment', heading: 'Payment' },
  { topic: 'collection', heading: 'Collection' },
  { topic: 'reports', heading: 'Reports' },
];

/** The server has the same limits. */
const LIMITS = { faqs: 60, question: 150, answer: 1000 };

/** The questions and answers under Help in the app. */
@Component({
  selector: 'app-help-texts',
  standalone: true,
  imports: [
    FormsModule,
    ContentFieldComponent,
    ContentPageComponent,
    ContentRowComponent,
    UiButtonComponent,
  ],
  host: { class: 'block' },
  template: `
    <app-content-page [content]="content">
      @if (content.value()) {
        @for (group of groups(); track group.topic) {
          <section
            [attr.data-testid]="group.topic"
            class="rounded-2xl border border-surface-200 bg-surface-0 shadow-sm"
          >
            <h2
              class="border-b border-surface-200 px-4 py-3 text-sm font-semibold text-surface-900"
            >
              {{ group.heading }}
            </h2>
            <ul class="divide-y divide-surface-200">
              @for (faq of group.faqs; track faq.id) {
                <li>
                  <app-content-row
                    [name]="nameOf(faq)"
                    [note]="faq.active ? '' : 'Hidden'"
                    [isFirst]="$first"
                    [isLast]="$last"
                    (moved)="move(faq, $event)"
                    (removed)="remove(faq)"
                  >
                    <ui-button
                      action
                      size="small"
                      [text]="true"
                      [label]="openId() === faq.id ? 'Close' : 'Edit'"
                      [ariaLabel]="(openId() === faq.id ? 'Close: ' : 'Edit: ') + nameOf(faq)"
                      (onClick)="openId.set(openId() === faq.id ? '' : faq.id)"
                    />
                    <ui-button
                      action
                      size="small"
                      severity="secondary"
                      [text]="true"
                      [label]="faq.active ? 'Hide' : 'Show'"
                      [ariaLabel]="(faq.active ? 'Hide: ' : 'Show: ') + nameOf(faq)"
                      (onClick)="change(faq, { active: !faq.active })"
                    />
                    @if (openId() === faq.id) {
                      <div class="mt-3 max-w-2xl space-y-4 pb-2" data-testid="entry-form">
                        <app-content-field
                          label="Question"
                          [fieldId]="faq.id + '-question'"
                          [limit]="limits.question"
                          [value]="faq.question"
                          (valueChange)="change(faq, { question: $event })"
                        />
                        <app-content-field
                          label="Answer"
                          [fieldId]="faq.id + '-answer'"
                          [rows]="5"
                          [limit]="limits.answer"
                          [value]="faq.answer"
                          (valueChange)="change(faq, { answer: $event })"
                        />
                        <div>
                          <label
                            [for]="faq.id + '-topic'"
                            class="block text-xs font-medium text-surface-700"
                            >Under the heading</label
                          >
                          <select
                            [id]="faq.id + '-topic'"
                            [ngModel]="faq.topic"
                            (ngModelChange)="setTopic(faq, $event)"
                            class="mt-1 rounded-lg border border-surface-300 bg-surface-0 px-3 py-2 text-sm text-surface-900"
                          >
                            @for (option of topics; track option.topic) {
                              <option [value]="option.topic">{{ option.heading }}</option>
                            }
                          </select>
                        </div>
                      </div>
                    }
                  </app-content-row>
                </li>
              } @empty {
                <li class="px-4 py-3 text-sm text-surface-600">
                  There are no questions, so the app leaves this heading out.
                </li>
              }
            </ul>
            <div class="border-t border-surface-200 px-4 py-3">
              <ui-button
                label="Add a question"
                icon="pi pi-plus"
                size="small"
                [outlined]="true"
                [ariaLabel]="'Add a question under ' + group.heading"
                [disabled]="isFull()"
                (onClick)="add(group.topic)"
              />
            </div>
          </section>
        }
      }
    </app-content-page>
  `,
})
export class HelpTextsComponent implements HasUnsavedChanges {
  private readonly service = inject(ContentService);

  protected readonly topics = TOPICS;
  protected readonly limits = LIMITS;
  /** The question whose form is open. */
  protected readonly openId = signal('');

  protected readonly content = new EditedContent<Faqs>({
    load: () => this.service.getFaqs(),
    save: (faqs) => this.service.saveFaqs(faqs),
    problem: ({ faqs }) => {
      for (const faq of faqs) {
        const problem =
          textProblem(this.nameOf(faq), 'the question', faq.question, LIMITS.question) ||
          textProblem(this.nameOf(faq), 'the answer', faq.answer, LIMITS.answer);
        if (problem) return (this.openId.set(faq.id), problem);
      }
      return '';
    },
    refused: ({ faqs }, _list, index) => {
      this.openId.set(faqs[index].id);
      return this.nameOf(faqs[index]);
    },
  });

  private readonly faqs = computed(() => this.content.value()?.faqs ?? []);
  protected readonly groups = computed(() =>
    TOPICS.map((t) => ({ ...t, faqs: this.faqs().filter((faq) => faq.topic === t.topic) })),
  );
  protected readonly isFull = computed(() => this.faqs().length >= LIMITS.faqs);

  canDeactivate(): boolean {
    return this.content.canLeave();
  }

  protected nameOf(faq: Faq): string {
    return faq.question.trim() || 'New question';
  }

  protected add(topic: FaqTopic): void {
    const id = `faq-${crypto.randomUUID()}`;
    const faq = { id, topic, question: '', answer: '', active: true };
    this.content.change({ faqs: [...this.faqs(), faq] });
    this.openId.set(id);
    focusSoon(`${id}-question`);
  }

  protected change({ id }: Faq, patch: Partial<Faq>): void {
    this.content.change({ faqs: changed(this.faqs(), id, patch) });
  }

  /** The question goes to another part of the page, and the person goes with it. */
  protected setTopic(faq: Faq, topic: FaqTopic): void {
    this.change(faq, { topic });
    focusSoon(`${faq.id}-topic`);
  }

  protected move({ id, topic }: Faq, by: 1 | -1): void {
    const faqs = moved(
      this.faqs(),
      (faq) => faq.id === id,
      by,
      (faq) => faq.topic === topic,
    );
    this.content.change({ faqs });
  }

  protected remove({ id }: Faq): void {
    this.content.change({ faqs: this.faqs().filter((faq) => faq.id !== id) });
  }
}
