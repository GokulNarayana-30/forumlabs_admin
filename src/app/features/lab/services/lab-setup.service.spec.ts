import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../../../core/api/api-client.service';
import { StaffStateService } from '../../../core/state/staff-state.service';
import { LabSetupService } from './lab-setup.service';

describe('LabSetupService', () => {
  let service: LabSetupService;
  let mockApi: {
    get: ReturnType<typeof vi.fn>;
    post: ReturnType<typeof vi.fn>;
    patch: ReturnType<typeof vi.fn>;
    put: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    mockApi = {
      get: vi.fn(),
      post: vi.fn(),
      patch: vi.fn(),
      put: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [LabSetupService, { provide: ApiClient, useValue: mockApi }],
    });
    service = TestBed.inject(LabSetupService);
  });

  it('calls GET /staff/lab/tests and /staff/lab/tests/:id with filters', async () => {
    mockApi.get.mockReturnValue(of({ kind: 'lab_tests', tests: [] }));
    await firstValueFrom(
      service.listTests({ search: 'cbc', status: 'needs_review', active: 'active' }),
    );
    expect(mockApi.get).toHaveBeenCalledWith('/staff/lab/tests', {
      params: { search: 'cbc', status: 'needs_review', active: 'active' },
    });

    mockApi.get.mockReturnValue(of({ kind: 'lab_test_setup', test: {} }));
    await firstValueFrom(service.getTestSetup('cat/1'));
    expect(mockApi.get).toHaveBeenCalledWith('/staff/lab/tests/cat%2F1');
  });

  it('approves a whole test with the revisions and signatures that were shown', async () => {
    mockApi.post.mockReturnValue(of({ kind: 'lab_test_ranges_approved', parameters: [] }));
    const body = {
      parameters: [{ parameter_id: 'p-1', expected_revision: 2, base_signature: 'sig' }],
    };
    await firstValueFrom(service.approveTestRanges('cat/1', body));
    expect(mockApi.post).toHaveBeenCalledWith('/staff/lab/tests/cat%2F1/ranges/approve', body, {
      idempotent: true,
    });
  });

  it('sends idempotent=true on all 5 write endpoints without lab_id', async () => {
    mockApi.patch.mockReturnValue(of({ kind: 'lab_test_profile_updated' }));
    await firstValueFrom(service.updateTestProfile('cat-1', { department: 'Bio' }));
    expect(mockApi.patch).toHaveBeenCalledWith(
      '/staff/lab/tests/cat-1/profile',
      { department: 'Bio' },
      { idempotent: true },
    );

    mockApi.post.mockReturnValue(of({ kind: 'lab_parameter_created' }));
    await firstValueFrom(service.createParameter('cat-1', { code: 'HB', name: 'Haemoglobin' }));
    expect(mockApi.post).toHaveBeenCalledWith(
      '/staff/lab/tests/cat-1/parameters',
      { code: 'HB', name: 'Haemoglobin' },
      { idempotent: true },
    );

    await firstValueFrom(service.updateParameter('p-1', { expected_revision: 1, unit: 'g/dL' }));
    expect(mockApi.patch).toHaveBeenCalledWith(
      '/staff/lab/parameters/p-1',
      { expected_revision: 1, unit: 'g/dL' },
      { idempotent: true },
    );

    mockApi.put.mockReturnValue(of({ kind: 'lab_ranges_updated' }));
    await firstValueFrom(
      service.replaceParameterRanges('p-1', { expected_revision: 2, ranges: [] }),
    );
    expect(mockApi.put).toHaveBeenCalledWith(
      '/staff/lab/parameters/p-1/ranges',
      { expected_revision: 2, ranges: [] },
      { idempotent: true },
    );

    await firstValueFrom(service.approveParameterRanges('p-1', { expected_revision: 3 }));
    expect(mockApi.post).toHaveBeenCalledWith(
      '/staff/lab/parameters/p-1/ranges/approve',
      { expected_revision: 3 },
      { idempotent: true },
    );
  });

  it('uses read-only /staff/my-lab/lab/tests* endpoints when isPartnerLab() is true', async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        LabSetupService,
        { provide: ApiClient, useValue: mockApi },
        { provide: StaffStateService, useValue: { isPartnerLab: signal(true) } },
      ],
    });
    const partnerService = TestBed.inject(LabSetupService);

    mockApi.get.mockReturnValue(of({ kind: 'lab_tests', tests: [] }));
    await firstValueFrom(partnerService.listTests({ search: 'cbc' }));
    expect(mockApi.get).toHaveBeenCalledWith('/staff/my-lab/lab/tests', {
      params: { search: 'cbc' },
    });

    mockApi.get.mockReturnValue(of({ kind: 'lab_test_setup', test: {} }));
    await firstValueFrom(partnerService.getTestSetup('cat/1'));
    expect(mockApi.get).toHaveBeenCalledWith('/staff/my-lab/lab/tests/cat%2F1');
  });
});
