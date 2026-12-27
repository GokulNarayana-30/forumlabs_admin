import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../core/api/api-client.service';

export type DutyAskReason = 'away_for_work' | 'wrong_place' | 'no_place' | 'other';

/** One press on "Start duty" or "End duty" in the phlebotomist app. */
export interface DutyMark {
  mark_id: string;
  kind: 'start' | 'end';
  at: string;
  /** `at_lab` and `elsewhere` count at once. The office was asked about the others. */
  state: 'at_lab' | 'elsewhere' | 'waiting' | 'approved' | 'refused';
  /** The lab that was measured to; null when the phone gave no place or the lab has none on the map. */
  lab_name: string | null;
  distance_m: number | null;
  /** Null when Google did not say, and when the office was asked. */
  pincode: string | null;
  area: string | null;
  /** How far off the phone can be, as it says itself. */
  accuracy_m: number | null;
  /** Android says that an app made the place up. */
  is_mocked: boolean;
  /** Only when the office was asked. */
  ask_reason: DutyAskReason | null;
  decided_by: string | null;
  decided_at: string | null;
}

export interface WorkMember {
  member_id: string;
  display_name: string;
  status: 'active' | 'disabled';
  /** With +91. Null when none is saved. */
  phone: string | null;
}

/** On duty now. */
export interface OnDuty {
  since: string;
  /** The office still has to accept the start. */
  waiting: boolean;
}

export type ShiftName = 'morning' | 'second';

/** HH:MM in India. */
export interface ShiftTimes {
  start: string;
  end: string;
}

/** The shift that the office planned for a day. */
export interface PlannedShift extends ShiftTimes {
  shift: ShiftName;
}

/** What somebody does today, against what the office planned. */
export interface Presence {
  state:
    | 'on_duty'
    /** Was on duty today. */
    | 'ended'
    | 'weekly_off'
    | 'leave'
    /** No shift is planned. */
    | 'no_shift'
    /** The shift begins later, or has just begun. */
    | 'later'
    /** The shift has begun, and duty was not started. */
    | 'not_here';
  planned: PlannedShift | null;
  /** How long after the start of the shift duty was started; null when that was in time. */
  late_minutes: number | null;
  ended_at: string | null;
}

export interface ListedPhlebotomist {
  member: WorkMember;
  duty: OnDuty | null;
  /** Null for whoever is not a phlebotomist any more. */
  presence: Presence | null;
}

export interface PhlebotomistPeopleResult {
  kind: 'phlebotomist_people';
  /** Everyone with the role, active or not, by name. */
  people: ListedPhlebotomist[];
}

/** A booking without the names of the patients. */
export interface VisitBooking {
  booking_ref: string;
  slot_starts_at: string;
  slot_ends_at: string;
  area: string;
  pincode: string;
  /** How many people are on it. */
  people: number;
}

/** One trip to a home, with every booking there. */
export interface DoorVisit {
  recorded_at: string;
  /** Samples of at least one booking. */
  collected: boolean;
  bookings: (VisitBooking & { collected: boolean; reason: string | null })[];
}

export interface PhlebotomistPersonResult {
  kind: 'phlebotomist_person';
  member: WorkMember;
  /** Active, and has the role now. */
  is_phlebotomist: boolean;
  duty: OnDuty | null;
  presence: Presence | null;
  today: string;
  /** In order of time. */
  visits_today: (VisitBooking & { status: string })[];
  month: string;
  visits_completed: number;
  visits_failed: number;
  /** Those of the month, the newest first. */
  visits: DoorVisit[];
}

export interface DutyRequest extends DutyMark {
  date: string;
  member: WorkMember;
}

/** The office entered the times of a day; they count instead of those of the app. */
export interface EnteredTimes {
  /** Why. The phlebotomist sees it. */
  note: string;
  by: string | null;
  at: string;
}

export interface DutyShift {
  started_at: string;
  /** Null while on duty, and when nobody recorded the end. */
  ended_at: string | null;
}

export interface DutyDay {
  date: string;
  on_duty: boolean;
  /** When they arrived at the first home, or recorded that visit. */
  first_visit_at: string | null;
  shifts: DutyShift[];
  /** What the app recorded, also when the office entered other times. */
  marks: DutyMark[];
  entered: EnteredTimes | null;
}

/** Money of Forum that somebody has now, whatever days are on the screen. */
export interface MoneyToHandIn {
  cash_paise: number;
  own_upi_paise: number;
  /** The oldest day it is from; null when there is none. */
  since: string | null;
  over_limit: boolean;
}

export interface PhlebotomistWork {
  member: WorkMember;
  duty_days: number;
  duty_minutes: number;
  visits_completed: number;
  visits_failed: number;
  cash_collected_paise: number;
  /** Also what was paid to the own UPI. */
  upi_collected_paise: number;
  to_hand_in: MoneyToHandIn;
  /** The newest first; only days on which duty was started or ended. */
  days: DutyDay[];
}

export interface PhlebotomistSettings {
  /** The office is warned about someone with more than this to hand in. Null: about nobody. */
  cash_limit_paise: number | null;
  /** Null: not set. */
  forum_upi_id: string | null;
}

export interface PhlebotomistWorkResult extends PhlebotomistSettings {
  kind: 'phlebotomist_work';
  from: string;
  to: string;
  lab_place_known: boolean;
  requests: DutyRequest[];
  phlebotomists: PhlebotomistWork[];
}

export type DutyDecisionResult =
  | { kind: 'duty_decided'; mark_id: string; state: 'approved' | 'refused' }
  | { kind: 'own_request' };

export type AttendanceStatus =
  | 'worked'
  /** The office still has to accept the start. */
  | 'waiting'
  /** Visits, but duty was not started. */
  | 'no_start'
  | 'weekly_off'
  | 'leave'
  | 'absent'
  /** Today, up to now. */
  | 'not_started'
  | 'upcoming'
  /** Before the first day on duty and without a shift, or after the last one of somebody who left. */
  | 'not_counted';

export interface AttendanceDay {
  date: string;
  status: AttendanceStatus;
  /** Of the shifts that ended. */
  minutes: number;
  visits: number;
  /** Why the hours are not known yet. */
  hours_open: 'on_duty' | 'waiting' | 'no_end' | null;
  shifts: DutyShift[];
  entered: EnteredTimes | null;
  planned: PlannedShift | null;
  /** How long after the start of the shift duty was started; null when that was in time. */
  late_minutes: number | null;
}

/** The shift and the week off that somebody has from a day on, until the next entry. */
export interface PlanEntry {
  starts_on: string;
  /** Null: no fixed shift. */
  shift: ShiftName | null;
  /** 1 is Monday, 7 is Sunday. None: no fixed day off. */
  weekdays: number[];
  set_by: string | null;
  set_at: string;
}

/** One person in one month. The sums have the days up to today. */
export interface PhlebotomistAttendance {
  member: WorkMember;
  /** The first day on duty ever; null when there was none yet. */
  counted_from: string | null;
  days_worked: number;
  minutes_worked: number;
  days_weekly_off: number;
  days_leave: number;
  days_absent: number;
  days_late: number;
  /** For the office to look at. */
  days_waiting: number;
  days_without_start: number;
  days_without_end: number;
  /** The newest first. */
  weekly_off: PlanEntry[];
  /** Every day of the month. */
  days: AttendanceDay[];
}

export interface PhlebotomistAttendanceResult {
  kind: 'phlebotomist_attendance';
  month: string;
  today: string;
  people: PhlebotomistAttendance[];
}

/** What the office can change about one person. */
export type AttendanceChange =
  | { what: 'times'; date: string; shifts: ShiftTimes[]; note: string }
  | { what: 'take_times_back'; date: string }
  /** Both days are included. */
  | { what: 'leave'; from: string; to: string; on_leave: boolean };

export interface AttendanceChangeResult {
  kind:
    | 'duty_times_entered'
    | 'duty_times_taken_back'
    | 'leave_saved'
    /** Nothing was saved: somebody else has to do it. */
    | 'own_attendance';
}

/** The hours of a shift in the week, and those that come after its first day. */
export interface ShiftHours extends PlannedShift {
  later: (ShiftTimes & { starts_on: string })[];
}

/** What somebody has on a day; null when nothing is planned. */
export type PlannedDay = ShiftName | 'weekly_off' | 'leave' | null;

export interface PersonWeek {
  member: WorkMember;
  /** What counts on the first day of the week, and all that comes later. The newest first. */
  plan: PlanEntry[];
  /** Of the seven days. */
  days: PlannedDay[];
}

export interface PhlebotomistShiftsResult {
  kind: 'phlebotomist_shifts';
  from: string;
  to: string;
  today: string;
  shifts: ShiftHours[];
  people: PersonWeek[];
}

/** From a day on, until the next change. What is not there stays as it is. */
export interface ShiftPlanInput {
  member_ids: string[];
  starts_on: string;
  /** Null: no fixed shift. */
  shift?: ShiftName | null;
  /** 1 is Monday, and 5 the last one that can be off. None: no week off. */
  weekdays?: number[];
}

export interface ShiftHoursInput extends PlannedShift {
  starts_on: string;
}

/** Collected + extra = handed in + short + left. */
export interface SettledMoney {
  cash_collected_paise: number;
  /** Paid to the phlebotomist's own UPI. What went straight to Forum by UPI is not in the settlement. */
  own_upi_collected_paise: number;
  cash_handed_in_paise: number;
  own_upi_handed_in_paise: number;
  /** Missing on days that Finance closed. */
  short_paise: number;
  /** Handed in beyond what was collected on that day. */
  extra_paise: number;
  /** Still to hand in from these days. */
  left_paise: number;
}

/** One day of one person, with what Finance wrote down last in Cash Close. */
export interface SettlementDay extends SettledMoney {
  date: string;
  state: 'open' | 'handover_recorded' | 'reconciled' | 'reopened';
  note: string | null;
  recorded_by: string | null;
  recorded_at: string | null;
}

export interface PhlebotomistSettlement extends SettledMoney {
  member: WorkMember;
  to_hand_in: MoneyToHandIn;
  /** The newest first; only days with money taken or handed in. */
  days: SettlementDay[];
}

export interface PhlebotomistSettlementResult {
  kind: 'phlebotomist_settlement';
  from: string;
  to: string;
  total: SettledMoney;
  /** Whoever took or handed in money on these days, or has some now. */
  people: PhlebotomistSettlement[];
}

/** What a visit is worth from a day on, until the next one. */
export interface PayRate {
  starts_on: string;
  /** Null: no extra pay from this day on. */
  per_visit_paise: number | null;
  /** The first visit of a day that is paid; 1 is every visit. */
  from_visit: number;
  /** For a visit where nobody was home. Null: nothing. */
  nobody_home_paise: number | null;
  set_by: string | null;
  set_at: string;
}

export type PayRateInput = Pick<PayRate, 'starts_on' | 'per_visit_paise'> &
  Partial<Pick<PayRate, 'from_visit' | 'nobody_home_paise'>>;

/** How many visits of each kind there were on a day, and what is paid for them. */
export interface PayDay {
  date: string;
  samples_at_lab: number;
  nobody_home: number;
  waiting_for_lab: number;
  taken_again: number;
  paid_visits: number;
  paid_nobody_home: number;
  per_visit_paise: number;
  nobody_home_paise: number;
  amount_paise: number;
}

/** The extra pay of one phlebotomist for one month. */
export interface PaySheet {
  member: WorkMember;
  /** An open sheet is worked out from the visits. An approved one stays as it was. */
  state: 'open' | 'approved';
  approved_by: string | null;
  approved_at: string | null;
  paid_visits: number;
  paid_nobody_home: number;
  /** Their samples are not at the lab yet, so they are not in the total. */
  waiting_for_lab: number;
  /** Samples taken again after a mistake of the same person. They are not paid. */
  taken_again: number;
  total_paise: number;
  /** What an approved sheet would be now, when that is another number. */
  total_now_paise: number | null;
  days: PayDay[];
}

export interface PhlebotomistPayResult {
  kind: 'phlebotomist_pay';
  month: string;
  /** Only then a sheet can be approved. */
  month_over: boolean;
  /** Latest first. */
  rates: PayRate[];
  sheets: PaySheet[];
}

export type PayRateResult =
  { kind: 'pay_rate_saved'; rates: PayRate[] } | { kind: 'pay_month_approved'; month: string };

export type PayApprovalResult =
  | { kind: 'pay_sheet_approved' | 'pay_sheet_changed'; sheet: PaySheet }
  | { kind: 'pay_month_not_over' | 'own_pay_sheet' };

export type PayReopenResult =
  { kind: 'pay_sheet_reopened'; sheet: PaySheet } | { kind: 'own_pay_sheet' };

@Injectable({ providedIn: 'root' })
export class PhlebotomistsService {
  private readonly api = inject(ApiClient);

  getPeople(): Promise<PhlebotomistPeopleResult> {
    return firstValueFrom(this.api.get<PhlebotomistPeopleResult>('/staff/phlebotomists/people'));
  }

  /** One person: on duty or not, the visits of today, and those of a month (YYYY-MM). */
  getPerson(memberId: string, month: string): Promise<PhlebotomistPersonResult> {
    return firstValueFrom(
      this.api.get<PhlebotomistPersonResult>(`/staff/phlebotomists/people/${memberId}`, {
        params: { month },
      }),
    );
  }

  /** Both days are included; 31 days at most. */
  getWork(from: string, to: string): Promise<PhlebotomistWorkResult> {
    return firstValueFrom(
      this.api.get<PhlebotomistWorkResult>('/staff/phlebotomists/work', { params: { from, to } }),
    );
  }

  /** Both days are included; 31 days at most. With a person: only this one, also without any money. */
  getSettlement(
    from: string,
    to: string,
    memberId?: string,
  ): Promise<PhlebotomistSettlementResult> {
    return firstValueFrom(
      this.api.get<PhlebotomistSettlementResult>('/staff/phlebotomists/settlement', {
        params: { from, to, ...(memberId && { member_id: memberId }) },
      }),
    );
  }

  decideDuty(markId: string, accept: boolean): Promise<DutyDecisionResult> {
    return firstValueFrom(
      this.api.post<DutyDecisionResult>(
        `/staff/phlebotomists/duty/${markId}/decision`,
        { accept },
        { idempotent: true },
      ),
    );
  }

  /** The days of a month (YYYY-MM), of everyone or of one person. */
  getAttendance(month: string, memberId?: string): Promise<PhlebotomistAttendanceResult> {
    return firstValueFrom(
      this.api.get<PhlebotomistAttendanceResult>('/staff/phlebotomists/attendance', {
        params: { month, ...(memberId && { member_id: memberId }) },
      }),
    );
  }

  changeAttendance(memberId: string, change: AttendanceChange): Promise<AttendanceChangeResult> {
    const person = `/staff/phlebotomists/attendance/${memberId}`;
    const put = (path: string, body: object) =>
      this.api.put<AttendanceChangeResult>(`${person}/${path}`, body, { idempotent: true });
    const request = () => {
      switch (change.what) {
        case 'times':
          return put(`${change.date}/times`, { shifts: change.shifts, note: change.note });
        case 'take_times_back':
          // The shared client has a key only for requests with a body. Taking back twice changes nothing.
          return this.api.delete<AttendanceChangeResult>(`${person}/${change.date}/times`, {
            headers: { 'Idempotency-Key': crypto.randomUUID() },
          });
        case 'leave':
          return put('leave', { from: change.from, to: change.to, on_leave: change.on_leave });
      }
    };
    return firstValueFrom(request());
  }

  /** Who works in which shift, for the seven days from this one on. */
  getShifts(from: string): Promise<PhlebotomistShiftsResult> {
    return firstValueFrom(
      this.api.get<PhlebotomistShiftsResult>('/staff/phlebotomists/shifts', { params: { from } }),
    );
  }

  setShiftPlan(plan: ShiftPlanInput): Promise<unknown> {
    return firstValueFrom(
      this.api.put('/staff/phlebotomists/shifts/plan', plan, { idempotent: true }),
    );
  }

  setShiftHours(hours: ShiftHoursInput): Promise<unknown> {
    return firstValueFrom(
      this.api.put('/staff/phlebotomists/shifts/hours', hours, { idempotent: true }),
    );
  }

  saveSettings(change: Partial<PhlebotomistSettings>): Promise<PhlebotomistSettings> {
    return firstValueFrom(
      this.api.patch<PhlebotomistSettings>('/staff/phlebotomists/settings', change, {
        idempotent: true,
      }),
    );
  }

  /** The extra pay of a month (YYYY-MM), of everyone or of one person. */
  getPay(month: string, memberId?: string): Promise<PhlebotomistPayResult> {
    return firstValueFrom(
      this.api.get<PhlebotomistPayResult>('/staff/phlebotomists/pay', {
        params: { month, ...(memberId && { member_id: memberId }) },
      }),
    );
  }

  setPayRate(rate: PayRateInput): Promise<PayRateResult> {
    return firstValueFrom(
      this.api.post<PayRateResult>('/staff/phlebotomists/pay/rates', rate, { idempotent: true }),
    );
  }

  /** Approves the total that is on the screen. When it changed in between, nothing is saved. */
  approvePay(month: string, memberId: string, totalPaise: number): Promise<PayApprovalResult> {
    return firstValueFrom(
      this.api.post<PayApprovalResult>(
        `/staff/phlebotomists/pay/${month}/${memberId}/approve`,
        { total_paise: totalPaise },
        { idempotent: true },
      ),
    );
  }

  reopenPay(month: string, memberId: string): Promise<PayReopenResult> {
    return firstValueFrom(
      this.api.post<PayReopenResult>(
        `/staff/phlebotomists/pay/${month}/${memberId}/reopen`,
        {},
        { idempotent: true },
      ),
    );
  }
}
