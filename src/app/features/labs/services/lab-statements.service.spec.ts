import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../../../core/api/api-client.service';
import { LabStatementsService } from './lab-statements.service';

describe('LabStatementsService', () => {
  it('routes Finance and Partner statement API calls with Idempotency-Key on mutations', async () => {
    const apiMock = {
      get: vi.fn().mockReturnValue(of({ labs: [], statements: [] })),
      post: vi.fn().mockReturnValue(of({ kind: 'lab_statement_detail' })),
      delete: vi.fn().mockReturnValue(of({ kind: 'lab_statement_detail' })),
      getBlob: vi.fn().mockReturnValue(of(new Blob(['ok']))),
    };

    TestBed.configureTestingModule({
      providers: [LabStatementsService, { provide: ApiClient, useValue: apiMock }],
    });

    const service = TestBed.inject(LabStatementsService);

    await service.listStatements({ labId: 'lab-1', month: '2026-11', status: 'draft' });
    expect(apiMock.get).toHaveBeenCalledWith('/staff/labs/statements', {
      params: { lab_id: 'lab-1', month: '2026-11', status: 'draft' },
    });

    await service.prepareStatements({ month: '2026-11' });
    expect(apiMock.post).toHaveBeenCalledWith(
      '/staff/labs/statements/prepare',
      { month: '2026-11' },
      { headers: { 'Idempotency-Key': expect.any(String) } },
    );

    await service.approveStatement('stmt-1');
    expect(apiMock.post).toHaveBeenCalledWith(
      '/staff/labs/statements/stmt-1/approve',
      {},
      { headers: { 'Idempotency-Key': expect.any(String) } },
    );

    await service.removeAdjustment('stmt-1', 'adj-1');
    expect(apiMock.delete).toHaveBeenCalledWith('/staff/labs/statements/stmt-1/adjustments/adj-1', {
      headers: { 'Idempotency-Key': expect.any(String) },
    });

    await service.listMyLabStatements();
    expect(apiMock.get).toHaveBeenCalledWith('/staff/my-lab/statements');

    await service.respondToMyLabStatement('stmt-1', { action: 'accept' });
    expect(apiMock.post).toHaveBeenCalledWith(
      '/staff/my-lab/statements/stmt-1/respond',
      { action: 'accept' },
      { headers: { 'Idempotency-Key': expect.any(String) } },
    );

    await service.downloadMyLabStatementPdf('stmt-1');
    expect(apiMock.getBlob).toHaveBeenCalledWith('/staff/my-lab/statements/stmt-1/pdf');

    await service.getLabTdsRules('lab-1', '2026-12-01');
    expect(apiMock.get).toHaveBeenCalledWith('/staff/labs/lab-1/tds', {
      params: { as_of: '2026-12-01' },
    });

    await service.createLabTdsRule('lab-1', {
      section: '194J',
      rate_bps: 1000,
      starts_on: '2026-12-01',
    });
    expect(apiMock.post).toHaveBeenCalledWith(
      '/staff/labs/lab-1/tds',
      { section: '194J', rate_bps: 1000, starts_on: '2026-12-01' },
      { headers: { 'Idempotency-Key': expect.any(String) } },
    );
  });
});
