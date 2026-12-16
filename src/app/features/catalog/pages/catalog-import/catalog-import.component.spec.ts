import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { CatalogImportComponent } from './catalog-import.component';
import { CatalogImportPreviewDto, CatalogService } from '../../services/catalog.service';
import { ApiClientError } from '../../../../core/api/api-client.service';

describe('CatalogImportComponent', () => {
  let fixture: ComponentFixture<CatalogImportComponent>;
  let component: CatalogImportComponent;
  let mockCatalogService: any;
  let router: Router;

  // Wire-shaped fixtures (CatalogImportPreview in docs/api/openapi.yaml). Typed as the exported
  // DTO so a drift between the fixture and the interface fails the build.
  const mockPreviewValid: CatalogImportPreviewDto = {
    kind: 'import_preview',
    import_id: 'imp-123',
    file_sha256: 'a'.repeat(64),
    base_version: 7,
    can_apply: true,
    expires_at: '2026-10-19T12:00:00Z',
    counts: { new: 2, changed: 3, unchanged: 5, warning: 1, error: 0, missing: 1 },
    rows: [
      {
        sheet: 'tests',
        row: 2,
        key: 'CBC',
        status: 'changed',
        messages: [{ level: 'warning', field: 'price', code: 'price_change_over_30_percent' }],
        changes: [{ field: 'price', from: 40000, to: 60000 }],
      },
    ],
    missing_items: [{ id: 'tst-hba1c', code: 'HBA1C', name: 'HbA1c', kind: 'test' }],
    missing_pincodes: ['560001'],
    new_categories: [{ name: 'Hearts', looks_like: 'Heart' }],
  };

  const mockPreviewWithErrors: CatalogImportPreviewDto = {
    ...mockPreviewValid,
    import_id: 'imp-456',
    can_apply: false,
    counts: { ...mockPreviewValid.counts, error: 2 },
    rows: [
      {
        sheet: 'tests',
        row: 3,
        key: 'row-3',
        status: 'error',
        messages: [{ level: 'error', field: 'code', code: 'required' }],
        changes: [],
      },
    ],
  };

  const findApplyButton = (): HTMLButtonElement | undefined =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button')).find((b) =>
      (b.textContent ?? '').includes('Apply Import'),
    ) as HTMLButtonElement | undefined;

  beforeEach(async () => {
    mockCatalogService = {
      getItems: vi.fn().mockResolvedValue([]),
      previewMissingCodes: vi.fn().mockResolvedValue({
        kind: 'catalog_codes_preview',
        base_version: 7,
        items: [
          {
            id: 'pkg-1',
            name: 'Diabetes Pack',
            kind: 'package',
            active: true,
            category: 'Diabetes',
            proposed_code: 'FL-P-0001',
          },
          {
            id: 'tst-1',
            name: 'Uncoded Test',
            kind: 'test',
            active: false,
            category: 'Blood',
            proposed_code: 'FL-T-0001',
          },
        ],
      }),
      applyMissingCodes: vi.fn().mockResolvedValue({
        kind: 'catalog_codes_applied',
        catalog_version: 8,
        applied_count: 2,
        items: [
          { id: 'pkg-1', code: 'FL-P-0001' },
          { id: 'tst-1', code: 'FL-T-0001' },
        ],
      }),
      downloadImportTemplate: vi.fn().mockResolvedValue({
        blob: new Blob(['xlsx']),
        filename: 'forum-catalog-2026-12-16.xlsx',
      }),
      uploadImportFile: vi.fn().mockResolvedValue(mockPreviewValid),
      applyImport: vi.fn().mockResolvedValue({
        kind: 'import_applied',
        import_id: 'imp-123',
        catalog_version: 42,
        counts: {
          created: 2,
          updated: 3,
          unchanged: 5,
          hidden: 0,
          categories_created: 0,
          service_areas_created: 0,
          service_areas_updated: 0,
          service_areas_unserved: 0,
        },
      }),
    };

    await TestBed.configureTestingModule({
      imports: [CatalogImportComponent],
      providers: [provideRouter([]), { provide: CatalogService, useValue: mockCatalogService }],
    }).compileComponents();

    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);

    fixture = TestBed.createComponent(CatalogImportComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('validates file size: accepts <= 2 MB, rejects > 2 MB', async () => {
    // 2 MiB exact = 2097152 bytes -> valid
    const validFile = new File(['x'.repeat(100)], 'catalog.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    Object.defineProperty(validFile, 'size', { value: 2 * 1024 * 1024 });

    await component.onFileSelected(validFile);
    expect(component.errorMessage()).toBe('');
    expect(mockCatalogService.uploadImportFile).toHaveBeenCalledWith(validFile);

    // 2 MiB + 1 byte -> invalid
    const oversizedFile = new File(['x'.repeat(100)], 'oversized.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    Object.defineProperty(oversizedFile, 'size', { value: 2 * 1024 * 1024 + 1 });

    mockCatalogService.uploadImportFile.mockClear();
    await component.onFileSelected(oversizedFile);
    expect(component.errorMessage()).toContain('exceeds the 2 MB limit');
    expect(mockCatalogService.uploadImportFile).not.toHaveBeenCalled();
  });

  it('renders a wire-shaped preview: derived counts, rows, messages and an enabled Apply', async () => {
    const validFile = new File(['content'], 'catalog.xlsx');
    await component.onFileSelected(validFile);
    expect(() => fixture.detectChanges()).not.toThrow();

    expect(component.preview()).toEqual(mockPreviewValid);
    expect(component.canApply()).toBe(true);
    const el = fixture.nativeElement as HTMLElement;
    // total = new + changed + unchanged + error = 2 + 3 + 5 + 0
    expect(el.querySelector('[data-testid="count-total"]')?.textContent?.trim()).toBe('10');
    expect(el.querySelector('[data-testid="count-error"]')?.textContent?.trim()).toBe('0');
    expect(el.textContent).toContain('CBC');
    expect(el.textContent).toContain('Tests');
    expect(el.textContent).toContain('price changes the price by more than 30%');
    expect(el.textContent).toContain('price: 40000 -> 60000');
    expect(el.textContent).toContain('1 not in the file');
    expect(el.textContent).toContain('Hearts');
    const apply = findApplyButton();
    expect(apply).toBeDefined();
    expect(apply!.disabled).toBe(false);
  });

  it('renders an error preview without throwing and keeps Apply disabled', async () => {
    mockCatalogService.uploadImportFile.mockResolvedValue(mockPreviewWithErrors);
    await component.onFileSelected(new File(['content'], 'catalog.xlsx'));
    expect(() => fixture.detectChanges()).not.toThrow();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="count-error"]')?.textContent?.trim()).toBe('2');
    expect(el.textContent).toContain('code is required');
    const apply = findApplyButton();
    expect(apply).toBeDefined();
    expect(apply!.disabled).toBe(true);
  });

  it('keeps Apply disabled when the server allows it but counts still report errors', async () => {
    mockCatalogService.uploadImportFile.mockResolvedValue({
      ...mockPreviewWithErrors,
      can_apply: true,
    } satisfies CatalogImportPreviewDto);
    await component.onFileSelected(new File(['content'], 'catalog.xlsx'));
    fixture.detectChanges();

    expect(component.canApply()).toBe(false);
  });

  it('handles import_file_unreadable result kind without showing apply controls', async () => {
    mockCatalogService.uploadImportFile.mockResolvedValue({
      kind: 'import_file_unreadable',
      reason: 'Missing sheet: Tests',
      sheet: 'Tests',
    });

    const file = new File(['bad'], 'corrupt.xlsx');
    await component.onFileSelected(file);
    fixture.detectChanges();

    expect(component.unreadableError()).toContain('Missing sheet: Tests');
    expect(component.preview()).toBeNull();
    expect(component.canApply()).toBe(false);
  });

  it('disables apply action when preview has errors (can_apply === false)', async () => {
    mockCatalogService.uploadImportFile.mockResolvedValue(mockPreviewWithErrors);
    const file = new File(['content'], 'catalog.xlsx');
    await component.onFileSelected(file);
    fixture.detectChanges();

    expect(component.canApply()).toBe(false);
  });

  it('submits apply request with default options (both false)', async () => {
    const file = new File(['content'], 'catalog.xlsx');
    await component.onFileSelected(file);

    expect(component.hideMissingItems()).toBe(false);
    expect(component.unserveMissingPincodes()).toBe(false);

    await component.onApply();

    expect(mockCatalogService.applyImport).toHaveBeenCalledWith('imp-123', {
      hide_missing_items: false,
      unserve_missing_pincodes: false,
    });
    expect(component.successMessage()).toContain('Catalog version 42');
  });

  it('handles import_has_errors apply refusal', async () => {
    const file = new File(['content'], 'catalog.xlsx');
    await component.onFileSelected(file);

    mockCatalogService.applyImport.mockResolvedValue({
      kind: 'import_has_errors',
      import_id: 'imp-123',
    });

    await component.onApply();
    expect(component.errorMessage()).toContain('Cannot apply import containing validation errors');
  });

  it('handles import_preview_stale apply refusal', async () => {
    const file = new File(['content'], 'catalog.xlsx');
    await component.onFileSelected(file);

    mockCatalogService.applyImport.mockResolvedValue({
      kind: 'import_preview_stale',
      import_id: 'imp-123',
    });

    await component.onApply();
    expect(component.errorMessage()).toContain(
      'Catalog has changed since this preview was generated',
    );
  });

  it('handles import_expired apply refusal', async () => {
    const file = new File(['content'], 'catalog.xlsx');
    await component.onFileSelected(file);

    mockCatalogService.applyImport.mockResolvedValue({
      kind: 'import_expired',
      import_id: 'imp-123',
    });

    await component.onApply();
    expect(component.errorMessage()).toContain('Import preview has expired');
  });

  it('handles import_already_applied apply refusal', async () => {
    const file = new File(['content'], 'catalog.xlsx');
    await component.onFileSelected(file);

    mockCatalogService.applyImport.mockResolvedValue({
      kind: 'import_already_applied',
      import_id: 'imp-123',
    });

    await component.onApply();
    expect(component.errorMessage()).toContain('This import has already been applied');
  });

  describe('apply needs a confirmation click, xlsx only, back to the catalog after (WR-22)', () => {
    const buttonByText = (text: string) =>
      Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button')).find(
        (b) => (b.textContent ?? '').trim() === text,
      ) as HTMLButtonElement | undefined;

    it('the first click only asks; Cancel applies nothing', async () => {
      await component.onFileSelected(new File(['content'], 'catalog.xlsx'));
      fixture.detectChanges();

      buttonByText('Apply Import')!.click();
      fixture.detectChanges();
      expect(mockCatalogService.applyImport).not.toHaveBeenCalled();
      buttonByText('Cancel')!.click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(mockCatalogService.applyImport).not.toHaveBeenCalled();
    });

    it('Confirm Apply applies once and navigates to the catalog', async () => {
      await component.onFileSelected(new File(['content'], 'catalog.xlsx'));
      fixture.detectChanges();

      buttonByText('Apply Import')!.click();
      fixture.detectChanges();
      buttonByText('Confirm Apply')!.click();
      await fixture.whenStable();

      expect(mockCatalogService.applyImport).toHaveBeenCalledTimes(1);
      expect(router.navigate).toHaveBeenCalledWith(['/catalog']);
    });

    it('refuses a file that is not an .xlsx workbook before uploading', async () => {
      await component.onFileSelected(new File(['a,b'], 'catalog.csv', { type: 'text/csv' }));
      await component.onFileSelected(new File(['x'], 'catalog.xlsx', { type: 'application/pdf' }));

      expect(mockCatalogService.uploadImportFile).not.toHaveBeenCalled();
      expect(component.errorMessage()).toContain('.xlsx');
    });
  });

  describe('download current catalog & blank template buttons (R2)', () => {
    it('renders help line and download buttons above the upload box and saves with response filename', async () => {
      const htmlEl = fixture.nativeElement as HTMLElement;
      const text = htmlEl.textContent ?? '';
      expect(text).toContain(
        'Download, change Price / Offer price (or other columns), upload, check the preview, then',
      );
      expect(text).toContain('Download current catalog');
      expect(text).toContain('Download blank template');

      const dlBtn = htmlEl.querySelector(
        '[data-testid="download-current-catalog"]',
      ) as HTMLButtonElement;
      const blankBtn = htmlEl.querySelector(
        '[data-testid="download-blank-template"]',
      ) as HTMLButtonElement;
      const uploadInput = htmlEl.querySelector('#catalog-file-upload') as HTMLInputElement;
      expect(
        dlBtn.compareDocumentPosition(uploadInput) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();

      const createObjectUrlSpy = vi
        .spyOn(URL, 'createObjectURL')
        .mockReturnValue('blob:mock-catalog');
      const revokeObjectUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
      const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
      let lastDownload = '';
      const createElementOrig = document.createElement.bind(document);
      const createElementSpy = vi
        .spyOn(document, 'createElement')
        .mockImplementation((tagName: string) => {
          const el = createElementOrig(tagName);
          if (tagName.toLowerCase() === 'a') {
            vi.spyOn(el as HTMLAnchorElement, 'download', 'set').mockImplementation((v: string) => {
              lastDownload = v;
            });
          }
          return el;
        });

      try {
        dlBtn.click();
        await fixture.whenStable();
        expect(mockCatalogService.downloadImportTemplate).toHaveBeenCalledWith(false);
        expect(lastDownload).toBe('forum-catalog-2026-12-16.xlsx');
        expect(clickSpy).toHaveBeenCalledTimes(1);
        expect(revokeObjectUrlSpy).toHaveBeenCalledWith('blob:mock-catalog');

        blankBtn.click();
        await fixture.whenStable();
        expect(mockCatalogService.downloadImportTemplate).toHaveBeenCalledWith(true);
        expect(clickSpy).toHaveBeenCalledTimes(2);
      } finally {
        createObjectUrlSpy.mockRestore();
        revokeObjectUrlSpy.mockRestore();
        clickSpy.mockRestore();
        createElementSpy.mockRestore();
      }
    });

    it('shows error banner if downloading fails', async () => {
      mockCatalogService.downloadImportTemplate.mockRejectedValueOnce(new Error('network fail'));
      await component.onDownloadCatalog();
      expect(component.errorMessage()).toBe('Failed to download catalog');
      expect(component.downloadingCatalog()).toBe(false);
    });

    it('shows clear 409 catalog_too_large_for_one_file message when download is refused over row limit', async () => {
      mockCatalogService.downloadImportTemplate.mockRejectedValueOnce(
        new ApiClientError(
          409,
          'catalog_too_large_for_one_file',
          'The catalog has more than 2000 rows in one sheet and cannot be downloaded in a single Excel file.',
        ),
      );
      await component.onDownloadCatalog();
      fixture.detectChanges();
      expect(component.errorMessage()).toContain('more than 2000 rows');
      expect((fixture.nativeElement as HTMLElement).textContent).toContain('more than 2000 rows');
    });
  });

  describe('give codes to items without one box (S1)', () => {
    it('shows missing-code banner, previews proposed codes table, and applies them', async () => {
      mockCatalogService.getItems.mockResolvedValue([
        { id: 'pkg-1', kind: 'package', code: null, name: 'Diabetes Pack' },
        { id: 'tst-1', kind: 'test', code: null, name: 'Uncoded Test' },
        { id: 'tst-2', kind: 'test', code: 'CBC', name: 'CBC' },
      ]);
      await component.loadUncodedCount();
      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      expect(el.textContent).toContain(
        "2 tests and packages have no code, so they can't go in the Excel",
      );

      const giveBtn = el.querySelector('[data-testid="give-them-codes"]') as HTMLButtonElement;
      giveBtn.click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(mockCatalogService.previewMissingCodes).toHaveBeenCalledTimes(1);
      expect(el.textContent).toContain('Diabetes Pack');
      expect(el.textContent).toContain('FL-P-0001');
      expect(el.textContent).toContain('Uncoded Test');
      expect(el.textContent).toContain('FL-T-0001');

      mockCatalogService.getItems.mockResolvedValue([
        { id: 'pkg-1', kind: 'package', code: 'FL-P-0001', name: 'Diabetes Pack' },
        { id: 'tst-1', kind: 'test', code: 'FL-T-0001', name: 'Uncoded Test' },
        { id: 'tst-2', kind: 'test', code: 'CBC', name: 'CBC' },
      ]);
      const applyBtn = el.querySelector('[data-testid="apply-missing-codes"]') as HTMLButtonElement;
      applyBtn.click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(mockCatalogService.applyMissingCodes).toHaveBeenCalledWith(7);
      expect(component.uncodedCount()).toBe(0);
      expect(component.successMessage()).toContain('Assigned codes to 2 tests and packages');
      expect(el.querySelector('[data-testid="missing-codes-box"]')).toBeNull();
    });
  });
});
