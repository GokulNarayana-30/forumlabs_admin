import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { errorText } from '../../core/api/error-text';
import { UiStatCardComponent, UiTagComponent } from '../../shared/ui';
import { formatInr } from '../marketing/inr';
import { PhlebotomistTabsComponent } from './phlebotomist-tabs.component';
import {
  PhlebotomistSettlement,
  PhlebotomistSettlementResult,
  PhlebotomistsService,
} from './phlebotomists.service';
import { settlementDayTag, settlementDayText } from './settlement-text';
import { WorkPeriod, periodRange } from './work-period';
import { WorkPeriodButtonsComponent } from './work-period-buttons.component';

/** What each phlebotomist took at the door and handed in. It only shows: Finance records it in Cash Close. */
@Component({
  selector: 'app-phlebotomist-settlement',
  standalone: true,
  imports: [
    DatePipe,
    PhlebotomistTabsComponent,
    RouterLink,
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

  readonly inr = formatInr;
  readonly dayText = settlementDayText;
  readonly dayTag = settlementDayTag;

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

  /** What this person still has from days that are not on the screen. */
  fromOtherDays({ to_hand_in, left_paise }: PhlebotomistSettlement): number {
    return Math.max(0, to_hand_in.cash_paise + to_hand_in.own_upi_paise - left_paise);
  }
}
