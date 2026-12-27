import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiClientError } from '../../core/api/api-client.service';
import { errorText } from '../../core/api/error-text';
import { StaffStateService } from '../../core/state/staff-state.service';
import { UiStatCardComponent, UiStatusBadgeComponent, UiTagComponent } from '../../shared/ui';
import { todayIstDayKey } from '../../shared/utils/ist-date';
import { codeLabel, orderStatusLabel } from '../bookings/services/bookings.service';
import { ofEarlierDay } from '../field/late-visit';
import { formatInr } from '../marketing/inr';
import { ChangePhoneModalComponent } from '../members/change-phone-modal.component';
import { DeactivateMemberModalComponent } from '../members/deactivate-member-modal.component';
import { MembersService, StaffMember } from '../members/members.service';
import { ResetPasswordModalComponent } from '../members/reset-password-modal.component';
import { staffRoleLabel } from '../members/staff-role-options';
import { AttendanceDaysComponent } from './attendance-days.component';
import { attendanceNotes, attendanceSavedText, hoursText } from './attendance-text';
import { MonthButtonsComponent } from './month-buttons.component';
import { PayDaysComponent } from './pay-days.component';
import { monthLabel, payStateText, shiftMonth } from './pay-text';
import {
  AttendanceChange,
  PhlebotomistAttendanceResult,
  PhlebotomistPayResult,
  PhlebotomistPersonResult,
  PhlebotomistSettlement,
  PhlebotomistsService,
} from './phlebotomists.service';
import { PresenceComponent } from './presence.component';
import { SettlementDaysComponent } from './settlement-days.component';
import { differenceText, leftFromOtherDays } from './settlement-text';
import { monthRange } from './work-period';

/** So many visits of a month are listed at first. */
const FIRST_VISITS = 20;

interface PersonPage {
  person: PhlebotomistPersonResult;
  attendance: PhlebotomistAttendanceResult;
  /** Only for finance, and not for a month that is still to come. */
  settlement: PhlebotomistSettlement | null;
  pay: PhlebotomistPayResult | null;
  /** Only for a super admin. */
  account: StaffMember | null;
}

/** Everything about one phlebotomist: today, and a month of attendance, visits and money. */
@Component({
  selector: 'app-phlebotomist-person',
  standalone: true,
  imports: [
    AttendanceDaysComponent,
    ChangePhoneModalComponent,
    DatePipe,
    DeactivateMemberModalComponent,
    MonthButtonsComponent,
    NgTemplateOutlet,
    PayDaysComponent,
    PresenceComponent,
    ResetPasswordModalComponent,
    RouterLink,
    SettlementDaysComponent,
    UiStatCardComponent,
    UiStatusBadgeComponent,
    UiTagComponent,
  ],
  templateUrl: './phlebotomist-person.component.html',
})
export class PhlebotomistPersonComponent implements OnInit {
  private readonly service = inject(PhlebotomistsService);
  private readonly members = inject(MembersService);
  private readonly staff = inject(StaffStateService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  private readonly memberId = this.route.snapshot.paramMap.get('memberId')!;
  readonly thisMonth = todayIstDayKey().slice(0, 7);
  /** Leave is planned up to a year ahead. */
  readonly lastMonth = shiftMonth(this.thisMonth, 12);
  readonly month = signal(this.monthInAddress());

  readonly page = signal<PersonPage | null>(null);
  readonly isLoading = signal(false);
  readonly isSaving = signal(false);
  readonly errorMessage = signal('');
  readonly successMessage = signal('');
  readonly showsAllVisits = signal(false);
  readonly isPhoneOpen = signal(false);
  readonly isPasswordOpen = signal(false);
  readonly isDeactivateOpen = signal(false);

  readonly canDispatch = computed(() => this.staff.hasRole('booking_dispatch'));
  private readonly seesMoney = computed(() => this.staff.hasRole('finance'));
  private readonly isSuperAdmin = computed(() => this.staff.hasRole('super_admin'));

  /** What the page has of the chosen month. The head of the page stays while another month is loaded. */
  readonly ofMonth = computed(() => {
    const page = this.page();
    return page?.person.month === this.month() ? page : null;
  });
  readonly visits = computed(() => {
    const all = this.ofMonth()?.person.visits ?? [];
    return this.showsAllVisits() ? all : all.slice(0, FIRST_VISITS);
  });
  /** Phlebotomist is what the page is about. */
  readonly otherRoles = computed(() =>
    (this.page()?.account?.roles ?? [])
      .filter((role) => role !== 'phlebotomist')
      .map(staffRoleLabel)
      .join(', '),
  );

  readonly inr = formatInr;
  readonly monthLabel = monthLabel;
  readonly hoursText = hoursText;
  readonly notes = attendanceNotes;
  readonly fromOtherDays = leftFromOtherDays;
  readonly differenceText = differenceText;
  readonly payStateText = payStateText;
  readonly statusLabel = orderStatusLabel;
  readonly reasonLabel = codeLabel;
  readonly ofEarlierDay = ofEarlierDay;

  private generation = 0;

  ngOnInit(): void {
    void this.load();
  }

  private monthInAddress(): string {
    const month = this.route.snapshot.queryParamMap.get('month') ?? '';
    return /^2\d{3}-(0[1-9]|1[0-2])$/.test(month) && month <= this.lastMonth
      ? month
      : this.thisMonth;
  }

  async load(): Promise<void> {
    const generation = ++this.generation;
    const month = this.month();
    const withMoney = this.seesMoney() && month <= this.thisMonth;
    const { from, to } = monthRange(month);
    this.isLoading.set(true);
    this.errorMessage.set('');
    try {
      const [person, attendance, settlement, pay, account] = await Promise.all([
        this.service.getPerson(this.memberId, month),
        this.service.getAttendance(month, this.memberId),
        withMoney ? this.service.getSettlement(from, to, this.memberId) : null,
        withMoney ? this.service.getPay(month, this.memberId) : null,
        this.isSuperAdmin() ? this.members.getMember(this.memberId) : null,
      ]);
      if (generation !== this.generation) return;
      this.page.set({
        person,
        attendance,
        settlement: settlement?.people[0] ?? null,
        pay,
        account: account?.member ?? null,
      });
    } catch (err: unknown) {
      if (generation !== this.generation) return;
      this.errorMessage.set(
        err instanceof ApiClientError && err.status === 404
          ? 'This is not a phlebotomist.'
          : errorText(err, 'Could not load this phlebotomist'),
      );
    } finally {
      if (generation === this.generation) this.isLoading.set(false);
    }
  }

  showMonth(month: string): void {
    this.month.set(month);
    this.showsAllVisits.set(false);
    this.successMessage.set('');
    // The same month is there after a reload, and after coming back from a booking.
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { month },
      replaceUrl: true,
    });
    void this.load();
  }

  /** The day in India on which a visit is booked, as Bookings has it in its address. */
  dayOf(slotStartsAt: string): string {
    return todayIstDayKey(new Date(slotStartsAt));
  }

  async changeAttendance(name: string, change: AttendanceChange): Promise<void> {
    await this.save(async () => {
      const result = await this.service.changeAttendance(this.memberId, change);
      if (result.kind === 'own_attendance') return 'Somebody else has to change your own times.';
      return { saved: attendanceSavedText(name, change) };
    }, 'Could not save the change');
  }

  async reactivate(name: string): Promise<void> {
    await this.save(async () => {
      const result = await this.members.reactivateMember(this.memberId);
      if (result.kind === 'staff_change_not_allowed')
        return `${name} could not be made active again: ${codeLabel(result.reason).toLowerCase()}.`;
      return { saved: `${name} is active again and can sign in.` };
    }, 'Could not make this person active again');
  }

  async onPhoneChanged(name: string): Promise<void> {
    await this.load();
    this.successMessage.set(
      `The phone number of ${name} is saved. Customers call it while a visit is open.`,
    );
  }

  onPasswordChanged(name: string): void {
    this.errorMessage.set('');
    this.successMessage.set(
      `The password of ${name} is changed. Tell them the new one: they need it in the app.`,
    );
  }

  async onDeactivated(name: string): Promise<void> {
    await this.load();
    this.successMessage.set(
      `${name} is not active any more and cannot sign in. Unfinished visits went back to Dispatch.`,
    );
  }

  /** The action says what was saved, or why nothing was. */
  private async save(
    action: () => Promise<{ saved: string } | string>,
    failed: string,
  ): Promise<void> {
    if (this.isSaving()) return;
    this.isSaving.set(true);
    this.errorMessage.set('');
    this.successMessage.set('');
    try {
      const outcome = await action();
      if (typeof outcome === 'string') {
        this.errorMessage.set(outcome);
        return;
      }
      await this.load();
      this.successMessage.set(outcome.saved);
    } catch (err: unknown) {
      this.errorMessage.set(errorText(err, failed));
    } finally {
      this.isSaving.set(false);
    }
  }
}
