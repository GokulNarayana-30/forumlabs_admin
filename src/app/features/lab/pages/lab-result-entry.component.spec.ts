import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ApiClientError } from '../../../core/api/api-client.service';
import { ToastService } from '../../../shared/ui/toast.service';
import type { LabWorksheet } from '../models/lab-results.models';
import { LabResultsService } from '../services/lab-results.service';
import { LabResultEntryComponent } from './lab-result-entry.component';

describe('LabResultEntryComponent (/lab/results/:orderId/:patientRowId)', () => {
  const sampleWorksheet: LabWorksheet = {
    order_id: 'ord-1',
    booking_ref: 'FL-1001',
    order_status: 'received_by_lab',
    order_created_at: '2026-12-10T04:00:00Z',
    current_attempt: 1,
    collected_at: '2026-12-10T05:00:00Z',
    patient: {
      patient_row_id: 'pat-1',
      first_name: 'Asha',
      name: 'Asha Rao',
      patient_code: 'P001',
      gender: 'female',
      date_of_birth: '1990-05-01',
      age_days: 13372,
    },
    other_patients: [
      {
        patient_row_id: 'pat-2',
        first_name: 'Ravi',
        name: 'Ravi Rao',
        patient_code: 'P002',
        gender: 'male',
      },
    ],
    has_released_report: true,
    is_correcting_released_report: true,
    all_bench_tests_signed: false,
    has_signed_missing_report: false,
    unapproved_parameter_codes: [],
    unsupported_pdf_fields: [],
    latest_lab_report: null,
    caller_sign_status: {
      is_explicit_pathologist: false,
      has_complete_credentials: false,
    },
    missing_item_lines: [
      {
        order_line_id: 'line-missing',
        position: 2,
        item_name: 'Unlinked Panel',
        sample_tube_id: null,
        tube_code: null,
        tube_status: null,
      },
    ],
    uncovered_order_lines: [],
    tests: [
      {
        work_item_id: null,
        revision: 0,
        catalog_item_id: 'test-cbc',
        test_code: 'CBC',
        test_name: 'Complete Blood Count',
        department: 'Haematology',
        sample_type: 'EDTA',
        container_type: 'Lavender',
        interpretation: null,
        order_line_id: 'line-1',
        order_line_position: 1,
        package_name: null,
        sample_tube: {
          id: 'tube-1',
          tube_code: 'TB-101',
          bottle_barcode: null,
          status: 'received',
          test_ordinal: 1,
        },
        status: 'pending',
        not_set_up: false,
        signed_by: null,
        signed_at: null,
        signed_by_name: null,
        signed_by_title: null,
        signed_by_registration_no: null,
        signed_report_id: null,
        signed_report_version: null,
        corrections: [],
        parameters: [
          {
            id: 'p-hb',
            catalog_item_id: 'test-cbc',
            code: 'CBC.HB',
            name: 'Haemoglobin',
            unit: 'g/dL',
            data_type: 'numeric',
            select_options: null,
            method: 'SLS',
            section: null,
            formula: null,
            sort_order: 1,
            reference_source: null,
            ranges_status: 'approved',
            ranges_revision: 1,
            ranges_edited_at: null,
            ranges_approved_at: null,
            ranges_approved_by_name: null,
            ranges_approved_revision: 1,
            ranges_signature: 'sig',
            active: true,
            ranges: [
              {
                id: 'r-1',
                gender: 'female',
                min_age_days: 0,
                max_age_days: 54788,
                low_value: 12,
                high_value: 16,
                critical_low: 7,
                critical_high: 20,
                text_range: '12 - 16 g/dL',
              },
            ],
          },
          {
            id: 'p-calc',
            catalog_item_id: 'test-cbc',
            code: 'CBC.DOUBLE_HB',
            name: 'Double Hb',
            unit: 'g/dL',
            data_type: 'numeric',
            select_options: null,
            method: null,
            section: null,
            formula: '{HB} * 2',
            sort_order: 2,
            reference_source: null,
            ranges_status: 'approved',
            ranges_revision: 1,
            ranges_edited_at: null,
            ranges_approved_at: null,
            ranges_approved_by_name: null,
            ranges_approved_revision: 1,
            ranges_signature: 'sig2',
            active: true,
            ranges: [],
          },
        ],
        results: [],
      },
      {
        work_item_id: null,
        revision: 0,
        catalog_item_id: 'test-unconfigured',
        test_code: 'UNSET',
        test_name: 'Unconfigured Special Test',
        department: null,
        sample_type: 'Serum',
        container_type: null,
        interpretation: null,
        order_line_id: 'line-3',
        order_line_position: 3,
        package_name: null,
        sample_tube: {
          id: 'tube-3',
          tube_code: 'TB-103',
          bottle_barcode: null,
          status: 'received',
          test_ordinal: 3,
        },
        status: 'pending',
        not_set_up: true,
        signed_by: null,
        signed_at: null,
        signed_by_name: null,
        signed_by_title: null,
        signed_by_registration_no: null,
        signed_report_id: null,
        signed_report_version: null,
        corrections: [],
        parameters: [],
        results: [],
      },
    ],
    prior_attempts: [],
  };

  it('shows Not set up, missing-item warning, critical text, Not assessed, live calculation, 409 value retention, and unsaved guards', async () => {
    const paramMap$ = new BehaviorSubject(
      convertToParamMap({ orderId: 'ord-1', patientRowId: 'pat-1' }),
    );
    const mockService = {
      getWorksheet: vi
        .fn()
        .mockReturnValue(
          of({ kind: 'lab_worksheet', worksheet: structuredClone(sampleWorksheet) }),
        ),
      saveResults: vi
        .fn()
        .mockReturnValue(
          throwError(
            () =>
              new ApiClientError(
                409,
                'stale_work_item_revision',
                'These results were updated by someone else. Reload and try again.',
              ),
          ),
        ),
    };

    await TestBed.configureTestingModule({
      imports: [LabResultEntryComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { paramMap: paramMap$.asObservable(), snapshot: { paramMap: paramMap$.value } },
        },
        { provide: LabResultsService, useValue: mockService },
        { provide: ToastService, useValue: { add: vi.fn(), items: signal([]) } },
      ],
    }).compileComponents();

    const router = TestBed.inject(Router);
    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    const fixture = TestBed.createComponent(LabResultEntryComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const cmp = fixture.componentInstance;
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('36 Y');
    expect(text).not.toContain('IST days');
    expect(text).not.toContain('13372');
    expect(text).toContain('A released report is being corrected');
    expect(text).toContain('Unlinked Panel');
    expect(text).toContain('Not set up');

    // Clean state: canDeactivate & beforeunload allow leaving
    expect(cmp.canDeactivate()).toBe(true);
    const cleanUnload = {
      preventDefault: vi.fn(),
      returnValue: '',
    } as unknown as BeforeUnloadEvent;
    cmp.onBeforeUnload(cleanUnload);
    expect(cleanUnload.preventDefault).not.toHaveBeenCalled();

    // Enter critical low value -> live Critical low badge + Not assessed on zero-range calculated param
    cmp.setValue('test-cbc', 'p-hb', '5');
    fixture.detectChanges();
    expect(cmp.dirty()).toBe(true);
    const viewAfter = cmp.testViews()[0]!;
    expect(viewAfter.rows[0]!.badge.text).toBe('Critical low');
    expect(viewAfter.rows[1]!.displayValue).toBe('10');
    expect(viewAfter.rows[1]!.badge.text).toBe('Not assessed');

    // Unsaved-changes guard on tab close, leave page, and switching patient
    const dirtyUnload = {
      preventDefault: vi.fn(),
      returnValue: '',
    } as unknown as BeforeUnloadEvent;
    cmp.onBeforeUnload(dirtyUnload);
    expect(dirtyUnload.preventDefault).toHaveBeenCalledTimes(1);

    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    expect(cmp.canDeactivate()).toBe(false);
    await cmp.switchPatient('pat-2');
    expect(navSpy).not.toHaveBeenCalled();

    // 409 save conflict keeps user's typed value '5' and shows Reload worksheet button
    await cmp.save();
    fixture.detectChanges();
    expect(cmp.values()['test-cbc:p-hb']).toBe('5');
    expect(fixture.nativeElement.textContent).toContain('Reload worksheet');

    confirmSpy.mockReturnValue(true);
    expect(cmp.canDeactivate()).toBe(true);
    await cmp.switchPatient('pat-2');
    expect(navSpy).toHaveBeenCalledWith(['/lab/results', 'ord-1', 'pat-2']);
    confirmSpy.mockRestore();
  });

  it('sends only entries whose value or comment changed (plus cleared ones) so unchanged pathologist entries keep author (A2)', async () => {
    const paramMap$ = new BehaviorSubject(
      convertToParamMap({ orderId: 'ord-1', patientRowId: 'pat-1' }),
    );
    const twoManualWs = structuredClone(sampleWorksheet);
    twoManualWs.tests[0]!.parameters = [
      twoManualWs.tests[0]!.parameters[0]!,
      {
        ...twoManualWs.tests[0]!.parameters[0]!,
        id: 'p-tlc',
        code: 'CBC.TLC',
        name: 'TLC',
        sort_order: 2,
      },
    ];
    twoManualWs.tests[0]!.status = 'entered';
    twoManualWs.tests[0]!.revision = 2;
    twoManualWs.tests[0]!.results = [
      {
        id: 'r-hb',
        parameter_id: 'p-hb',
        value_text: '13.5',
        value_numeric: 13.5,
        unit: 'g/dL',
        flag: 'normal',
        reference_text: '12 - 16 g/dL',
        comment: null,
        source: 'manual',
        entered_by: 'path-user-1',
        entered_by_name: 'Dr Patho',
        entered_at: '2026-12-10T06:00:00Z',
      },
      {
        id: 'r-tlc',
        parameter_id: 'p-tlc',
        value_text: '7000',
        value_numeric: 7000,
        unit: 'g/dL',
        flag: 'normal',
        reference_text: '12 - 16 g/dL',
        comment: null,
        source: 'manual',
        entered_by: 'lab-user-1',
        entered_by_name: 'Lab Tech',
        entered_at: '2026-12-10T06:00:00Z',
      },
    ];

    const mockService = {
      getWorksheet: vi.fn().mockReturnValue(of({ kind: 'lab_worksheet', worksheet: twoManualWs })),
      saveResults: vi
        .fn()
        .mockReturnValue(of({ kind: 'lab_results_saved', worksheet: twoManualWs })),
    };

    await TestBed.configureTestingModule({
      imports: [LabResultEntryComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { paramMap: paramMap$.asObservable(), snapshot: { paramMap: paramMap$.value } },
        },
        { provide: LabResultsService, useValue: mockService },
        { provide: ToastService, useValue: { add: vi.fn(), items: signal([]) } },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(LabResultEntryComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const cmp = fixture.componentInstance;
    // Edit ONLY p-tlc (leave pathologist's p-hb untouched)
    cmp.setValue('test-cbc', 'p-tlc', '8200');
    await cmp.save();

    expect(mockService.saveResults).toHaveBeenCalledWith('ord-1', 'pat-1', {
      items: [
        {
          catalog_item_id: 'test-cbc',
          expected_revision: 2,
          entries: [{ parameter_id: 'p-tlc', value_text: '8200', comment: null }],
        },
      ],
    });
  });

  it('shows No sample tube for warning when ordered bench tests lack a sample tube (G1)', async () => {
    const paramMap$ = new BehaviorSubject(
      convertToParamMap({ orderId: 'ord-1', patientRowId: 'pat-1' }),
    );
    const wsUncovered: LabWorksheet = {
      ...sampleWorksheet,
      uncovered_order_lines: [
        { order_line_id: 'line-lipid', position: 2, item_name: 'Lipid Panel' },
      ],
    };
    const mockService = {
      getWorksheet: vi.fn().mockReturnValue(of({ kind: 'lab_worksheet', worksheet: wsUncovered })),
      saveResults: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [LabResultEntryComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { paramMap: paramMap$.asObservable(), snapshot: { paramMap: paramMap$.value } },
        },
        { provide: LabResultsService, useValue: mockService },
        { provide: ToastService, useValue: { add: vi.fn(), items: signal([]) } },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(LabResultEntryComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'No sample tube for: Lipid Panel',
    );
  });

  it('moves focus across manual inputs on Enter, keeps sticky save bar, and does not treat method="Calculated" as calculated', async () => {
    const paramMap$ = new BehaviorSubject(
      convertToParamMap({ orderId: 'ord-1', patientRowId: 'pat-1' }),
    );
    const cbc = sampleWorksheet.tests[0]!;
    const manualSecondParam = {
      ...cbc.parameters[0]!,
      id: 'p-manual-2',
      code: 'CBC.MANUAL_METHOD',
      name: 'Calculated-Named Manual',
      method: 'Calculated',
      formula: null,
      sort_order: 3,
      ranges: [],
    };
    const wsWithTwoManuals: LabWorksheet = {
      ...sampleWorksheet,
      tests: [
        {
          ...cbc,
          parameters: [...cbc.parameters, manualSecondParam],
        },
      ],
    };
    const mockService = {
      getWorksheet: vi
        .fn()
        .mockReturnValue(of({ kind: 'lab_worksheet', worksheet: wsWithTwoManuals })),
      saveResults: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [LabResultEntryComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { paramMap: paramMap$.asObservable(), snapshot: { paramMap: paramMap$.value } },
        },
        { provide: LabResultsService, useValue: mockService },
        { provide: ToastService, useValue: { add: vi.fn(), items: signal([]) } },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(LabResultEntryComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="sticky-save-bar"]')).toBeTruthy();
    expect(el.querySelector('[data-testid="top-save-wrap"]')?.className).toContain(
      'hidden md:inline-flex',
    );
    expect(el.querySelector('[data-testid="enter-hint"]')?.className).toContain('hidden md:inline');
    expect(el.querySelector('tbody tr td:nth-child(3)')?.className).toContain('align-middle');
    expect(el.textContent).not.toContain('Attempt 1');

    const manualInputs = Array.from(el.querySelectorAll<HTMLInputElement>('[data-result-input]'));
    expect(manualInputs).toHaveLength(2);

    const firstRowText = el.querySelectorAll('tbody tr')[2]?.textContent ?? '';
    expect(firstRowText).toContain('Calculated-Named Manual');
    const calcBadges = el.querySelectorAll('ui-status-badge');
    // Only Double Hb (with formula) gets a Calculated pill, never method="Calculated".
    const calculatedPillCount = Array.from(calcBadges).filter(
      (b) => b.textContent?.trim() === 'Calculated',
    ).length;
    expect(calculatedPillCount).toBe(1);

    const focusSpy = vi.spyOn(manualInputs[1]!, 'focus');
    const enterEv = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true });
    manualInputs[0]!.dispatchEvent(enterEv);
    expect(enterEv.defaultPrevented).toBe(true);
    expect(focusSpy).toHaveBeenCalledTimes(1);
  });
});
