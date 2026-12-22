import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ApiClientError } from '../../../core/api/api-client.service';
import { StaffStateService } from '../../../core/state/staff-state.service';
import { ToastService } from '../../../shared/ui/toast.service';
import type { LabWorksheet } from '../models/lab-results.models';
import { LabResultsService } from '../services/lab-results.service';
import { LabVerifyDetailComponent } from './lab-verify-detail.component';

function makeWorksheet(overrides: Partial<LabWorksheet> = {}): LabWorksheet {
  return {
    order_id: 'ord-1',
    booking_ref: 'FL-1001',
    order_status: 'processing',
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
    other_patients: [],
    has_released_report: true,
    is_correcting_released_report: true,
    all_bench_tests_signed: false,
    has_signed_missing_report: false,
    unapproved_parameter_codes: [],
    unsupported_pdf_fields: [],
    latest_lab_report: null,
    caller_sign_status: {
      is_explicit_pathologist: true,
      has_complete_credentials: true,
    },
    missing_item_lines: [],
    uncovered_order_lines: [],
    tests: [
      {
        work_item_id: 'wi-1',
        revision: 2,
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
        status: 'entered',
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
            ranges_approved_by_name: 'Dr Path',
            ranges_approved_revision: 1,
            ranges_signature: 'sig',
            active: true,
            ranges: [],
          },
        ],
        results: [
          {
            id: 'r-1',
            parameter_id: 'p-hb',
            value_text: '13.2',
            value_numeric: 13.2,
            unit: 'g/dL',
            flag: 'normal',
            reference_text: '12 - 16 g/dL',
            comment: null,
            source: 'manual',
            entered_by: 'tech-user',
            entered_by_name: 'Lab Tech',
            entered_at: '2026-12-10T06:00:00Z',
          },
        ],
      },
      {
        work_item_id: null,
        revision: 0,
        catalog_item_id: 'test-unset',
        test_code: 'UNSET',
        test_name: 'Special Assay',
        department: null,
        sample_type: 'Serum',
        container_type: null,
        interpretation: null,
        order_line_id: 'line-2',
        order_line_position: 2,
        package_name: null,
        sample_tube: {
          id: 'tube-2',
          tube_code: 'TB-102',
          bottle_barcode: null,
          status: 'received',
          test_ordinal: 2,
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
    ...overrides,
  };
}

describe('LabVerifyDetailComponent (/lab/verify/:orderId/:patientRowId)', () => {
  function setup(opts: {
    worksheet: LabWorksheet;
    isExplicitPathologist?: boolean;
    isApprover?: boolean;
    isPartnerLab?: boolean;
    currentUserId?: string;
    serviceOverrides?: Partial<LabResultsService>;
  }) {
    const paramMap$ = new BehaviorSubject(
      convertToParamMap({ orderId: 'ord-1', patientRowId: 'pat-1' }),
    );
    const service = {
      getWorksheet: vi
        .fn()
        .mockReturnValue(of({ kind: 'lab_worksheet', worksheet: opts.worksheet })),
      signResults: vi.fn(),
      createReportDraft: vi.fn(),
      reopenWorkItem: vi.fn(),
      ...opts.serviceOverrides,
    };
    const toast = { add: vi.fn() };

    TestBed.configureTestingModule({
      imports: [LabVerifyDetailComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: paramMap$.asObservable() } },
        { provide: LabResultsService, useValue: service },
        { provide: ToastService, useValue: toast },
        {
          provide: StaffStateService,
          useValue: {
            hasExplicitRole: (r: string) =>
              r === 'pathologist' && (opts.isExplicitPathologist ?? true),
            hasRole: () => opts.isApprover ?? false,
            isPartnerLab: () => opts.isPartnerLab ?? false,
            currentUserId: () => opts.currentUserId ?? 'path-user',
          },
        },
      ],
    });

    const fixture = TestBed.createComponent(LabVerifyDetailComponent);
    fixture.detectChanges();
    return { fixture, comp: fixture.componentInstance, service, toast };
  }

  // Owner, 2026-12-21: the pathologist who signs may also release, with the Report approver role.
  it.each([
    [{ isApprover: true }, 'Open Reports to check the PDF and release it to the customer.'],
    [{ isApprover: false }, 'A Report approver releases it in Reports.'],
    [{ isApprover: false, isPartnerLab: true }, 'A Forum Report approver releases it.'],
  ])('says who sends a signed draft (%o)', async (who, text) => {
    const latest_lab_report = {
      report_id: 'rep-1',
      version: 1,
      status: 'draft' as const,
      source: 'lab' as const,
      lab_attempt: 1,
    };
    const { fixture } = setup({ worksheet: makeWorksheet({ latest_lab_report }), ...who });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(text);
  });

  it('disables Sign for super_admin without explicit pathologist role and explains why', async () => {
    const ws = makeWorksheet({
      caller_sign_status: { is_explicit_pathologist: false, has_complete_credentials: true },
    });
    const { fixture, comp } = setup({ worksheet: ws, isExplicitPathologist: false });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(comp.canSignAll()).toBe(false);
    expect(comp.signDisabledReason(ws.tests[0]!)).toContain('also needs the Pathologist role');
    expect(fixture.nativeElement.textContent).toContain('36 Y');
    expect(fixture.nativeElement.textContent).not.toContain('IST days');
    expect(fixture.nativeElement.textContent).not.toContain('13372');
    expect(fixture.nativeElement.textContent).toContain('Not set up tests');
    expect(fixture.nativeElement.textContent).toContain('Special Assay');
    expect(fixture.nativeElement.textContent).toContain('A released report is being corrected.');
  });

  it('disables Sign when own manual entry conflict or unapproved ranges or missing credentials', async () => {
    const missingCreds = makeWorksheet({
      caller_sign_status: { is_explicit_pathologist: true, has_complete_credentials: false },
    });
    const r1 = setup({ worksheet: missingCreds });
    await r1.fixture.whenStable();
    expect(r1.comp.signDisabledReason(missingCreds.tests[0]!)).toContain(
      'Signature Title and Registration No must be set',
    );
    r1.fixture.destroy();
    TestBed.resetTestingModule();

    const ownEntry = makeWorksheet({
      tests: [
        {
          ...makeWorksheet().tests[0]!,
          results: [
            {
              ...makeWorksheet().tests[0]!.results[0]!,
              entered_by: 'path-user',
            },
          ],
        },
      ],
    });
    const r2 = setup({ worksheet: ownEntry, currentUserId: 'path-user' });
    await r2.fixture.whenStable();
    expect(r2.comp.signDisabledReason(ownEntry.tests[0]!)).toContain('four-eyes rule');
    r2.fixture.destroy();
    TestBed.resetTestingModule();

    const unapproved = makeWorksheet({
      tests: [
        {
          ...makeWorksheet().tests[0]!,
          parameters: [
            {
              ...makeWorksheet().tests[0]!.parameters[0]!,
              ranges_status: 'unverified',
            },
          ],
        },
      ],
    });
    const r3 = setup({ worksheet: unapproved });
    await r3.fixture.whenStable();
    expect(r3.comp.signDisabledReason(unapproved.tests[0]!)).toContain(
      'Unapproved parameter ranges: CBC.HB',
    );
  });

  it('shows Signed, report not created when draft creation fails after sign, and retries createReportDraft', async () => {
    const initial = makeWorksheet();
    const afterFailedDraft = makeWorksheet({
      all_bench_tests_signed: true,
      has_signed_missing_report: true,
      tests: [
        {
          ...initial.tests[0]!,
          status: 'signed',
          revision: 3,
          signed_by: 'path-user',
          signed_at: '2026-12-10T07:00:00Z',
          signed_by_name: 'Dr Path',
        },
      ],
    });
    const afterRetry = makeWorksheet({
      all_bench_tests_signed: true,
      has_signed_missing_report: false,
      latest_lab_report: {
        report_id: 'rep-1',
        version: 1,
        status: 'draft',
        source: 'lab',
        lab_attempt: 1,
      },
      tests: [
        {
          ...afterFailedDraft.tests[0]!,
          signed_report_id: 'rep-1',
          signed_report_version: 1,
        },
      ],
    });

    const { fixture, comp, service } = setup({
      worksheet: initial,
      serviceOverrides: {
        signResults: vi.fn().mockReturnValue(
          of({
            kind: 'lab_results_signed',
            signed_work_item_ids: ['wi-1'],
            report_created: false,
            report: null,
            report_error: { code: 'report_creation_failed', message: 'Storage unavailable' },
            worksheet: afterFailedDraft,
          }),
        ),
        createReportDraft: vi.fn().mockReturnValue(
          of({
            kind: 'lab_report_draft_result',
            report_created: true,
            report: { report_id: 'rep-1', version: 1, status: 'draft' },
            worksheet: afterRetry,
          }),
        ),
      },
    });
    await fixture.whenStable();
    fixture.detectChanges();

    await comp.signTests([initial.tests[0]!]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Signed, report not created.');
    expect(fixture.nativeElement.textContent).toContain('Storage unavailable');

    await comp.retryCreateDraft();
    fixture.detectChanges();
    expect(service.createReportDraft).toHaveBeenCalledWith('ord-1', 'pat-1');
    expect(fixture.nativeElement.textContent).toContain('v1');
    expect(fixture.nativeElement.textContent).not.toContain('Signed, report not created.');
  });

  it('keeps typed reopen reason on 409 conflict and enforces unsaved-changes guard', async () => {
    const signedWs = makeWorksheet({
      all_bench_tests_signed: true,
      tests: [
        {
          ...makeWorksheet().tests[0]!,
          status: 'signed',
          revision: 3,
          signed_by: 'path-user',
          signed_at: '2026-12-10T07:00:00Z',
          signed_by_name: 'Dr Path',
        },
      ],
    });

    const { fixture, comp } = setup({
      worksheet: signedWs,
      serviceOverrides: {
        reopenWorkItem: vi
          .fn()
          .mockReturnValue(
            throwError(
              () =>
                new ApiClientError(
                  409,
                  'stale_work_item_revision',
                  'Concurrent modification detected',
                ),
            ),
          ),
      },
    });
    await fixture.whenStable();
    fixture.detectChanges();

    comp.openReopenDialog(signedWs.tests[0]!);
    comp.reopenReason.set('Sample hemolysed on recheck');
    fixture.detectChanges();

    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    expect(comp.canDeactivate()).toBe(false);
    expect(confirmSpy).toHaveBeenCalled();

    comp.onReopenDialogVisibleChange(false);
    expect(comp.reopenDialogOpen()).toBe(true);

    await comp.submitReopen();
    fixture.detectChanges();
    expect(comp.reopenDialogOpen()).toBe(true);
    expect(comp.reopenReason()).toBe('Sample hemolysed on recheck');
    expect(comp.reopenError()).toBe('Concurrent modification detected');
    confirmSpy.mockRestore();
  });

  it('F2: keeps signed test in benchTests with snapshotted parameters even if not_set_up were false via snapshot', async () => {
    const signedWs = makeWorksheet({
      all_bench_tests_signed: true,
      tests: [
        {
          ...makeWorksheet().tests[0]!,
          status: 'signed',
          not_set_up: false,
          revision: 3,
          test_name: 'Frozen CBC Title',
          signed_by: 'other-path',
          signed_at: '2026-12-10T07:00:00Z',
          signed_by_name: 'Dr Signer',
          parameters: [
            {
              ...makeWorksheet().tests[0]!.parameters[0]!,
              name: 'Frozen Hb Snapshot',
            },
          ],
        },
      ],
    });
    const { fixture, comp } = setup({ worksheet: signedWs });
    await fixture.whenStable();
    fixture.detectChanges();

    expect(comp.benchTests()).toHaveLength(1);
    expect(comp.notSetUpTests()).toHaveLength(0);
    expect(fixture.nativeElement.textContent).toContain('Frozen CBC Title');
    expect(fixture.nativeElement.textContent).toContain('Frozen Hb Snapshot');
  });

  it('F4: prompts confirmation listing empty manual & calculated parameters on Sign test and Sign ready tests before sending acknowledge_missing', async () => {
    const base = makeWorksheet();
    const firstTest = base.tests[0]!;
    const secondTest = {
      ...firstTest,
      work_item_id: 'wi-2',
      catalog_item_id: 'cat-2',
      test_name: 'Kidney Function Test',
      parameters: [
        {
          ...firstTest.parameters[0]!,
          id: 'p-cr',
          catalog_item_id: 'cat-2',
          code: 'KFT.CR',
          name: 'Creatinine',
          ranges_status: 'approved' as const,
          active: true,
        },
        {
          ...firstTest.parameters[0]!,
          id: 'p-bun',
          catalog_item_id: 'cat-2',
          code: 'KFT.BUN',
          name: 'BUN Calc',
          formula: '{UREA} / 2.14',
          ranges_status: 'approved' as const,
          active: true,
        },
      ],
      results: [
        {
          ...firstTest.results[0]!,
          id: 'r-cr',
          parameter_id: 'p-cr',
        },
      ],
    };

    const wsWithMissing = makeWorksheet({
      tests: [firstTest, secondTest],
    });
    const signSpy = vi.fn().mockReturnValue(
      of({
        kind: 'lab_results_signed',
        signed_work_item_ids: ['wi-2'],
        report_created: false,
        report: null,
        report_error: null,
        worksheet: wsWithMissing,
      }),
    );

    const { fixture, comp } = setup({
      worksheet: wsWithMissing,
      serviceOverrides: { signResults: signSpy },
    });
    await fixture.whenStable();
    fixture.detectChanges();

    // 1. Single test sign -> opens confirmation dialog instead of posting directly
    await comp.signTests([secondTest]);
    fixture.detectChanges();
    expect(signSpy).not.toHaveBeenCalled();
    expect(comp.missingConfirmDialogOpen()).toBe(true);
    expect(comp.pendingMissingParameters().map((p) => p.code)).toEqual(['KFT.BUN']);
    expect(comp.pendingMissingParameters()[0]!.isCalculated).toBe(true);

    // Cancel closes cleanly
    comp.onMissingConfirmVisibleChange(false);
    expect(comp.missingConfirmDialogOpen()).toBe(false);
    expect(signSpy).not.toHaveBeenCalled();

    // 2. "Sign ready tests" (Sign all) -> opens confirmation dialog too, then confirm sends acknowledge_missing: true
    await comp.signTests(comp.eligibleTests());
    fixture.detectChanges();
    expect(signSpy).not.toHaveBeenCalled();
    expect(comp.missingConfirmDialogOpen()).toBe(true);
    expect(comp.pendingSignTargets().map((t) => t.work_item_id)).toEqual(['wi-1', 'wi-2']);
    expect(comp.pendingMissingParameters().map((p) => p.code)).toEqual(['KFT.BUN']);

    await comp.confirmMissingAndSign();
    expect(signSpy).toHaveBeenCalledWith('ord-1', 'pat-1', {
      items: [
        { work_item_id: 'wi-1', expected_revision: 2 },
        { work_item_id: 'wi-2', expected_revision: 2 },
      ],
      acknowledge_missing: true,
    });
  });

  it('F5: displays unsupported PDF patient name warning before user presses Sign without transliterating name', async () => {
    const base = makeWorksheet();
    const wsZoe = makeWorksheet({
      patient: { ...base.patient, name: 'Zo\u00eb Patient' },
      unsupported_pdf_fields: [
        {
          field: 'patient_name',
          message: 'Unsupported character(s) in patient_name: "\u00eb" (U+00EB)',
          is_patient_name: true,
        },
      ],
    });
    const { fixture } = setup({ worksheet: wsZoe });
    await fixture.whenStable();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Zo\u00eb Patient');
    expect(text).toContain('the full report must be made outside and uploaded on the Reports page');
  });

  it('F7: states that manually uploaded PDF must contain ALL patient tests and replaces open lab draft', async () => {
    const base = makeWorksheet();
    const withNotSetUp = makeWorksheet({
      tests: [
        ...base.tests,
        {
          ...base.tests[0]!,
          catalog_item_id: 'cat-nsu',
          test_code: 'NSU',
          test_name: 'Unconfigured Panel',
          not_set_up: true,
          parameters: [],
          results: [],
        },
      ],
    });
    const { fixture } = setup({ worksheet: withNotSetUp });
    await fixture.whenStable();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Unconfigured Panel');
    expect(text).toContain('must contain ALL of the patient');
    expect(text).toContain('withdraws and replaces any open lab draft');
  });

  it('G1: displays No sample tube for warning when ordered bench test has no current-attempt tube', async () => {
    const wsUncovered = makeWorksheet({
      uncovered_order_lines: [
        { order_line_id: 'line-lipid', position: 2, item_name: 'Lipid Panel' },
      ],
    });
    const { fixture } = setup({ worksheet: wsUncovered });
    await fixture.whenStable();
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'No sample tube for: Lipid Panel',
    );
  });

  it('keeps sticky Sign bar, highlights critical results with solid red and words, and shows Calculated only for calculated results', async () => {
    const base = makeWorksheet();
    const hbTest = base.tests[0]!;
    const wsCrit = makeWorksheet({
      tests: [
        {
          ...hbTest,
          parameters: [
            { ...hbTest.parameters[0]!, method: 'Calculated', formula: null },
            {
              ...hbTest.parameters[0]!,
              id: 'p-calc',
              code: 'CBC.CALC',
              name: 'Derived Index',
              formula: '{CBC.HB} * 2',
              sort_order: 2,
            },
          ],
          results: [
            {
              ...hbTest.results[0]!,
              value_text: '5.5',
              value_numeric: 5.5,
              flag: 'critical_low',
              source: 'manual',
              entered_by_name: 'Lab Tech One',
            },
            {
              id: 'r-calc',
              parameter_id: 'p-calc',
              value_text: '11',
              value_numeric: 11,
              unit: 'g/dL',
              flag: 'normal',
              reference_text: '20 - 30',
              comment: null,
              source: 'calculated',
              entered_by: null,
              entered_by_name: null,
              entered_at: '2026-12-10T06:00:00Z',
            },
          ],
        },
      ],
    });
    const { fixture } = setup({ worksheet: wsCrit, isExplicitPathologist: true });
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="sticky-verify-bar"]')).toBeTruthy();
    expect(el.textContent).not.toContain('Attempt 1');
    expect(el.textContent).not.toContain('report_approver');

    const rows = el.querySelectorAll('tbody tr');
    expect(rows[0]!.className).toContain('bg-red-50');
    expect(rows[0]!.textContent).toContain('Critical low');
    expect(rows[0]!.textContent).toContain('Lab Tech One');
    expect(rows[0]!.textContent).not.toContain('Calculated');
    const critPill = rows[0]!.querySelector('ui-status-badge > span');
    expect(critPill?.className).toContain('bg-red-700');

    expect(rows[1]!.textContent).toContain('Calculated');
  });

  it('A1: does not sign results that no longer match the setup, and says what to do', async () => {
    const outdated = makeWorksheet();
    outdated.tests[0]!.outdated_parameter_codes = ['CBC.HB'];
    const { fixture, comp } = setup({ worksheet: outdated });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(comp.signDisabledReason(outdated.tests[0]!)).toContain('(CBC.HB). Open Result entry');
    expect(comp.canSignAll()).toBe(false);
    expect(fixture.nativeElement.textContent).toContain(
      'do not match the current setup of the test (CBC.HB)',
    );
  });

  it('A1: explains it when the setup changed while the page was open', async () => {
    const signResults = vi.fn().mockReturnValue(
      throwError(
        () =>
          new ApiClientError(409, 'results_outdated', 'Some results do not match.', {
            parameter_codes: ['CBC.HB'],
          }),
      ),
    );
    const { fixture, comp } = setup({
      worksheet: makeWorksheet(),
      serviceOverrides: { signResults },
    });
    await fixture.whenStable();
    await comp.signTests(comp.eligibleTests());
    fixture.detectChanges();
    expect(signResults).toHaveBeenCalledTimes(1);
    expect(comp.actionError()).toContain('(CBC.HB). Open Result entry, check them and save them');
    expect(fixture.nativeElement.textContent).toContain('Reload worksheet');
  });

  it('shows a switched-off result to the signer, because it is printed on the report', async () => {
    const ws = makeWorksheet();
    ws.tests[0]!.parameters[0]!.active = false;
    ws.tests[0]!.parameters[0]!.ranges_status = 'unverified';
    const { fixture, comp } = setup({ worksheet: ws });
    await fixture.whenStable();
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('13.2');
    expect(text).toContain('Its saved result is still printed on the report.');
    expect(comp.signDisabledReason(ws.tests[0]!)).toBeNull();
  });
});
