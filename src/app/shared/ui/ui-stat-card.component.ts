import { CommonModule } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { RouterModule } from '@angular/router';

export type StatCardTone = 'purple' | 'amber' | 'red' | 'emerald' | 'neutral';

@Component({
  selector: 'ui-stat-card',
  standalone: true,
  imports: [CommonModule, RouterModule],
  host: { class: 'block h-full' },
  template: `
    @if (link()) {
      <a [routerLink]="link()" [queryParams]="queryParams() ?? undefined" [class]="cardClasses()">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <div
              class="text-xs font-semibold uppercase tracking-wider text-surface-600 leading-snug"
            >
              {{ label() }}
            </div>
            <div [class]="'mt-2 text-2xl font-bold tabular-nums ' + valueClasses()">
              {{ value() }}
            </div>
          </div>
          @if (icon()) {
            <div
              [class]="
                'shrink-0 w-9 h-9 rounded-lg flex items-center justify-center border ' +
                iconBadgeClasses()
              "
              aria-hidden="true"
            >
              <i [class]="icon() + ' text-sm'"></i>
            </div>
          }
        </div>
        @if (hint()) {
          <div class="mt-2 flex items-center justify-between gap-2 text-xs text-surface-600">
            <span class="leading-snug">{{ hint() }}</span>
            <i
              class="pi pi-arrow-right text-[10px] text-primary-700 shrink-0"
              aria-hidden="true"
            ></i>
          </div>
        }
      </a>
    } @else {
      <div [class]="cardClasses()">
        <div class="flex items-start justify-between gap-3">
          <div class="min-w-0">
            <div
              class="text-xs font-semibold uppercase tracking-wider text-surface-600 leading-snug"
            >
              {{ label() }}
            </div>
            <div [class]="'mt-2 text-2xl font-bold tabular-nums ' + valueClasses()">
              {{ value() }}
            </div>
          </div>
          @if (icon()) {
            <div
              [class]="
                'shrink-0 w-9 h-9 rounded-lg flex items-center justify-center border ' +
                iconBadgeClasses()
              "
              aria-hidden="true"
            >
              <i [class]="icon() + ' text-sm'"></i>
            </div>
          }
        </div>
        @if (hint()) {
          <div class="mt-2 text-xs text-surface-600 leading-snug">{{ hint() }}</div>
        }
      </div>
    }
  `,
})
export class UiStatCardComponent {
  readonly label = input.required<string>();
  readonly value = input.required<number | string>();
  readonly hint = input<string | null>(null);
  readonly icon = input<string | null>(null);
  readonly tone = input<StatCardTone>('neutral');
  readonly link = input<string | unknown[] | null>(null);
  readonly queryParams = input<Record<string, string | number | boolean> | null>(null);
  readonly active = input(false);

  readonly cardClasses = computed(() => {
    const base =
      'flex h-full flex-col justify-between rounded-xl border bg-surface-0 p-4 shadow-sm transition-colors text-left';
    const border = this.active()
      ? 'border-primary-600 ring-1 ring-primary-600'
      : 'border-surface-200 hover:border-primary-400';
    return `${base} ${border}`;
  });

  readonly valueClasses = computed(() => {
    switch (this.tone()) {
      case 'red':
        return 'text-red-700';
      case 'amber':
        return 'text-amber-800';
      case 'emerald':
        return 'text-emerald-800';
      case 'purple':
        return 'text-primary-800';
      default:
        return 'text-surface-900';
    }
  });

  readonly iconBadgeClasses = computed(() => {
    switch (this.tone()) {
      case 'red':
        return 'bg-red-50 text-red-700 border-red-200';
      case 'amber':
        return 'bg-amber-50 text-amber-800 border-amber-200';
      case 'emerald':
        return 'bg-emerald-50 text-emerald-800 border-emerald-200';
      case 'purple':
        return 'bg-primary-50 text-primary-800 border-primary-200';
      default:
        return 'bg-surface-100 text-surface-700 border-surface-200';
    }
  });
}
