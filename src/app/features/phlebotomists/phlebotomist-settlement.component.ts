import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { errorText } from '../../core/api/error-text';
import { UiStatCardComponent, UiTagComponent } from '../../shared/ui';
import { formatInr } from '../marketing/inr';
import { isPersonLike } from './people-search';
import { PeopleSearchComponent } from './people-search.component';
import { PersonNameComponent } from './person-name.component';
import { PhlebotomistTabsComponent } from './phlebotomist-tabs.component';
import { PhlebotomistSettlementResult, PhlebotomistsService } from './phlebotomists.service';
import { SettlementDaysComponent } from './settlement-days.component';
import { leftFromOtherDays } from './settlement-text';
import { WorkPeriod, periodRange } from './work-period';
import { WorkPeriodButtonsComponent } from './work-period-buttons.component';

/** What each phlebotomist took at the door and handed in. It only shows: Finance records it in Cash Close. */
@Component({
  selector: 'app-phlebotomist-settlement',
  standalone: true,
  imports: [
    DatePipe,
    PeopleSearchComponent,
    PersonNameComponent,
    PhlebotomistTabsComponent,
    RouterLink,
    SettlementDaysComponent,
    UiStatCardComponent,
    UiTagComponent,
    WorkPeriodButtonsComponent,
  ],
  templateUrl: './phlebotomist-settlement.component.html',
})
export class PhlebotomistSettlementComponent implements OnInit {
  private readonly service = inject(PhlebotomistsService);

  readonly period = signal<WorkPeriod>('month');
  readonly settlement = signal<PhlebotomistSettlementResult | null>(null);
  readonly isLoading = signal(false);
  readonly errorMessage = signal('');
  /** Whose days are open. */
  readonly openMember = signal<string | null>(null);
  readonly search = signal('');
  /** The totals above the list stay those of everyone. */
  readonly shown = computed(() =>
    (this.settlement()?.people ?? []).filter((p) => isPersonLike(p.member, this.search())),
  );

  readonly inr = formatInr;
  readonly fromOtherDays = leftFromOtherDays;

  private generation = 0;

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    const generation = ++this.generation;
    this.isLoading.set(true);
    this.errorMessage.set('');
    try {
      const { from, to } = periodRange(this.period());
      const settlement = await this.service.getSettlement(from, to);
      if (generation === this.generation) this.settlement.set(settlement);
    } catch (err: unknown) {
      if (generation === this.generation)
        this.errorMessage.set(errorText(err, 'Could not load the settlement'));
    } finally {
      if (generation === this.generation) this.isLoading.set(false);
    }
  }

  choose(period: WorkPeriod): void {
    this.period.set(period);
    void this.load();
  }

  toggleDays(memberId: string): void {
    this.openMember.update((open) => (open === memberId ? null : memberId));
  }
}
