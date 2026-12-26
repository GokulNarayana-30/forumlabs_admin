import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { errorText } from '../../core/api/error-text';
import { StaffStateService } from '../../core/state/staff-state.service';
import { UiTagComponent } from '../../shared/ui';
import { todayIstDayKey } from '../../shared/utils/ist-date';
import { formatInr } from '../marketing/inr';
import { MonthButtonsComponent } from './month-buttons.component';
import { PayDaysComponent } from './pay-days.component';
import { monthLabel, payRateText, shiftMonth } from './pay-text';
import { isPersonLike } from './people-search';
import { PeopleSearchComponent } from './people-search.component';
import { PersonNameComponent } from './person-name.component';
import { PhlebotomistTabsComponent } from './phlebotomist-tabs.component';
import {
  PayRateInput,
  PaySheet,
  PhlebotomistPayResult,
  PhlebotomistsService,
} from './phlebotomists.service';
import { typedPaise } from './typed-paise';

/** What visits pay on top of the salary: finance approves each month, the super admin sets the amounts. */
@Component({
  selector: 'app-phlebotomist-pay',
  standalone: true,
  imports: [
    DatePipe,
    FormsModule,
    MonthButtonsComponent,
    PayDaysComponent,
    PeopleSearchComponent,
    PersonNameComponent,
    PhlebotomistTabsComponent,
    UiTagComponent,
  ],
  templateUrl: './phlebotomist-pay.component.html',
})
export class PhlebotomistPayComponent implements OnInit {
  private readonly service = inject(PhlebotomistsService);
  private readonly staff = inject(StaffStateService);

  readonly today = todayIstDayKey();
  readonly thisMonth = this.today.slice(0, 7);
  /** The month to approve is the one that has just ended. */
  readonly month = signal(shiftMonth(this.thisMonth, -1));
  readonly pay = signal<PhlebotomistPayResult | null>(null);
  readonly isLoading = signal(false);
  readonly isSaving = signal(false);
  readonly errorMessage = signal('');
  readonly successMessage = signal('');
  /** Whose days are open. */
  readonly openMember = signal<string | null>(null);

  readonly canSetUp = computed(() => this.staff.hasRole('super_admin'));
  /** Whoever had no visit on a day with extra pay has nothing to approve. */
  readonly sheets = computed(
    () => this.pay()?.sheets.filter((s) => s.days.length > 0 || s.state === 'approved') ?? [],
  );
  readonly search = signal('');
  readonly shown = computed(() =>
    this.sheets().filter((s) => isPersonLike(s.member, this.search())),
  );
  /** The first day of the rate that counts today. */
  readonly rateNow = computed(
    () => this.pay()?.rates.find((rate) => rate.starts_on <= this.today)?.starts_on,
  );

  /** The form for a new amount. Salaries are monthly, so it starts with a month. */
  readonly startsOn = signal(`${shiftMonth(this.thisMonth, 1)}-01`);
  readonly perVisit = signal('');
  readonly fromVisit = signal<number | null>(1);
  readonly nobodyHome = signal('');

  readonly inr = formatInr;
  readonly monthLabel = monthLabel;
  readonly rateText = payRateText;

  private generation = 0;

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    const generation = ++this.generation;
    this.isLoading.set(true);
    this.errorMessage.set('');
    try {
      const pay = await this.service.getPay(this.month());
      if (generation === this.generation) this.pay.set(pay);
    } catch (err: unknown) {
      if (generation === this.generation)
        this.errorMessage.set(errorText(err, 'Could not load the extra pay'));
    } finally {
      if (generation === this.generation) this.isLoading.set(false);
    }
  }

  showMonth(month: string): void {
    this.month.set(month);
    this.pay.set(null);
    this.successMessage.set('');
    void this.load();
  }

  toggleDays(memberId: string): void {
    this.openMember.update((open) => (open === memberId ? null : memberId));
  }

  async approve(sheet: PaySheet): Promise<void> {
    const month = this.month();
    const name = sheet.member.display_name;
    await this.save(async () => {
      const result = await this.service.approvePay(
        month,
        sheet.member.member_id,
        sheet.total_paise,
      );
      switch (result.kind) {
        case 'pay_sheet_approved':
          this.replace(month, result.sheet);
          this.successMessage.set(
            `Approved: ${formatInr(result.sheet.total_paise)} for ${name}, ${monthLabel(month)}.`,
          );
          return;
        case 'pay_sheet_changed':
          this.replace(month, result.sheet);
          this.errorMessage.set(
            `Nothing was approved: the amount of ${name} is ${formatInr(result.sheet.total_paise)} now. ` +
              'Look at the days and approve again.',
          );
          return;
        case 'pay_month_not_over':
          this.errorMessage.set('This month is not over yet.');
          return;
        case 'own_pay_sheet':
          this.errorMessage.set('Somebody else has to approve your own extra pay.');
      }
    }, 'Could not approve the extra pay');
  }

  async takeBack(sheet: PaySheet): Promise<void> {
    const month = this.month();
    const name = sheet.member.display_name;
    await this.save(async () => {
      const result = await this.service.reopenPay(month, sheet.member.member_id);
      if (result.kind === 'own_pay_sheet') {
        this.errorMessage.set('Somebody else has to take back the approval of your own extra pay.');
        return;
      }
      this.replace(month, result.sheet);
      this.successMessage.set(
        `Taken back: ${name}, ${monthLabel(month)}. It is worked out from the visits again.`,
      );
    }, 'Could not take the approval back');
  }

  async saveRate(): Promise<void> {
    const rate = this.typedRate();
    if (typeof rate === 'string') {
      this.successMessage.set('');
      this.errorMessage.set(rate);
      return;
    }
    await this.setRate(rate);
  }

  async stopExtraPay(): Promise<void> {
    await this.setRate({ starts_on: this.startsOn(), per_visit_paise: null });
  }

  private async setRate(rate: PayRateInput): Promise<void> {
    await this.save(async () => {
      const result = await this.service.setPayRate(rate);
      if (result.kind === 'pay_month_approved') {
        this.errorMessage.set(
          `Nothing was saved: ${monthLabel(result.month)} has an approved amount already. ` +
            'Take that approval back first, or choose a later day.',
        );
        return;
      }
      // The month on the screen can be worth something else now.
      await this.load();
      this.successMessage.set(
        rate.per_visit_paise === null
          ? 'Saved: the extra pay stops on that day.'
          : 'Saved. The phlebotomists see it in their app.',
      );
    }, 'Could not save the amount');
  }

  /** What the form says, or what is wrong with it. The server has the same limits. */
  private typedRate(): PayRateInput | string {
    const perVisit = typedPaise(this.perVisit());
    const fromVisit = Number(this.fromVisit());
    const nobodyHome = this.nobodyHome().trim() === '' ? null : typedPaise(this.nobodyHome());
    if (!(perVisit >= 100 && perVisit <= 500_000))
      return 'Enter what a visit pays, from 1 to 5,000 rupees.';
    if (!(Number.isInteger(fromVisit) && fromVisit >= 1 && fromVisit <= 50))
      return 'Enter the first visit of a day that is paid, from 1 to 50.';
    if (nobodyHome !== null && !(nobodyHome >= 100 && nobodyHome <= perVisit))
      return 'A visit with nobody home pays 1 rupee or more, and not more than a visit with samples. Leave it empty to pay nothing.';
    return {
      starts_on: this.startsOn(),
      per_visit_paise: perVisit,
      from_visit: fromVisit,
      nobody_home_paise: nobodyHome,
    };
  }

  /** The answer can come after another month was chosen. */
  private replace(month: string, sheet: PaySheet): void {
    this.pay.update((pay) =>
      pay?.month === month
        ? {
            ...pay,
            sheets: pay.sheets.map((s) =>
              s.member.member_id === sheet.member.member_id ? sheet : s,
            ),
          }
        : pay,
    );
  }

  private async save(action: () => Promise<void>, failed: string): Promise<void> {
    if (this.isSaving()) return;
    this.isSaving.set(true);
    this.errorMessage.set('');
    this.successMessage.set('');
    try {
      await action();
    } catch (err: unknown) {
      this.errorMessage.set(errorText(err, failed));
    } finally {
      this.isSaving.set(false);
    }
  }
}
