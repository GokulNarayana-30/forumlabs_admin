import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError } from '../../../core/api/api-client.service';
import { StaffStateService } from '../../../core/state/staff-state.service';
import { ToastService } from '../../../shared/ui/toast.service';
import type { LabTestDetail } from '../models/lab-setup.models';
import { LabSetupService } from '../services/lab-setup.service';
import { LabRangeEditorComponent } from './lab-range-editor.component';

describe('LabRangeEditorComponent (/lab/setup/ranges/:catalogItemId)', () => {
  const unverifiedDetail: LabTestDetail = {
    catalog_item_id: 'cbc',
    code: 'CBC',
    name: 'Complete Blood Count',
    sample_type: 'EDTA',
    active: true,
    profile: {
      department: 'Haematology',
      interpretation: null,
      container_type: 'Lavender',
      updated_at: null,
    },
    parameters: [
      {
        id: 'p-hb',
        catalog_item_id: 'cbc',
        code: 'CBC.HB',
        name: 'Haemoglobin',
        unit: 'g/dL',
        data_type: 'numeric',
        select_options: null,
        method: 'SLS',
        section: 'Red cell indices',
        formula: null,
        sort_order: 1,
        reference_source: 'NABL Guideline 2025',
        ranges_status: 'unverified',
        ranges_revision: 1,
        ranges_edited_at: null,
        ranges_approved_at: null,
        ranges_approved_by_name: null,
        ranges_approved_revision: null,
        ranges_signature: '["NABL Guideline 2025","any|0|4382|||||No paediatric interval set"]',
        active: true,
        ranges: [
          {
            id: 'r-1',
            gender: 'any',
            min_age_days: 0,
            max_age_days: 4382,
            low_value: null,
            high_value: null,
            critical_low: null,
            critical_high: null,
            text_range: 'No paediatric interval set',
          },
        ],
      },
    ],
  };

  let mockSetup: {
    getTestSetup: ReturnType<typeof vi.fn>;
    replaceParameterRanges: ReturnType<typeof vi.fn>;
    approveParameterRanges: ReturnType<typeof vi.fn>;
    approveTestRanges: ReturnType<typeof vi.fn>;
    updateParameter: ReturnType<typeof vi.fn>;
    createParameter: ReturnType<typeof vi.fn>;
  };
  let mockStaffState: {
    hasRole: ReturnType<typeof vi.fn>;
    hasExplicitRole: ReturnType<typeof vi.fn>;
    isPartnerLab: ReturnType<typeof signal<boolean>>;
  };

  beforeEach(async () => {
    mockSetup = {
      getTestSetup: vi
        .fn()
        .mockReturnValue(of({ kind: 'lab_test_setup', test: structuredClone(unverifiedDetail) })),
      replaceParameterRanges: vi.fn(),
      approveParameterRanges: vi.fn(),
      approveTestRanges: vi.fn(),
      updateParameter: vi.fn(),
      createParameter: vi.fn(),
    };
    mockStaffState = {
      hasRole: vi.fn().mockReturnValue(true),
      hasExplicitRole: vi.fn().mockReturnValue(true),
      isPartnerLab: signal(false),
    };

    await TestBed.configureTestingModule({
      imports: [LabRangeEditorComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ catalogItemId: 'cbc' }) } },
        },
        { provide: LabSetupService, useValue: mockSetup },
        { provide: StaffStateService, useValue: mockStaffState },
        { provide: ToastService, useValue: { add: vi.fn(), items: signal([]) } },
      ],
    }).compileComponents();
  });

  it('displays reference_source, "Not checked by a pathologist", and evaluates text-only intervals as "Not assessed"', async () => {
    const fixture = TestBed.createComponent(LabRangeEditorComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('NABL Guideline 2025');
    expect(text).toContain('Not checked by a pathologist');
    expect(text).toContain('Approve ranges');

    // Text-only paediatric interval ("No paediatric interval set") must evaluate as Not assessed
    fixture.componentInstance.trySex.set('male');
    fixture.componentInstance.tryAge.set('5');
    fixture.componentInstance.tryAgeUnit.set('years');
    fixture.componentInstance.tryValue.set('12.5');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Not assessed');
  });

  it('does NOT show Approve ranges for super_admin alone without explicit pathologist role', async () => {
    mockStaffState.hasRole.mockReturnValue(true);
    mockStaffState.hasExplicitRole.mockReturnValue(false);

    const fixture = TestBed.createComponent(LabRangeEditorComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).not.toContain('Approve ranges');
    expect(text).toContain('Only someone with the Pathologist role can approve');
  });

  it('calls approveParameterRanges with expected_revision + base_signature and surfaces 409 stale-revision banner', async () => {
    const approvedParam = {
      ...unverifiedDetail.parameters[0]!,
      ranges_status: 'approved' as const,
      ranges_approved_at: '2026-12-13T05:00:00Z',
      ranges_approved_by_name: 'Dr Path',
      ranges_approved_revision: 1,
    };
    mockSetup.approveParameterRanges.mockReturnValueOnce(
      of({ kind: 'lab_ranges_approved', parameter: approvedParam }),
    );

    const fixture = TestBed.createComponent(LabRangeEditorComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    await fixture.componentInstance.approveRanges();
    expect(mockSetup.approveParameterRanges).toHaveBeenCalledWith('p-hb', {
      expected_revision: 1,
      base_signature: unverifiedDetail.parameters[0]!.ranges_signature,
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Checked by pathologist');

    // Now test 409 stale-revision error handling on saveRanges
    mockSetup.replaceParameterRanges.mockReturnValueOnce(
      throwError(
        () =>
          new ApiClientError(
            409,
            'stale_parameter_revision',
            'This parameter was changed by someone else. Reload and try again.',
          ),
      ),
    );
    fixture.componentInstance.source.set('Updated source');
    fixture.detectChanges();
    await fixture.componentInstance.saveRanges();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(
      'This parameter was changed by someone else',
    );
  });

  it('Items 1 & 7: warns on unit change and blocks leaving/closing/saving-edit/adding when ranges are dirty', async () => {
    const fixture = TestBed.createComponent(LabRangeEditorComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const cmp = fixture.componentInstance;

    // Clean state: canDeactivate & beforeunload allow leaving
    expect(cmp.canDeactivate()).toBe(true);
    const cleanUnload = {
      preventDefault: vi.fn(),
      returnValue: 'initial',
    } as unknown as BeforeUnloadEvent;
    cmp.onBeforeUnload(cleanUnload);
    expect(cleanUnload.preventDefault).not.toHaveBeenCalled();

    // Edit dialog: changing unit surfaces non-conversion warning
    cmp.openEditParameterDialog(cmp.selected()!);
    fixture.detectChanges();
    expect(cmp.editUnitChanged()).toBe(false);
    cmp.editUnit.set('mmol/L');
    fixture.detectChanges();
    expect(cmp.editUnitChanged()).toBe(true);
    expect(fixture.nativeElement.textContent).toContain(
      'Changing the unit does NOT convert existing numeric limits',
    );

    // Dirty state: unsaved-changes guards prompt on route leave, tab close, edit save, and add parameter
    cmp.source.set('Unsaved edit');
    expect(cmp.dirty()).toBe(true);

    const dirtyUnload = {
      preventDefault: vi.fn(),
      returnValue: 'initial',
    } as unknown as BeforeUnloadEvent;
    cmp.onBeforeUnload(dirtyUnload);
    expect(dirtyUnload.preventDefault).toHaveBeenCalledTimes(1);

    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    expect(cmp.canDeactivate()).toBe(false);

    await cmp.saveEditedParameter();
    expect(mockSetup.updateParameter).not.toHaveBeenCalled();

    cmp.openAddParameterDialog();
    expect(cmp.addDialogOpen()).toBe(false);

    confirmSpy.mockReturnValue(true);
    expect(cmp.canDeactivate()).toBe(true);
    cmp.openAddParameterDialog();
    expect(cmp.addDialogOpen()).toBe(true);
    confirmSpy.mockRestore();
  });

  describe('approve all ranges', () => {
    const hb = unverifiedDetail.parameters[0]!;
    const band = hb.ranges[0]!;
    const detail: LabTestDetail = {
      ...unverifiedDetail,
      parameters: [
        {
          ...hb,
          ranges: [
            {
              ...band,
              gender: 'male',
              min_age_days: 0,
              max_age_days: 54788,
              low_value: 13,
              high_value: 17,
              critical_low: 7,
              text_range: 'Adult men 13 to 17',
            },
          ],
        },
        { ...hb, id: 'p-wbc', code: 'CBC.WBC', name: 'White cells', ranges_signature: 'wbc' },
        { ...hb, id: 'p-note', code: 'CBC.NOTE', name: 'Comment', ranges: [] },
        { ...hb, id: 'p-old', code: 'CBC.OLD', name: 'Old one', active: false },
        { ...hb, id: 'p-done', code: 'CBC.DONE', name: 'Done one', ranges_status: 'approved' },
      ],
    };

    async function open() {
      mockSetup.getTestSetup.mockReturnValue(
        of({ kind: 'lab_test_setup', test: structuredClone(detail) }),
      );
      const fixture = TestBed.createComponent(LabRangeEditorComponent);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      const button = (text: string) =>
        [...el.querySelectorAll('button')].find((b) => b.textContent?.includes(text));
      const dialog = () => el.querySelector('[role=dialog]');
      const click = async (text: string) => {
        button(text)!.click();
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
      };
      return { fixture, el, button, dialog, click };
    }

    it('shows every unchecked range first, and ticks only parameters that have one', async () => {
      const { dialog, click, fixture } = await open();
      await click('Approve all ranges (3)');
      const text = dialog()!.textContent!.replace(/\s+/g, ' ');
      expect(text).toContain(
        'Male, All ages: 13 - 17 g/dL · critical low 7 · prints "Adult men 13 to 17"',
      );
      expect(text).toContain('No band for: female All ages');
      expect(text).toContain('No normal range.');
      expect(text).toContain('Source: NABL Guideline 2025');
      expect(text).not.toContain('Old one');
      expect(text).not.toContain('Done one');
      expect([...fixture.componentInstance.approveAllTicked()]).toEqual(['p-hb', 'p-wbc']);
      expect(mockSetup.approveTestRanges).not.toHaveBeenCalled();
    });

    it('approves exactly the ticked parameters, as they were shown', async () => {
      const { dialog, click, el, button } = await open();
      mockSetup.approveTestRanges.mockReturnValueOnce(
        of({
          kind: 'lab_test_ranges_approved',
          parameters: detail.parameters
            .slice(1, 3)
            .map((p) => ({ ...p, ranges_status: 'approved' })),
        }),
      );
      await click('Approve all ranges (3)');
      const boxes = dialog()!.querySelectorAll<HTMLInputElement>('input[type=checkbox]');
      boxes[0]!.click();
      boxes[2]!.click();
      await click('Approve 2 of 3');
      expect(mockSetup.approveTestRanges).toHaveBeenCalledExactlyOnceWith('cbc', {
        parameters: [
          { parameter_id: 'p-wbc', expected_revision: 1, base_signature: 'wbc' },
          { parameter_id: 'p-note', expected_revision: 1, base_signature: hb.ranges_signature },
        ],
      });
      expect(dialog()).toBeNull();
      expect(el.textContent).toContain('Approved 2 parameters. 1 still not checked.');
      expect(button('Approve all ranges')).toBeUndefined();
    });

    it('says nothing was approved when a range changed in the meantime', async () => {
      const { click, el, dialog } = await open();
      mockSetup.approveTestRanges.mockReturnValueOnce(
        throwError(() => new ApiClientError(409, 'stale_parameter_revision', 'Changed')),
      );
      await click('Approve all ranges (3)');
      await click('Approve 2 of 3');
      expect(dialog()).toBeNull();
      expect(el.querySelector('[role=alert]')?.textContent).toContain('nothing was approved');

      mockSetup.approveTestRanges.mockReturnValueOnce(
        throwError(() => new ApiClientError(0, 'network_error', 'Connection lost.')),
      );
      await click('Approve all ranges (3)');
      await click('Approve 2 of 3');
      const lost = el.querySelector('[role=alert]')?.textContent;
      expect(lost).toContain('Reload to see which are approved');
      expect(lost).not.toContain('nothing was approved');
    });

    it('is hidden without the pathologist role, and waits for unsaved changes', async () => {
      const { fixture, button } = await open();
      fixture.componentInstance.source.set('Unsaved');
      fixture.detectChanges();
      expect(button('Approve all ranges')!.disabled).toBe(true);
      mockStaffState.hasExplicitRole.mockReturnValue(false);
      expect((await open()).button('Approve all ranges')).toBeUndefined();
    });
  });

  // The same mistake as in result entry (audit 1 January 2027, H1): an answer filled the editor again.
  describe('an answer that arrives while somebody types on', () => {
    const hb = unverifiedDetail.parameters[0]!;
    const tlc = { ...hb, id: 'p-tlc', code: 'CBC.TLC', name: 'TLC', reference_source: 'TLC book' };
    type Answer = { kind: string; parameter: typeof hb };
    let running: Subject<Answer>;

    async function open() {
      running = new Subject<Answer>();
      mockSetup.getTestSetup.mockReturnValue(
        of({
          kind: 'lab_test_setup',
          test: { ...structuredClone(unverifiedDetail), parameters: structuredClone([hb, tlc]) },
        }),
      );
      mockSetup.replaceParameterRanges.mockReturnValue(running);
      mockSetup.approveParameterRanges.mockReturnValue(running);
      const fixture = TestBed.createComponent(LabRangeEditorComponent);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      return fixture.componentInstance;
    }
    const finish = (parameter: typeof hb) => {
      running.next({ kind: 'lab_ranges_saved', parameter });
      running.complete();
    };

    it('keeps what was typed while the ranges were saved, as not saved yet', async () => {
      const cmp = await open();
      cmp.source.set('New source');
      const save = cmp.saveRanges();
      cmp.source.set('New source, page 12');
      cmp.updateRow(cmp.rows()[0]!.key, { low: '12' });
      finish({ ...hb, reference_source: 'New source', ranges_revision: 2 });
      await save;
      expect(cmp.source()).toBe('New source, page 12');
      expect(cmp.rows()[0]!.low).toBe('12');
      expect(cmp.dirty()).toBe(true);
      expect(cmp.selected()!.ranges_revision).toBe(2);
      cmp.discard();
      expect(cmp.source()).toBe('New source');
    });

    it('takes the answer as it is when nothing was typed in the meantime', async () => {
      const cmp = await open();
      cmp.source.set(' New source ');
      const save = cmp.saveRanges();
      finish({ ...hb, reference_source: 'New source', ranges_revision: 2 });
      await save;
      expect(cmp.source()).toBe('New source');
      expect(cmp.dirty()).toBe(false);
    });

    it.each(['saveRanges', 'approveRanges'] as const)(
      'never puts the ranges of one parameter into the editor of another one (%s)',
      async (action) => {
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        const cmp = await open();
        if (action === 'saveRanges') cmp.source.set('New source');
        const done = cmp[action]();
        cmp.selectParameter('p-tlc');
        finish({ ...hb, reference_source: 'New source', ranges_revision: 2 });
        await done;
        expect(cmp.selected()!.id).toBe('p-tlc');
        expect(cmp.source()).toBe('TLC book');
        expect(cmp.dirty()).toBe(false);
        expect(cmp.notice()?.text).toMatch(/^Haemoglobin: /);
        cmp.selectParameter('p-hb');
        expect(cmp.source()).toBe('New source');
        vi.restoreAllMocks();
      },
    );
  });

  it('N2: enforces read-only view for partner lab staff even with pathologist role', async () => {
    mockStaffState.isPartnerLab.set(true);
    mockStaffState.hasRole.mockReturnValue(true);
    mockStaffState.hasExplicitRole.mockReturnValue(true);

    const fixture = TestBed.createComponent(LabRangeEditorComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Normal ranges');
    expect(text).not.toContain('Approve ranges');
    expect(text).not.toContain('Save ranges');
    expect(text).not.toContain('Add parameter');
    expect(text).not.toContain('Edit parameter');
    expect(text).not.toContain('Add band');
  });
});
