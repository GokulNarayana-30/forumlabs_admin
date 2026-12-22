import { Component, computed, input } from '@angular/core';

export function formatShortGender(gender: string | null | undefined): string | null {
  const g = (gender ?? '').trim().toLowerCase();
  if (!g) {
    return null;
  }
  if (g === 'male' || g === 'm') {
    return 'M';
  }
  if (g === 'female' || g === 'f') {
    return 'F';
  }
  return g.charAt(0).toUpperCase() + g.slice(1);
}

@Component({
  selector: 'ui-patient-cell',
  standalone: true,
  template: `
    <div class="min-w-0">
      <div class="font-medium text-surface-900 leading-snug truncate" [title]="name() || ''">
        {{ name() || 'Unnamed patient' }}
      </div>
      @if (metaLine()) {
        <div class="text-xs text-surface-600 mt-0.5 tabular-nums truncate">
          {{ metaLine() }}
        </div>
      }
    </div>
  `,
})
export class UiPatientCellComponent {
  readonly name = input<string | null | undefined>('');
  readonly ageLabel = input<string | null | undefined>(null);
  readonly gender = input<string | null | undefined>(null);
  readonly patientCode = input<string | null | undefined>(null);

  readonly metaLine = computed(() => {
    const parts: string[] = [];
    const code = (this.patientCode() ?? '').trim();
    if (code) {
      parts.push(code);
    }
    const age = (this.ageLabel() ?? '').trim();
    const g = formatShortGender(this.gender());
    if (age && g) {
      parts.push(`${age} · ${g}`);
    } else if (age) {
      parts.push(age);
    } else if (g) {
      parts.push(g);
    }
    return parts.join(' · ');
  });
}
