import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StaffStateService } from '../../../core/state/staff-state.service';
import { ToastService } from '../../../shared/ui/toast.service';
import type { LabTestListItem } from '../models/lab-setup.models';
import { LabSetupService } from '../services/lab-setup.service';
import { LabTestSetupListComponent } from './lab-test-setup-list.component';

describe('LabTestSetupListComponent (/lab/setup/ranges)', () => {
  const sampleTests: LabTestListItem[] = [
    {
      catalog_item_id: 'cbc',
      code: 'CBC',
      name: 'Complete Blood Count',
      sample_type: 'EDTA',
      active: true,
      department: 'Haematology',
      container_type: 'Lavender tube',
      parameter_count: 2,
      approved_parameter_count: 1,
      unverified_parameter_count: 1,
      range_count: 3,
      setup_status: 'needs_review',
    },
    {
      catalog_item_id: 'glucose',
      code: 'GLU',
      name: 'Fasting Glucose',
      sample_type: 'Fluoride',
      active: true,
      department: 'Biochemistry',
      container_type: 'Grey tube',
      parameter_count: 0,
      approved_parameter_count: 0,
      unverified_parameter_count: 0,
      range_count: 0,
      setup_status: 'not_set_up',
    },
  ];

  let mockSetup: {
    listTests: ReturnType<typeof vi.fn>;
    getTestSetup: ReturnType<typeof vi.fn>;
    updateTestProfile: ReturnType<typeof vi.fn>;
    createParameter: ReturnType<typeof vi.fn>;
  };
  let mockStaffState: {
    hasRole: ReturnType<typeof vi.fn>;
    isPartnerLab: ReturnType<typeof signal<boolean>>;
  };

  beforeEach(async () => {
    mockSetup = {
      listTests: vi.fn().mockReturnValue(of({ kind: 'lab_tests', tests: sampleTests })),
      getTestSetup: vi.fn(),
      updateTestProfile: vi.fn().mockReturnValue(of({ kind: 'lab_test_profile_updated' })),
      createParameter: vi.fn().mockReturnValue(of({ kind: 'lab_parameter_created' })),
    };
    mockStaffState = {
      hasRole: vi.fn().mockReturnValue(true),
      isPartnerLab: signal(false),
    };

    await TestBed.configureTestingModule({
      imports: [LabTestSetupListComponent],
      providers: [
        provideRouter([]),
        { provide: LabSetupService, useValue: mockSetup },
        { provide: StaffStateService, useValue: mockStaffState },
        { provide: ToastService, useValue: { add: vi.fn(), items: signal([]) } },
      ],
    }).compileComponents();
  });

  it('renders verification badges and filters tests by search & setup status', async () => {
    const fixture = TestBed.createComponent(LabTestSetupListComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Complete Blood Count');
    expect(text).toContain('Not checked by a pathologist');
    expect(text).toContain('Fasting Glucose');
    expect(text).toContain('Not set up');

    fixture.componentInstance.search.set('Glucose');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Fasting Glucose');
    expect(fixture.nativeElement.textContent).not.toContain('Complete Blood Count');
  });

  it('hides setup mutation buttons for lab_staff (read-only view)', async () => {
    mockStaffState.hasRole.mockReturnValue(false);
    const fixture = TestBed.createComponent(LabTestSetupListComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).not.toContain('Add parameter');
    expect(text).toContain('View ranges');
  });

  it('Item 7: disables Save profile until profile loads and offers Retry on failure', async () => {
    mockSetup.getTestSetup
      .mockReturnValueOnce(throwError(() => new Error('Network error')))
      .mockReturnValueOnce(
        of({
          kind: 'lab_test_setup',
          test: {
            catalog_item_id: 'cbc',
            code: 'CBC',
            name: 'Complete Blood Count',
            sample_type: 'EDTA',
            active: true,
            profile: {
              department: 'Haematology',
              interpretation: 'Keep report note intact',
              container_type: 'Lavender tube',
              updated_at: null,
            },
            parameters: [],
          },
        }),
      );

    const fixture = TestBed.createComponent(LabTestSetupListComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    await fixture.componentInstance.openProfileDialog(sampleTests[0]!);
    fixture.detectChanges();
    expect(fixture.componentInstance.profileLoaded()).toBe(false);
    expect(fixture.componentInstance.profileLoadError()).toBeTruthy();

    await fixture.componentInstance.saveProfile();
    expect(mockSetup.updateTestProfile).not.toHaveBeenCalled();

    await fixture.componentInstance.loadProfileForTarget();
    fixture.detectChanges();
    expect(fixture.componentInstance.profileLoaded()).toBe(true);
    expect(fixture.componentInstance.profileInterpretation()).toBe('Keep report note intact');

    await fixture.componentInstance.saveProfile();
    expect(mockSetup.updateTestProfile).toHaveBeenCalledWith('cbc', {
      department: 'Haematology',
      container_type: 'Lavender tube',
      interpretation: 'Keep report note intact',
    });
  });

  it('N2: shows read-only normal ranges (hiding setup mutations) when isPartnerLab() is true', async () => {
    mockStaffState.isPartnerLab.set(true);
    mockStaffState.hasRole.mockReturnValue(true);

    const fixture = TestBed.createComponent(LabTestSetupListComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).not.toContain('Add parameter');
    expect(text).not.toContain('Edit note');
    expect(text).toContain('View ranges');
    expect(text).toContain('Read-only reference intervals set by Forum Labs');
  });
});
