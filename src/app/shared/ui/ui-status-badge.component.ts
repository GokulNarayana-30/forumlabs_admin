import { Component, computed, input } from '@angular/core';

export interface StatusAppearance {
  label: string;
  classes: string;
  icon?: string;
}

const STATUS_MAP: Record<string, StatusAppearance> = {
  // Result reference flags
  normal: {
    label: 'Normal',
    classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  low: {
    label: 'Low',
    classes: 'bg-amber-50 text-amber-900 border-amber-300',
  },
  high: {
    label: 'High',
    classes: 'bg-amber-50 text-amber-900 border-amber-300',
  },
  critical_low: {
    label: 'Critical Low',
    classes: 'bg-red-700 text-surface-0 border-red-700 font-semibold',
    icon: 'pi pi-exclamation-triangle',
  },
  critical_high: {
    label: 'Critical High',
    classes: 'bg-red-700 text-surface-0 border-red-700 font-semibold',
    icon: 'pi pi-exclamation-triangle',
  },
  not_assessed: {
    label: 'Not assessed',
    classes: 'bg-surface-0 text-surface-700 border-surface-300',
  },

  // Lab work item & queue states
  pending: {
    label: 'Pending',
    classes: 'bg-surface-100 text-surface-800 border-surface-300',
  },
  in_progress: {
    label: 'In progress',
    classes: 'bg-sky-50 text-sky-900 border-sky-200',
  },
  entered: {
    label: 'Entered',
    classes: 'bg-sky-50 text-sky-900 border-sky-200',
  },
  ready_for_verify: {
    label: 'Ready to verify',
    classes: 'bg-primary-50 text-primary-800 border-primary-200',
  },
  partially_signed: {
    label: 'Partially signed',
    classes: 'bg-amber-50 text-amber-900 border-amber-300',
  },
  signed: {
    label: 'Signed',
    classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  signed_missing_report: {
    label: 'Report not created',
    classes: 'bg-amber-50 text-amber-900 border-amber-300 font-semibold',
    icon: 'pi pi-exclamation-triangle',
  },
  draft_ready: {
    label: 'Draft ready',
    classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },

  // Approval / parameter setup states
  approved: {
    label: 'Approved',
    classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  unverified: {
    label: 'Not checked by pathologist',
    classes: 'bg-amber-50 text-amber-900 border-amber-300',
  },
  partial: {
    label: 'Partially verified',
    classes: 'bg-amber-50 text-amber-900 border-amber-300',
  },
  not_setup: {
    label: 'Not set up',
    classes: 'bg-surface-100 text-surface-700 border-surface-300',
  },

  // Sample lifecycle stages
  generated: {
    label: 'Generated',
    classes: 'bg-surface-100 text-surface-700 border-surface-300',
  },
  collected: {
    label: 'Collected',
    classes: 'bg-sky-50 text-sky-900 border-sky-200',
  },
  handed_over: {
    label: 'In transit / Handed over',
    classes: 'bg-amber-50 text-amber-900 border-amber-300',
  },
  received_by_lab: {
    label: 'Received at lab',
    classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  processing: {
    label: 'Processing',
    classes: 'bg-primary-50 text-primary-800 border-primary-200',
  },
  report_ready: {
    label: 'Report ready',
    classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  recollection_required: {
    label: 'Recollection required',
    classes: 'bg-red-700 text-surface-0 border-red-700 font-semibold',
  },
  rejected: {
    label: 'Rejected',
    classes: 'bg-red-50 text-red-800 border-red-200',
  },

  // Report statuses
  draft: {
    label: 'Draft',
    classes: 'bg-amber-50 text-amber-900 border-amber-300',
  },
  released: {
    label: 'Released',
    classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  withdrawn: {
    label: 'Withdrawn',
    classes: 'bg-surface-100 text-surface-700 border-surface-300',
  },
  replaced: {
    label: 'Replaced',
    classes: 'bg-surface-100 text-surface-700 border-surface-300',
  },

  // Calculation & misc flags
  calculated: {
    label: 'Calculated',
    classes: 'bg-primary-50 text-primary-800 border-primary-200',
  },
  critical: {
    label: 'Critical',
    classes: 'bg-red-700 text-surface-0 border-red-700 font-semibold',
    icon: 'pi pi-exclamation-triangle',
  },
};

export function resolveStatusAppearance(
  rawStatus: string | null | undefined,
  labelOverride?: string | null,
): StatusAppearance {
  const key = (rawStatus ?? '').trim().toLowerCase();
  const mapped = STATUS_MAP[key];
  if (mapped) {
    return labelOverride ? { ...mapped, label: labelOverride } : mapped;
  }
  const normalized = (rawStatus ?? '').trim().replace(/[_-]+/g, ' ');
  const fallbackLabel =
    labelOverride ||
    (normalized
      ? normalized.charAt(0).toUpperCase() + normalized.slice(1).toLowerCase()
      : 'Unknown');
  return {
    label: fallbackLabel,
    classes: 'bg-surface-100 text-surface-800 border-surface-300',
  };
}

@Component({
  selector: 'ui-status-badge',
  standalone: true,
  template: `
    <span
      [class]="
        'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium border whitespace-nowrap ' +
        appearance().classes +
        ' ' +
        styleClass()
      "
    >
      @if (appearance().icon) {
        <i [class]="appearance().icon + ' text-[11px]'" aria-hidden="true"></i>
      }
      <span>{{ appearance().label }}</span>
    </span>
  `,
})
export class UiStatusBadgeComponent {
  readonly status = input<string | null | undefined>('');
  readonly label = input<string | null | undefined>(null);
  readonly styleClass = input('');

  readonly appearance = computed(() => resolveStatusAppearance(this.status(), this.label()));
}
