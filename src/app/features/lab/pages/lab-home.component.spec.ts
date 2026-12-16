import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import type { LabHomeResponse } from '../models/lab-results.models';
import { LabResultsService } from '../services/lab-results.service';
import { LabHomeComponent } from './lab-home.component';

describe('LabHomeComponent (/lab)', () => {
  const sampleResponse: LabHomeResponse = {
    kind: 'lab_home',
    date: '2026-12-14',
    counts: {
      samples_to_receive: 4,
      awaiting_results: 7,
      awaiting_sign_off: 3,
      critical_results: 2,
      reports_not_created: 1,
    },
    latest_patients: [
      {
        order_id: 'ord-1',
        booking_ref: 'FL-2026-2001',
        order_status: 'processing',
        order_created_at: '2026-12-14T04:00:00Z',
        patient_row_id: 'pat-1',
        patient_code: 'PAT-2001',
        patient_name: 'Asha Rao',
        gender: 'female',
        date_of_birth: '1991-04-12',
        age_days: 13000,
        current_attempt: 1,
        collected_at: '2026-12-14T04:30:00Z',
        tube_codes: ['TB-201'],
        test_names: ['Complete Blood Count', 'Lipid Profile', 'HbA1c'],
        not_set_up_test_names: [],
        bench_test_count: 3,
        entered_test_count: 1,
        signed_test_count: 0,
        not_set_up_count: 0,
        missing_item_count: 0,
        has_critical: true,
        has_abnormal: false,
        is_correcting_released_report: false,
        worklist_status: 'in_progress',
      },
      {
        order_id: 'ord-2',
        booking_ref: 'FL-2026-2002',
        order_status: 'processing',
        order_created_at: '2026-12-14T05:00:00Z',
        patient_row_id: 'pat-2',
        patient_code: 'PAT-2002',
        patient_name: 'Ravi Kumar',
        gender: 'male',
        date_of_birth: '1986-08-19',
        age_days: 14700,
        current_attempt: 1,
        collected_at: '2026-12-14T05:20:00Z',
        tube_codes: ['TB-202'],
        test_names: ['Thyroid Function'],
        not_set_up_test_names: [],
        bench_test_count: 1,
        entered_test_count: 1,
        signed_test_count: 0,
        not_set_up_count: 0,
        missing_item_count: 0,
        has_critical: false,
        has_abnormal: false,
        is_correcting_released_report: false,
        worklist_status: 'ready_for_verify',
      },
    ],
  };

  it('renders all 5 stat cards with matching filtered routes and the latest patients table', async () => {
    const getHome = vi.fn().mockReturnValue(of(sampleResponse));
    await TestBed.configureTestingModule({
      imports: [LabHomeComponent],
      providers: [provideRouter([]), { provide: LabResultsService, useValue: { getHome } }],
    }).compileComponents();

    const fixture = TestBed.createComponent(LabHomeComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const links = Array.from(el.querySelectorAll('ui-stat-card a')) as HTMLAnchorElement[];
    const hrefs = links.map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual([
      '/samples?tab=list&stage=to_receive',
      '/lab/results?status=awaiting',
      '/lab/verify?status=awaiting_sign_off',
      '/lab/verify?critical=true',
      '/lab/verify?status=signed_missing_report',
    ]);

    const text = el.textContent ?? '';
    expect(text).toContain('Samples to receive');
    expect(text).toContain('Awaiting results');
    expect(text).toContain('Awaiting sign-off');
    expect(text).toContain('Critical results');
    expect(text).toContain('Reports not created');

    expect(text).toContain('Asha Rao');
    expect(text).toContain('35 Y');
    expect(text).not.toContain('Attempt 1');
    expect(text).toContain('Complete Blood Count');
    expect(text).toContain('+1 more');
    expect(text).toContain('Critical');
    expect(text).toContain('Enter results');
    expect(text).toContain('Review & verify');
    expect(text).not.toContain('bench tests');
  });

  it('shows error state and retries on Retry click', async () => {
    const getHome = vi
      .fn()
      .mockReturnValueOnce(throwError(() => new Error('API unreachable')))
      .mockReturnValueOnce(of({ ...sampleResponse, latest_patients: [] }));

    await TestBed.configureTestingModule({
      imports: [LabHomeComponent],
      providers: [provideRouter([]), { provide: LabResultsService, useValue: { getHome } }],
    }).compileComponents();

    const fixture = TestBed.createComponent(LabHomeComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Could not load lab overview.');
    const retryBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Retry'),
    ) as HTMLButtonElement;
    expect(retryBtn).toBeTruthy();

    retryBtn.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.textContent).toContain('No active lab work right now.');
  });
});
