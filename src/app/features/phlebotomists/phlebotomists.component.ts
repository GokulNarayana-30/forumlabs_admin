import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { errorText } from '../../core/api/error-text';
import { StaffStateService } from '../../core/state/staff-state.service';
import { UiTagComponent } from '../../shared/ui';
import { formatInr } from '../marketing/inr';
import { dutyPlaceText, dutyReasonText } from './duty-text';
import { PhlebotomistTabsComponent } from './phlebotomist-tabs.component';
import {
  DutyMark,
  PhlebotomistSettings,
  PhlebotomistWorkResult,
  PhlebotomistsService,
} from './phlebotomists.service';
import { typedPaise } from './typed-paise';
import { WORK_PERIODS, WorkPeriod, periodRange } from './work-period';

const UPI_ID = /^[A-Za-z0-9._-]{2,64}@[A-Za-z][A-Za-z0-9.]{1,31}$/;

/** What the phlebotomists did, who is on duty, who has money to hand in, and who asked about duty away from the lab. */
@Component({
  selector: 'app-phlebotomists',
  standalone: true,
  imports: [DatePipe, FormsModule, PhlebotomistTabsComponent, RouterLink, UiTagComponent],
  templateUrl: './phlebotomists.component.html',
})
export class PhlebotomistsComponent implements OnInit {
  private readonly service = inject(PhlebotomistsService);
  private readonly staff = inject(StaffStateService);

  readonly periods = WORK_PERIODS;
  readonly period = signal<WorkPeriod>('today');
  readonly work = signal<PhlebotomistWorkResult | null>(null);
  readonly isLoading = signal(false);
  readonly errorMessage = signal('');
  readonly successMessage = signal('');
  /** Whose days are open. */
  readonly openMember = signal<string | null>(null);
  readonly isSaving = signal(false);
  /** The settings as they are typed. */
  readonly radius = signal<number | null>(null);
  readonly cashLimit = signal('');
  readonly upiId = signal('');

  readonly canDecide = computed(() => this.staff.hasRole('booking_dispatch'));
  readonly canSetUp = computed(() => this.staff.hasRole('super_admin'));

  readonly inr = formatInr;
  readonly placeText = dutyPlaceText;
  readonly reasonText = dutyReasonText;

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
      const work = await this.service.getWork(from, to);
      if (generation !== this.generation) return;
      this.work.set(work);
      this.radius.set(work.duty_radius_m);
      this.cashLimit.set(work.cash_limit_paise === null ? '' : String(work.cash_limit_paise / 100));
      this.upiId.set(work.forum_upi_id ?? '');
    } catch (err: unknown) {
      if (generation === this.generation)
        this.errorMessage.set(errorText(err, 'Could not load the phlebotomists'));
    } finally {
      if (generation === this.generation) this.isLoading.set(false);
    }
  }

  choose(period: WorkPeriod): void {
    this.period.set(period);
    this.successMessage.set('');
    void this.load();
  }

  toggleDays(memberId: string): void {
    this.openMember.update((open) => (open === memberId ? null : memberId));
  }

  async decide(mark: DutyMark, name: string, accept: boolean): Promise<void> {
    await this.save(async () => {
      const result = await this.service.decideDuty(mark.mark_id, accept);
      if (result.kind === 'own_request') {
        this.errorMessage.set('Somebody else has to decide about your own duty.');
        return;
      }
      await this.load();
      const what = mark.kind === 'start' ? 'start' : 'end';
      this.successMessage.set(
        `${accept ? 'Accepted' : 'Refused'}: the ${what} of duty of ${name}.`,
      );
    }, 'Could not save the decision');
  }

  async saveSettings(saved: PhlebotomistSettings): Promise<void> {
    const typed = this.typedSettings();
    if (typeof typed === 'string') {
      this.errorMessage.set(typed);
      return;
    }
    // Only what is new, so the log says what somebody changed.
    const change: Partial<PhlebotomistSettings> = {
      ...(typed.duty_radius_m !== saved.duty_radius_m && { duty_radius_m: typed.duty_radius_m }),
      ...(typed.cash_limit_paise !== saved.cash_limit_paise && {
        cash_limit_paise: typed.cash_limit_paise,
      }),
      ...(typed.forum_upi_id !== saved.forum_upi_id && { forum_upi_id: typed.forum_upi_id }),
    };
    await this.save(async () => {
      if (Object.keys(change).length > 0) {
        await this.service.saveSettings(change);
        // Somebody can be over the new limit.
        await this.load();
      }
      this.successMessage.set('The settings are saved.');
    }, 'Could not save the settings');
  }

  /** What the form says, or what is wrong with it. The server has the same limits. */
  private typedSettings(): PhlebotomistSettings | string {
    const metres = Number(this.radius());
    const limit = this.cashLimit().trim() === '' ? null : typedPaise(this.cashLimit());
    const upiId = this.upiId().trim() || null;
    if (!Number.isInteger(metres) || metres < 50 || metres > 2000)
      return 'Enter a distance from 50 to 2000 metres.';
    if (limit !== null && !(limit >= 10_000 && limit <= 100_000_000))
      return 'Enter a limit from 100 to 10,00,000 rupees. Leave it empty for no warning.';
    if (upiId !== null && !UPI_ID.test(upiId))
      return "Enter Forum's UPI ID as it is in the UPI app, for example name@bank.";
    return { duty_radius_m: metres, cash_limit_paise: limit, forum_upi_id: upiId };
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
