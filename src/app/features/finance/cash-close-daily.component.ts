import { Component, ElementRef, OnInit, OnDestroy, inject, signal, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import {
  CashCloseOpenResult,
  CashCloseService,
  CashDay,
  MoneyWithPerson,
  OWN_CASH_TEXT,
  hasOwnUpi,
  paiseToRupees,
} from './cash-close.service';
import { HandoverModalComponent } from './handover-modal.component';
import { ReconcileModalComponent } from './reconcile-modal.component';
import { CashCloseExportModalComponent } from './cash-close-export-modal.component';
import { errorText } from '../../core/api/error-text';
import { StaffStateService } from '../../core/state/staff-state.service';
import { UiTagComponent } from '../../shared/ui/ui-tag.component';

export function getTodayIstYmd(): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date());
}

export function getYesterdayIstYmd(): string {
  const today = getTodayIstYmd();
  const [y, m, d] = today.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().split('T')[0];
}

@Component({
  selector: 'app-cash-close-daily',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    HandoverModalComponent,
    ReconcileModalComponent,
    CashCloseExportModalComponent,
    UiTagComponent,
  ],
  templateUrl: './cash-close-daily.component.html',
})
export class CashCloseDailyComponent implements OnInit, OnDestroy {
  private loadGeneration = 0;
  private openGeneration = 0;
  ngOnDestroy(): void {
    this.loadGeneration++;
    this.openGeneration++;
  }

  private readonly cashCloseService = inject(CashCloseService);
  private readonly staff = inject(StaffStateService);
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly dayCard = viewChild<ElementRef<HTMLElement>>('dayCard');

  readonly todayIst = signal<string>(getTodayIstYmd());
  readonly selectedDate = signal<string>(getYesterdayIstYmd());
  /** Read at the click, so a page left open past midnight still opens the right day. */
  readonly quickDays = [
    { label: 'Yesterday', date: getYesterdayIstYmd },
    { label: 'Today', date: getTodayIstYmd },
  ];

  readonly isLoading = signal<boolean>(false);
  readonly errorMessage = signal<string>('');
  readonly successMessage = signal<string>('');

  readonly days = signal<CashDay[]>([]);
  readonly hasOwnUpi = hasOwnUpi;
  readonly ownCashText = OWN_CASH_TEXT;

  /** Who still has money to hand in, whatever day is on the screen. */
  readonly open = signal<CashCloseOpenResult | null>(null);
  readonly openError = signal<string>('');

  // Modals state
  readonly selectedDay = signal<CashDay | null>(null);
  readonly isHandoverModalVisible = signal<boolean>(false);
  readonly isReconcileModalVisible = signal<boolean>(false);
  readonly isExportModalVisible = signal<boolean>(false);

  // Reopen prompt state
  readonly isReopenModalVisible = signal<boolean>(false);
  readonly reopenTargetDay = signal<CashDay | null>(null);
  readonly reopenNote = signal<string>('');
  readonly isSubmittingReopen = signal<boolean>(false);
  readonly reopenError = signal<string>('');

  async ngOnInit(): Promise<void> {
    // The settlement of the phlebotomists links to one day.
    const asked = this.route?.snapshot.queryParamMap.get('date') ?? '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(asked) && asked <= this.todayIst()) this.selectedDate.set(asked);
    await this.refresh();
  }

  async refresh(): Promise<void> {
    await Promise.all([this.loadDaySummary(), this.loadOpen()]);
  }

  private async loadOpen(): Promise<void> {
    const generation = ++this.openGeneration;
    this.openError.set('');
    try {
      const open = await this.cashCloseService.getOpen();
      if (generation === this.openGeneration) this.open.set(open);
    } catch (err: unknown) {
      if (generation !== this.openGeneration) return;
      this.open.set(null);
      this.openError.set(errorText(err, 'Failed to load who still has money to hand in'));
    }
  }

  async loadDaySummary(): Promise<void> {
    const generation = ++this.loadGeneration;
    const date = this.selectedDate();
    this.days.set([]);
    this.selectedDay.set(null);
    this.isHandoverModalVisible.set(false);
    this.isReconcileModalVisible.set(false);
    this.closeReopenModal();
    this.isLoading.set(true);
    this.errorMessage.set('');

    try {
      const res = await this.cashCloseService.getDailySummary({
        date,
      });
      if (generation === this.loadGeneration) this.days.set(res.days);
    } catch (err: unknown) {
      if (generation === this.loadGeneration)
        this.errorMessage.set(errorText(err, 'Failed to load cash close daily summary'));
    } finally {
      if (generation === this.loadGeneration) this.isLoading.set(false);
    }
  }

  onDateChanged(newDate: string): void {
    this.selectedDate.set(newDate);
    this.loadDaySummary();
  }

  /** From the list above the table, which can be longer than a phone. */
  openDay(date: string): void {
    this.onDateChanged(date);
    this.dayCard()?.nativeElement.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
  }

  openHandover(day: CashDay): void {
    this.selectedDay.set(day);
    this.isHandoverModalVisible.set(true);
  }

  openReconcile(day: CashDay): void {
    this.selectedDay.set(day);
    this.isReconcileModalVisible.set(true);
  }

  openExport(): void {
    this.isExportModalVisible.set(true);
  }

  openReopenModal(day: CashDay): void {
    this.reopenTargetDay.set(day);
    this.reopenNote.set('');
    this.reopenError.set('');
    this.isReopenModalVisible.set(true);
  }

  closeReopenModal(): void {
    this.isReopenModalVisible.set(false);
    this.reopenTargetDay.set(null);
  }

  async submitReopen(): Promise<void> {
    const target = this.reopenTargetDay();
    if (!target) return;

    const note = this.reopenNote().trim();
    if (!note || note.length > 300) {
      this.reopenError.set('A mandatory reason note (1-300 characters) is required to reopen.');
      return;
    }

    this.isSubmittingReopen.set(true);
    this.reopenError.set('');

    try {
      const res = await this.cashCloseService.reopen(target.recorder.member_id, target.date, {
        note,
      });

      if (res.kind === 'cash_close_not_allowed') {
        this.reopenError.set(
          res.reason === 'own_cash' ? OWN_CASH_TEXT : `Reopen not allowed: ${res.reason}`,
        );
        return;
      }

      this.successMessage.set(
        `Daily collection for ${target.recorder.display_name} on ${target.date} has been reopened.`,
      );
      this.closeReopenModal();
      await this.refresh();
    } catch (err: unknown) {
      this.reopenError.set(errorText(err, 'Failed to reopen daily close'));
    } finally {
      this.isSubmittingReopen.set(false);
    }
  }

  async onHandoverSaved(): Promise<void> {
    this.successMessage.set('Handover recorded successfully.');
    await this.refresh();
  }

  async onReconciled(): Promise<void> {
    this.successMessage.set('Daily collection successfully reconciled.');
    await this.refresh();
  }

  /** Finance or a super admin who also collects: the server lets nobody confirm the own money. */
  isOwn(day: CashDay): boolean {
    return day.recorder.user_id === this.staff.currentUserId();
  }

  isPastDay(dateStr: string): boolean {
    return dateStr < this.todayIst();
  }

  formatPaise(paise: number): string {
    return paiseToRupees(paise);
  }

  /** '₹900.00 cash and ₹450.00 on their own UPI', or only the one there is. */
  moneyText(money: Pick<MoneyWithPerson, 'cash_paise' | 'own_upi_paise'>): string {
    return [
      money.cash_paise > 0 ? `₹${paiseToRupees(money.cash_paise)} cash` : '',
      money.own_upi_paise > 0 ? `₹${paiseToRupees(money.own_upi_paise)} on their own UPI` : '',
    ]
      .filter(Boolean)
      .join(' and ');
  }
}
