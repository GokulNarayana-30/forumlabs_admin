import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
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
    expect(text).toContain('Requires an explicit Pathologist role');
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
