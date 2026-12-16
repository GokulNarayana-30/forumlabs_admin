import { HttpHeaders, HttpResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { CatalogService } from './catalog.service';
import { ApiClient } from '../../../core/api/api-client.service';
import { of } from 'rxjs';

describe('CatalogService', () => {
  let service: CatalogService;
  let mockApiClient: {
    get: ReturnType<typeof vi.fn>;
    getBlobResponse: ReturnType<typeof vi.fn>;
    patch: ReturnType<typeof vi.fn>;
    put: ReturnType<typeof vi.fn>;
    post: ReturnType<typeof vi.fn>;
  };

  const mockItems = [
    {
      id: 'item-1',
      kind: 'test',
      code: 'CBC',
      name: 'Complete Blood Count',
      mrp_paise: 50000,
      offer_price_paise: 40000,
      active: true,
      eligible_gender: 'any',
      min_age_years: null,
      max_age_years: null,
      category_ids: ['cat-hematology'],
      is_popular: true,
      parameter_count: 24,
    },
  ];

  beforeEach(() => {
    mockApiClient = {
      get: vi.fn(),
      getBlobResponse: vi.fn(),
      patch: vi.fn(),
      put: vi.fn(),
      post: vi.fn(),
    };

    TestBed.configureTestingModule({
      providers: [CatalogService, { provide: ApiClient, useValue: mockApiClient }],
    });

    service = TestBed.inject(CatalogService);
  });

  it('getItems calls GET /staff/catalog/items', async () => {
    mockApiClient.get.mockReturnValue(of(mockItems));

    const res = await service.getItems();
    expect(mockApiClient.get).toHaveBeenCalledWith('/staff/catalog/items');
    expect(res).toEqual(mockItems);
  });

  it('getItem calls GET /staff/catalog/items/:id', async () => {
    mockApiClient.get.mockReturnValue(of(mockItems[0]));

    const res = await service.getItem('item-1');
    expect(mockApiClient.get).toHaveBeenCalledWith('/staff/catalog/items/item-1');
    expect(res).toEqual(mockItems[0]);
  });

  it('updateItem calls PATCH /staff/catalog/items/:id with idempotent header', async () => {
    const patch = { mrp_paise: 55000, offer_price_paise: 45000 };
    mockApiClient.patch.mockReturnValue(of({ ...mockItems[0], ...patch }));

    const res = await service.updateItem('item-1', patch);
    expect(mockApiClient.patch).toHaveBeenCalledWith('/staff/catalog/items/item-1', patch, {
      idempotent: true,
    });
    expect(res.mrp_paise).toBe(55000);
  });

  it('createItem calls POST /staff/catalog/items with idempotent: true', async () => {
    const payload = {
      kind: 'test' as const,
      code: 'CBC',
      name: 'Complete Blood Count',
      category_ids: ['cat-hematology'],
      price: '500',
    };
    const response = {
      kind: 'catalog_item_created' as const,
      item: mockItems[0] as any,
      catalog_version: 1,
    };
    mockApiClient.post.mockReturnValue(of(response));

    const res = await service.createItem(payload);
    expect(mockApiClient.post).toHaveBeenCalledWith('/staff/catalog/items', payload, {
      idempotent: true,
    });
    expect(res).toEqual(response);
  });

  it('setVisibility calls PATCH /staff/catalog/items/:id/visibility with idempotent: true', async () => {
    const response = {
      kind: 'catalog_visibility_set' as const,
      item: { ...mockItems[0], active: false } as any,
      changed: true,
      catalog_version: 2,
    };
    mockApiClient.patch.mockReturnValue(of(response));

    const res = await service.setVisibility('item-1', false);
    expect(mockApiClient.patch).toHaveBeenCalledWith(
      '/staff/catalog/items/item-1/visibility',
      { active: false },
      {
        idempotent: true,
      },
    );
    expect(res).toEqual(response);
  });

  it('downloadImportTemplate calls GET /staff/catalog/imports/template and reads filename from response header', async () => {
    const blob = new Blob(['xlsx-bytes']);
    mockApiClient.getBlobResponse.mockReturnValue(
      of(
        new HttpResponse({
          body: blob,
          headers: new HttpHeaders({
            'Content-Disposition': 'attachment; filename="forum-catalog-2026-12-16.xlsx"',
          }),
        }),
      ),
    );

    const res = await service.downloadImportTemplate(false);
    expect(mockApiClient.getBlobResponse).toHaveBeenCalledWith(
      '/staff/catalog/imports/template',
      {},
    );
    expect(res.blob).toBe(blob);
    expect(res.filename).toBe('forum-catalog-2026-12-16.xlsx');
  });

  it('downloadImportTemplate(true) passes blank=1 param', async () => {
    const blob = new Blob(['blank-xlsx']);
    mockApiClient.getBlobResponse.mockReturnValue(
      of(
        new HttpResponse({
          body: blob,
          headers: new HttpHeaders({
            'Content-Disposition': 'attachment; filename="forum-catalog-2026-12-16.xlsx"',
          }),
        }),
      ),
    );

    const res = await service.downloadImportTemplate(true);
    expect(mockApiClient.getBlobResponse).toHaveBeenCalledWith('/staff/catalog/imports/template', {
      params: { blank: '1' },
    });
    expect(res.blob).toBe(blob);
    expect(res.filename).toBe('forum-catalog-2026-12-16.xlsx');
  });

  it('previewMissingCodes calls POST /staff/catalog/codes/preview', async () => {
    const preview = { kind: 'catalog_codes_preview', base_version: 5, items: [] };
    mockApiClient.post.mockReturnValue(of(preview));

    const res = await service.previewMissingCodes();
    expect(mockApiClient.post).toHaveBeenCalledWith('/staff/catalog/codes/preview', {});
    expect(res).toEqual(preview);
  });

  it('applyMissingCodes calls POST /staff/catalog/codes/apply with idempotent: true', async () => {
    const applied = {
      kind: 'catalog_codes_applied',
      catalog_version: 6,
      applied_count: 2,
      items: [],
    };
    mockApiClient.post.mockReturnValue(of(applied));

    const res = await service.applyMissingCodes(5);
    expect(mockApiClient.post).toHaveBeenCalledWith(
      '/staff/catalog/codes/apply',
      { base_version: 5 },
      { idempotent: true },
    );
    expect(res).toEqual(applied);
  });
});
