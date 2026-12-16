import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../../../core/api/api-client.service';
import { StaffStateService } from '../../../core/state/staff-state.service';
import { LabResultsService } from './lab-results.service';

describe('LabResultsService', () => {
  it('calls worklist, worksheet, and idempotent save-results endpoints via ApiClient', () => {
    const mockApi = {
      get: vi.fn().mockReturnValue(of({})),
      post: vi.fn().mockReturnValue(of({})),
    };

    TestBed.configureTestingModule({
      providers: [{ provide: ApiClient, useValue: mockApi }],
    });
    const service = TestBed.inject(LabResultsService);

    service.getHome().subscribe();
    expect(mockApi.get).toHaveBeenCalledWith('/staff/lab/home');

    service
      .listWorklist({ search: 'CBC', status: 'awaiting', limit: 50, cursor: 'cur-1' })
      .subscribe();
    expect(mockApi.get).toHaveBeenCalledWith('/staff/lab/worklist', {
      params: { search: 'CBC', status: 'awaiting', limit: '50', cursor: 'cur-1' },
    });

    service.getWorksheet('ord-1', 'pat-1').subscribe();
    expect(mockApi.get).toHaveBeenCalledWith('/staff/lab/orders/ord-1/patients/pat-1');

    service
      .saveResults('ord-1', 'pat-1', {
        items: [
          {
            catalog_item_id: 'test-1',
            expected_revision: 0,
            entries: [{ parameter_id: 'p-1', value_text: '14.2', comment: null }],
          },
        ],
      })
      .subscribe();
    expect(mockApi.post).toHaveBeenCalledWith(
      '/staff/lab/orders/ord-1/patients/pat-1/results',
      {
        items: [
          {
            catalog_item_id: 'test-1',
            expected_revision: 0,
            entries: [{ parameter_id: 'p-1', value_text: '14.2', comment: null }],
          },
        ],
      },
      { idempotent: true },
    );

    service
      .listVerifyQueue({ search: 'PAT', status: 'ready_for_verify', limit: 25, cursor: 'cur-2' })
      .subscribe();
    expect(mockApi.get).toHaveBeenCalledWith('/staff/lab/verify-queue', {
      params: { search: 'PAT', status: 'ready_for_verify', limit: '25', cursor: 'cur-2' },
    });

    service
      .signResults('ord-1', 'pat-1', {
        items: [{ work_item_id: 'wi-1', expected_revision: 2 }],
      })
      .subscribe();
    expect(mockApi.post).toHaveBeenCalledWith(
      '/staff/lab/orders/ord-1/patients/pat-1/sign',
      { items: [{ work_item_id: 'wi-1', expected_revision: 2 }] },
      { idempotent: true },
    );

    service.createReportDraft('ord-1', 'pat-1').subscribe();
    expect(mockApi.post).toHaveBeenCalledWith(
      '/staff/lab/orders/ord-1/patients/pat-1/report-draft',
      {},
      { idempotent: true },
    );

    service
      .reopenWorkItem('wi-1', { expected_revision: 3, reason: 'Dilution repeat required' })
      .subscribe();
    expect(mockApi.post).toHaveBeenCalledWith(
      '/staff/lab/work-items/wi-1/reopen',
      { expected_revision: 3, reason: 'Dilution repeat required' },
      { idempotent: true },
    );
  });

  it('routes all worklist, worksheet, verify, sign, draft, and reopen calls to /staff/my-lab/lab/* for partner staff', () => {
    const mockApi = {
      get: vi.fn().mockReturnValue(of({})),
      post: vi.fn().mockReturnValue(of({})),
    };

    TestBed.configureTestingModule({
      providers: [
        { provide: ApiClient, useValue: mockApi },
        { provide: StaffStateService, useValue: { isPartnerLab: signal(true) } },
      ],
    });
    const service = TestBed.inject(LabResultsService);

    service.getHome().subscribe();
    expect(mockApi.get).toHaveBeenCalledWith('/staff/my-lab/lab/home');

    service.listWorklist({ status: 'pending' }).subscribe();
    expect(mockApi.get).toHaveBeenCalledWith('/staff/my-lab/lab/worklist', {
      params: { status: 'pending' },
    });

    service.getWorksheet('ord-1', 'pat-1').subscribe();
    expect(mockApi.get).toHaveBeenCalledWith('/staff/my-lab/lab/orders/ord-1/patients/pat-1');

    service
      .saveResults('ord-1', 'pat-1', {
        items: [{ catalog_item_id: 'cbc', expected_revision: 0, entries: [] }],
      })
      .subscribe();
    expect(mockApi.post).toHaveBeenCalledWith(
      '/staff/my-lab/lab/orders/ord-1/patients/pat-1/results',
      { items: [{ catalog_item_id: 'cbc', expected_revision: 0, entries: [] }] },
      { idempotent: true },
    );

    service.listVerifyQueue({ critical: true }).subscribe();
    expect(mockApi.get).toHaveBeenCalledWith('/staff/my-lab/lab/verify-queue', {
      params: { critical: 'true' },
    });

    service
      .signResults('ord-1', 'pat-1', { items: [{ work_item_id: 'wi-1', expected_revision: 1 }] })
      .subscribe();
    expect(mockApi.post).toHaveBeenCalledWith(
      '/staff/my-lab/lab/orders/ord-1/patients/pat-1/sign',
      { items: [{ work_item_id: 'wi-1', expected_revision: 1 }] },
      { idempotent: true },
    );

    service.createReportDraft('ord-1', 'pat-1').subscribe();
    expect(mockApi.post).toHaveBeenCalledWith(
      '/staff/my-lab/lab/orders/ord-1/patients/pat-1/report-draft',
      {},
      { idempotent: true },
    );

    service.reopenWorkItem('wi-1', { expected_revision: 2, reason: 'Dilution check' }).subscribe();
    expect(mockApi.post).toHaveBeenCalledWith(
      '/staff/my-lab/lab/work-items/wi-1/reopen',
      { expected_revision: 2, reason: 'Dilution check' },
      { idempotent: true },
    );
  });
});
