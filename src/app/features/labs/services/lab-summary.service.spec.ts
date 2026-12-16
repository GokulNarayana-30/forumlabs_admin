import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../../../core/api/api-client.service';
import { LabSummaryService } from './lab-summary.service';

describe('LabSummaryService', () => {
  it('routes partner and finance requests to the expected API endpoints', async () => {
    const apiMock = {
      get: vi.fn().mockReturnValue(of({ labs: [] })),
      getBlob: vi.fn().mockReturnValue(of(new Blob(['xlsx']))),
    };

    TestBed.configureTestingModule({
      providers: [LabSummaryService, { provide: ApiClient, useValue: apiMock }],
    });

    const service = TestBed.inject(LabSummaryService);

    await service.listSummaryLabOptions();
    expect(apiMock.get).toHaveBeenCalledWith('/staff/labs/summary-options');

    await service.getMyLabSummary('2026-12');
    expect(apiMock.get).toHaveBeenCalledWith('/staff/my-lab/summary', {
      params: { month: '2026-12' },
    });

    await service.getLabSummary('lab-1', '2026-11');
    expect(apiMock.get).toHaveBeenCalledWith('/staff/labs/lab-1/summary', {
      params: { month: '2026-11' },
    });

    await service.downloadMyLabSummaryXlsx('2026-12');
    expect(apiMock.getBlob).toHaveBeenCalledWith('/staff/my-lab/summary/export.xlsx', {
      params: { month: '2026-12' },
    });

    await service.downloadLabSummaryXlsx('lab-1', '2026-11');
    expect(apiMock.getBlob).toHaveBeenCalledWith('/staff/labs/lab-1/summary/export.xlsx', {
      params: { month: '2026-11' },
    });
  });
});
