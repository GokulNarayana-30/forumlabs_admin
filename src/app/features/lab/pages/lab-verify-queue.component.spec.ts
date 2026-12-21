import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { StaffStateService } from '../../../core/state/staff-state.service';
import type { LabVerifyQueueResponse } from '../services/lab-results.service';
import { LabResultsService } from '../services/lab-results.service';
import { LabVerifyQueueComponent } from './lab-verify-queue.component';

describe('LabVerifyQueueComponent (/lab/verify)', () => {
  it('renders critical flags, warnings, read-only warning when not explicit pathologist, and loads more via cursor', async () => {
    const page1: LabVerifyQueueResponse = {
      kind: 'lab_verify_queue',
      items: [
        {
          order_id: 'ord-1',
          booking_ref: 'FL-1001',
          order_status: 'processing',
          order_created_at: '2026-12-10T04:00:00Z',
          patient_row_id: 'pat-1',
          patient_code: 'P001',
          patient_name: 'Asha Rao',
          gender: 'female',
          date_of_birth: '1990-05-01',
          age_days: 13372,
          current_attempt: 1,
          collected_at: '2026-12-10T05:00:00Z',
          tube_codes: ['TB-101'],
          test_names: ['Complete Blood Count', 'Liver Function'],
          not_set_up_test_names: [],
          bench_test_count: 2,
          entered_test_count: 2,
          signed_test_count: 1,
          not_set_up_count: 1,
          critical_count: 1,
          abnormal_count: 1,
          not_assessed_count: 1,
          has_critical: true,
          has_abnormal: true,
          unapproved_parameter_codes: ['CBC.HB'],
          has_own_entered_conflict: true,
          is_correcting_released_report: true,
          has_signed_missing_report: false,
          latest_lab_report: null,
          queue_status: 'partially_signed',
        },
      ],
      next_cursor: 'cur-2',
      caller_sign_status: {
        is_explicit_pathologist: false,
        has_complete_credentials: false,
      },
    };
    const page2: LabVerifyQueueResponse = {
      kind: 'lab_verify_queue',
      items: [
        {
          ...page1.items[0]!,
          order_id: 'ord-2',
          booking_ref: 'FL-1002',
          patient_row_id: 'pat-2',
          patient_code: 'P002',
          patient_name: 'Ravi Kumar',
          has_critical: false,
          critical_count: 0,
          has_abnormal: false,
          abnormal_count: 0,
          unapproved_parameter_codes: [],
          has_own_entered_conflict: false,
          is_correcting_released_report: false,
          has_signed_missing_report: true,
          signed_test_count: 2,
          queue_status: 'signed_missing_report',
        },
      ],
      next_cursor: null,
      caller_sign_status: {
        is_explicit_pathologist: false,
        has_complete_credentials: false,
      },
    };

    const listVerifyQueue = vi
      .fn()
      .mockImplementation((filters: { cursor?: string }) => of(filters.cursor ? page2 : page1));

    TestBed.configureTestingModule({
      imports: [LabVerifyQueueComponent],
      providers: [
        provideRouter([]),
        { provide: LabResultsService, useValue: { listVerifyQueue } },
        {
          provide: StaffStateService,
          useValue: { hasExplicitRole: () => false },
        },
      ],
    });

    const fixture = TestBed.createComponent(LabVerifyQueueComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('View only:');
    expect(text).toContain('A Super admin needs that role too');
    expect(text).toContain('FL-1001');
    expect(text).toContain('Complete Blood Count');
    expect(text).toContain('Liver Function');
    expect(text).not.toContain('of 2 signed');
    expect(text).toContain('Critical (1)');
    expect(text).toContain('Out of range (1)');
    expect(text).toContain('1 not assessed');
    expect(text).toContain('Unapproved ranges (1)');
    expect(text).toContain('Own entry conflict');
    expect(text).toContain('A released report is being corrected');

    // Only the list scrolls, every warning stays in the row, and the tests are readable in full on hover.
    const list = fixture.nativeElement.querySelector(
      '.admin-fixed > .admin-list section > .admin-list-scroll',
    ) as HTMLElement;
    expect(list.querySelector('input, select')).toBeNull();
    expect(list.querySelectorAll('col').length).toBe(list.querySelectorAll('th').length);
    expect(list.querySelector<HTMLElement>('.admin-line-text')?.title).toBe(
      'Complete Blood Count, Liver Function',
    );
    expect(list.querySelector('.admin-line-text ui-status-badge')).toBeNull();

    const loadMoreBtn = [...fixture.nativeElement.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Load more'),
    ) as HTMLButtonElement;
    expect(loadMoreBtn).toBeTruthy();
    loadMoreBtn.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('FL-1002');
    expect(fixture.nativeElement.textContent).toContain('Signed, report not created');
    expect(listVerifyQueue).toHaveBeenCalledWith(expect.objectContaining({ cursor: 'cur-2' }));
  });

  it('reads status & critical filters from queryParams and toggles criticalOnly', async () => {
    const listVerifyQueue = vi.fn().mockReturnValue(
      of({
        kind: 'lab_verify_queue',
        items: [],
        next_cursor: null,
        caller_sign_status: {
          is_explicit_pathologist: true,
          has_complete_credentials: true,
        },
      }),
    );

    TestBed.configureTestingModule({
      imports: [LabVerifyQueueComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParamMap: convertToParamMap({
                status: 'awaiting_sign_off',
                critical: 'true',
              }),
            },
          },
        },
        { provide: LabResultsService, useValue: { listVerifyQueue } },
        {
          provide: StaffStateService,
          useValue: { hasExplicitRole: () => true },
        },
      ],
    });

    const fixture = TestBed.createComponent(LabVerifyQueueComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.componentInstance.statusFilter()).toBe('awaiting_sign_off');
    expect(fixture.componentInstance.criticalOnly()).toBe(true);
    expect(listVerifyQueue).toHaveBeenCalledWith({
      search: '',
      status: 'awaiting_sign_off',
      critical: true,
      limit: 50,
    });

    const toggle = fixture.nativeElement.querySelector(
      '[data-testid="critical-only-toggle"]',
    ) as HTMLButtonElement;
    toggle.click();
    await fixture.whenStable();

    expect(fixture.componentInstance.criticalOnly()).toBe(false);
    expect(listVerifyQueue).toHaveBeenLastCalledWith({
      search: '',
      status: 'awaiting_sign_off',
      critical: undefined,
      limit: 50,
    });
  });
});
