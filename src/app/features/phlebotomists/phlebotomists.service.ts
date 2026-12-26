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
}

export interface DutyRequest extends DutyMark {
  date: string;
  member: WorkMember;
}

export interface DutyDay {
  date: string;
  on_duty: boolean;
  /** When they arrived at the first home, or recorded that visit. */
  first_visit_at: string | null;
  shifts: { started_at: string; ended_at: string | null }[];
  marks: DutyMark[];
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

  /** Both days are included; 31 days at most. */
  getWork(from: string, to: string): Promise<PhlebotomistWorkResult> {
    return firstValueFrom(
      this.api.get<PhlebotomistWorkResult>('/staff/phlebotomists/work', { params: { from, to } }),
    );
  }

  /** Both days are included; 31 days at most. */
  getSettlement(from: string, to: string): Promise<PhlebotomistSettlementResult> {
    return firstValueFrom(
      this.api.get<PhlebotomistSettlementResult>('/staff/phlebotomists/settlement', {
        params: { from, to },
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

  saveSettings(change: Partial<PhlebotomistSettings>): Promise<PhlebotomistSettings> {
    return firstValueFrom(
      this.api.patch<PhlebotomistSettings>('/staff/phlebotomists/settings', change, {
        idempotent: true,
      }),
    );
  }

  /** The extra pay of a month (YYYY-MM). */
  getPay(month: string): Promise<PhlebotomistPayResult> {
    return firstValueFrom(
      this.api.get<PhlebotomistPayResult>('/staff/phlebotomists/pay', { params: { month } }),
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
