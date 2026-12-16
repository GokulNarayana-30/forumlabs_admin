import { CommonModule } from '@angular/common';
import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { RouterModule } from '@angular/router';
import { errorText } from '../../../core/api/error-text';
import { LabsService, type LabRecord } from '../services/labs.service';

@Component({
  selector: 'app-my-lab',
  standalone: true,
  imports: [CommonModule, RouterModule],
  template: `
    <div class="admin-page space-y-6">
      <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 class="text-xl font-bold text-surface-900">My lab</h2>
          <p class="text-xs text-surface-500">
            Read-only profile for your registered diagnostic lab.
          </p>
        </div>

        <a
          routerLink="/my-lab/staff"
          class="inline-flex items-center gap-1.5 rounded-full bg-primary-600 px-4 py-2 text-xs font-medium text-surface-0 hover:bg-primary-700"
        >
          <span>Manage Staff</span>
        </a>
      </div>

      @if (errorMessage()) {
        <div class="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700">
          {{ errorMessage() }}
        </div>
      }

      @if (loading()) {
        <div class="p-8 text-center text-xs text-surface-500">Loading lab profile...</div>
      } @else if (lab(); as current) {
        <div class="rounded-2xl border border-surface-200 bg-surface-0 p-6 shadow-sm space-y-4">
          <div class="flex items-center justify-between border-b border-surface-200 pb-4">
            <div>
              <h3 class="text-lg font-semibold text-surface-900">{{ current.name }}</h3>
              <span class="text-xs font-mono text-surface-500">{{ current.code }}</span>
            </div>
            <span
              class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border"
              [class]="
                current.active
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-red-50 text-red-700 border-red-200'
              "
            >
              {{ current.active ? 'Active' : 'Inactive' }}
            </span>
          </div>

          <dl class="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
            <div>
              <dt class="text-surface-500 font-medium">City</dt>
              <dd class="mt-1 text-surface-900">{{ current.city || '—' }}</dd>
            </div>
            <div>
              <dt class="text-surface-500 font-medium">Staff Accounts</dt>
              <dd class="mt-1 text-surface-900">{{ current.staff_count }}</dd>
            </div>
            <div>
              <dt class="text-surface-500 font-medium">Address</dt>
              <dd class="mt-1 text-surface-900">{{ current.address || '—' }}</dd>
            </div>
            <div>
              <dt class="text-surface-500 font-medium">Primary Contact</dt>
              <dd class="mt-1 text-surface-900">{{ current.contact_name || '—' }}</dd>
            </div>
            <div>
              <dt class="text-surface-500 font-medium">Contact Phone</dt>
              <dd class="mt-1 text-surface-900">{{ current.contact_phone || '—' }}</dd>
            </div>
            <div>
              <dt class="text-surface-500 font-medium">Contact Email</dt>
              <dd class="mt-1 text-surface-900">{{ current.contact_email || '—' }}</dd>
            </div>
          </dl>
        </div>
      }
    </div>
  `,
})
export class MyLabComponent implements OnInit, OnDestroy {
  private readonly labsService = inject(LabsService);
  private generation = 0;

  readonly lab = signal<LabRecord | null>(null);
  readonly loading = signal(false);
  readonly errorMessage = signal('');

  ngOnInit(): void {
    void this.loadLab();
  }

  ngOnDestroy(): void {
    this.generation++;
  }

  async loadLab(): Promise<void> {
    const gen = ++this.generation;
    this.loading.set(true);
    this.errorMessage.set('');
    try {
      const res = await this.labsService.getMyLab();
      if (gen !== this.generation) return;
      this.lab.set(res.lab);
    } catch (err: unknown) {
      if (gen !== this.generation) return;
      this.errorMessage.set(errorText(err, 'Failed to load lab profile'));
    } finally {
      if (gen === this.generation) this.loading.set(false);
    }
  }
}
