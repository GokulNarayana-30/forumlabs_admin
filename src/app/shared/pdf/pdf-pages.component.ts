import {
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { PdfDisplayError, PdfRendererService } from './pdf-renderer.service';

/** One PDF to show. Give a new object to load it again, also when the address is the same. */
export interface PdfSource {
  readonly url: string;
}

const ZOOM_STEPS = [100, 150, 200, 300] as const;

/**
 * Shows every page of a PDF. `shown` fires only when all pages are complete, `failed` when they are
 * not; both name the source they are about. Nothing fires for a source that was replaced meanwhile.
 */
@Component({
  selector: 'app-pdf-pages',
  standalone: true,
  template: `
    <div
      class="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-surface-200 bg-white text-xs text-surface-600"
    >
      <span aria-live="polite" data-testid="pdf-state">{{ stateText() }}</span>
      <span class="inline-flex items-center gap-1">
        <button
          type="button"
          aria-label="Smaller"
          class="rounded px-2 py-1 hover:bg-surface-100 disabled:opacity-40"
          [disabled]="step() === 0"
          (click)="step.set(step() - 1)"
        >
          <i class="pi pi-search-minus" aria-hidden="true"></i>
        </button>
        <span class="w-10 text-center">{{ zoom() }}%</span>
        <button
          type="button"
          aria-label="Larger"
          class="rounded px-2 py-1 hover:bg-surface-100 disabled:opacity-40"
          [disabled]="step() === lastStep"
          (click)="step.set(step() + 1)"
        >
          <i class="pi pi-search-plus" aria-hidden="true"></i>
        </button>
      </span>
    </div>
    <div
      class="h-[28rem] overflow-auto bg-surface-100 p-2"
      role="region"
      tabindex="0"
      [attr.aria-label]="label()"
      [attr.aria-busy]="state() === 'drawing'"
    >
      <div #host class="flex flex-col gap-2" [style.width.%]="zoom()"></div>
    </div>
  `,
  host: { class: 'block w-full' },
})
export class PdfPagesComponent {
  private readonly renderer = inject(PdfRendererService);

  readonly source = input.required<PdfSource>();
  readonly label = input.required<string>();
  readonly shown = output<PdfSource>();
  readonly failed = output<{ source: PdfSource; message: string }>();

  protected readonly state = signal<'drawing' | 'shown' | 'failed'>('drawing');
  protected readonly pages = signal(0);
  protected readonly stateText = computed(() => {
    switch (this.state()) {
      case 'drawing':
        return 'Loading the pages…';
      case 'failed':
        return 'Not shown';
      case 'shown':
        return this.pages() === 1 ? '1 page' : `${this.pages()} pages`;
    }
  });

  protected readonly step = signal(0);
  protected readonly lastStep = ZOOM_STEPS.length - 1;
  protected readonly zoom = computed(() => ZOOM_STEPS[this.step()] ?? 100);

  private readonly host = viewChild<ElementRef<HTMLElement>>('host');

  constructor() {
    effect((onCleanup) => {
      const source = this.source();
      const host = this.host()?.nativeElement;
      if (!host) return;
      const run = new AbortController();
      onCleanup(() => run.abort());
      untracked(() => void this.draw(source, host, run.signal));
    });
  }

  private async draw(source: PdfSource, host: HTMLElement, signal: AbortSignal): Promise<void> {
    host.replaceChildren();
    this.pages.set(0);
    this.state.set('drawing');
    try {
      await this.renderer.draw(source.url, signal, (canvas, page, pages) => {
        if (signal.aborted) return;
        canvas.className = 'block h-auto w-full bg-white shadow-sm';
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', `Page ${page} of ${pages}`);
        host.append(canvas);
        this.pages.set(pages);
      });
      if (signal.aborted) return;
      this.state.set('shown');
      this.shown.emit(source);
    } catch (error: unknown) {
      if (signal.aborted) return;
      host.replaceChildren();
      this.state.set('failed');
      const problem = error instanceof PdfDisplayError ? error : new PdfDisplayError('viewer');
      this.failed.emit({ source, message: problem.message });
    }
  }
}
