import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { LabPricesComponent } from './lab-prices.component';
import { LabsService, type LabPricesListResult } from '../services/labs.service';

describe('LabPricesComponent', () => {
  let fixture: ComponentFixture<LabPricesComponent>;
  let component: LabPricesComponent;
  let mockLabsService: any;

  const listResult: LabPricesListResult = {
    kind: 'lab_prices',
    lab: {
      id: 'lab-partner-1',
      code: 'metro_diag',
      name: 'Metro Diagnostics',
      kind: 'partner',
      city: 'Pune',
      address: 'MG Road',
      contact_name: null,
      contact_phone: null,
      contact_email: null,
      active: true,
      staff_count: 2,
      created_at: '2026-12-01T00:00:00.000Z',
      updated_at: '2026-12-01T00:00:00.000Z',
    },
    as_of_date: '2026-12-14',
    items: [
      {
        catalog_item_id: 'tst-cbc',
        code: 'CBC',
        name: 'Complete Blood Count',
        kind: 'test',
        item_active: true,
        mrp_paise: 50000,
        offer_price_paise: 40000,
        customer_price_paise: 40000,
        effective_status: 'priced',
        price_paise: 45000,
        starts_on: '2026-12-01',
        difference_paise: -5000,
        exceeds_customer_price: true,
        upcoming_count: 1,
        result_mode: 'module',
        result_mode_starts_at: '2026-12-01T00:00:00.000Z',
        result_mode_upcoming_count: 0,
        module_setup_ready: true,
      },
      {
        catalog_item_id: 'tst-tsh',
        code: 'TSH',
        name: 'Thyroid Profile',
        kind: 'test',
        item_active: true,
        mrp_paise: 35000,
        offer_price_paise: null,
        customer_price_paise: 35000,
        effective_status: 'missing',
        price_paise: null,
        starts_on: null,
        difference_paise: null,
        exceeds_customer_price: false,
        upcoming_count: 0,
        result_mode: 'pdf',
        result_mode_starts_at: null,
        result_mode_upcoming_count: 0,
        module_setup_ready: false,
      },
    ],
  };

  beforeEach(async () => {
    mockLabsService = {
      listLabPrices: vi.fn().mockResolvedValue(listResult),
      setLabPrice: vi.fn().mockResolvedValue({
        kind: 'lab_price_entry',
        lab_id: 'lab-partner-1',
        catalog_item_id: 'tst-tsh',
        entry: {
          id: 'p-1',
          paused: false,
          price_paise: 25000,
          starts_on: '2026-12-14',
          created_by: 'u-1',
          created_by_name: 'Super Admin',
          created_at: '2026-12-14T05:00:00.000Z',
        },
        customer_price_paise: 35000,
        warning_exceeds_customer_price: false,
      }),
      getLabPriceHistory: vi.fn().mockResolvedValue({
        kind: 'lab_price_history',
        lab_id: 'lab-partner-1',
        catalog_item_id: 'tst-cbc',
        code: 'CBC',
        name: 'Complete Blood Count',
        item_kind: 'test',
        customer_price_paise: 40000,
        as_of_date: '2026-12-14',
        effective_status: 'priced',
        price_paise: 45000,
        starts_on: '2026-12-01',
        entries: [
          {
            id: 'e-1',
            paused: false,
            price_paise: 45000,
            starts_on: '2026-12-01',
            created_by: 'u-1',
            created_by_name: 'Admin',
            created_at: '2026-12-01T00:00:00.000Z',
          },
        ],
      }),
      downloadLabPricesTemplate: vi.fn().mockResolvedValue(new Blob(['xlsx'])),
      previewLabPricesImport: vi.fn().mockResolvedValue({
        kind: 'lab_price_import_preview',
        import_id: 'imp-1',
        lab_id: 'lab-partner-1',
        file_sha256: 'abc',
        expires_at: '2026-12-14T06:00:00.000Z',
        default_starts_on: '2026-12-14',
        can_apply: true,
        counts: { total: 1, new_count: 1, changed_count: 0, unchanged_count: 0, error_count: 0 },
        rows: [
          {
            row: 2,
            code: 'TSH',
            catalog_item_id: 'tst-tsh',
            catalog_item_name: 'Thyroid Profile',
            catalog_item_kind: 'test',
            status: 'new',
            paused: false,
            price_paise: 25000,
            starts_on: '2026-12-14',
            previous_status: 'missing',
            previous_price_paise: null,
            previous_starts_on: null,
            messages: [],
          },
        ],
      }),
      applyLabPricesImport: vi.fn().mockResolvedValue({
        kind: 'import_applied',
        import_id: 'imp-1',
        counts: { applied_count: 1, new_count: 1, changed_count: 0, unchanged_count: 0 },
      }),
      setLabResultMode: vi.fn().mockResolvedValue({
        kind: 'lab_result_mode_entry',
        lab_id: 'lab-partner-1',
        catalog_item_id: 'tst-cbc',
        entry: {
          id: 'rm-1',
          mode: 'pdf',
          starts_at: '2026-12-14T05:00:00.000Z',
          reason: 'Switched back to PDF',
          set_by: 'u-1',
          set_by_name: 'Super Admin',
          set_at: '2026-12-14T05:00:00.000Z',
        },
      }),
      getLabResultModeHistory: vi.fn().mockResolvedValue({
        kind: 'lab_result_mode_history',
        lab_id: 'lab-partner-1',
        catalog_item_id: 'tst-cbc',
        code: 'CBC',
        name: 'Complete Blood Count',
        effective_mode: 'module',
        starts_at: '2026-12-01T00:00:00.000Z',
        effective_at: '2026-12-14T05:00:00.000Z',
        module_setup_ready: true,
        entries: [
          {
            id: 'rm-0',
            mode: 'module',
            starts_at: '2026-12-01T00:00:00.000Z',
            reason: 'Partner approved for CBC module',
            set_by: 'u-1',
            set_by_name: 'Super Admin',
            set_at: '2026-12-01T00:00:00.000Z',
          },
        ],
      }),
    };

    await TestBed.configureTestingModule({
      imports: [LabPricesComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: { get: () => 'lab-partner-1' } } },
        },
        { provide: LabsService, useValue: mockLabsService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(LabPricesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('displays items, customer comparison, and high-cost warning when lab exceeds customer price', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Complete Blood Count');
    expect(el.textContent).toContain('Metro Diagnostics');
    expect(el.querySelector('[data-testid="exceeds-customer-warning"]')?.textContent).toContain(
      'Lab costs more than customer pays',
    );
  });

  it('sets a new price with start date and opens price history modal', async () => {
    component.openSetPriceModal(listResult.items[1]!);
    component.priceRupeesInput.set('250');
    component.editStartsOn.set('2026-12-14');
    await component.submitPriceChange();

    expect(mockLabsService.setLabPrice).toHaveBeenCalledWith('lab-partner-1', {
      catalog_item_id: 'tst-tsh',
      paused: false,
      price_paise: 25000,
      starts_on: '2026-12-14',
    });

    await component.openHistoryModal(listResult.items[0]!);
    fixture.detectChanges();
    expect(mockLabsService.getLabPriceHistory).toHaveBeenCalledWith(
      'lab-partner-1',
      'tst-cbc',
      '2026-12-14',
    );
    expect(component.historyData()?.entries).toHaveLength(1);
  });

  it('previews and applies Excel upload cleanly', async () => {
    const fakeFile = new File(['abc'], 'prices.xlsx');
    await component.onImportFileSelected({
      target: { files: [fakeFile], value: '' },
    } as unknown as Event);
    fixture.detectChanges();

    expect(component.preview()?.kind).toBe('lab_price_import_preview');
    await component.applyImport('imp-1');
    expect(mockLabsService.applyLabPricesImport).toHaveBeenCalledWith('lab-partner-1', 'imp-1');
  });

  it('keeps action buttons nowrap on one line and labels no-code items clearly (F7)', async () => {
    mockLabsService.listLabPrices.mockResolvedValueOnce({
      ...listResult,
      items: [
        {
          ...listResult.items[0]!,
          catalog_item_id: 'tst-nocode',
          code: null,
          name: 'Custom Culture',
        },
      ],
    });
    await component.loadPrices();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('No code: set the price here, not in Excel');
    const actionBtn = el.querySelector(
      '[data-testid="set-price-btn-tst-nocode"]',
    ) as HTMLButtonElement;
    expect(actionBtn.className).toContain('whitespace-nowrap');
    expect(actionBtn.parentElement?.className).toContain('flex-nowrap');
    expect(el.querySelector('[data-testid="pause-price-btn-tst-nocode"]')?.className).toContain(
      'whitespace-nowrap',
    );
    expect(el.querySelector('[data-testid="history-btn-tst-nocode"]')?.className).toContain(
      'whitespace-nowrap',
    );
  });

  it('N1: shows Results column and changes/views partner result mode with reason', async () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="result-mode-badge-tst-cbc"]')?.textContent).toContain(
      'Forum module',
    );
    expect(el.querySelector('[data-testid="result-mode-badge-tst-tsh"]')?.textContent).toContain(
      'Lab PDF',
    );

    component.openResultModeModal(listResult.items[0]!);
    component.resultModeChoice.set('pdf');
    component.modeReasonInput.set('Partner temporarily sending PDFs');
    await component.submitResultModeChange();

    expect(mockLabsService.setLabResultMode).toHaveBeenCalledWith('lab-partner-1', {
      catalog_item_id: 'tst-cbc',
      mode: 'pdf',
      reason: 'Partner temporarily sending PDFs',
    });

    await component.openResultModeHistoryModal(listResult.items[0]!);
    fixture.detectChanges();
    expect(mockLabsService.getLabResultModeHistory).toHaveBeenCalledWith(
      'lab-partner-1',
      'tst-cbc',
      '2026-12-14',
    );
    expect(component.modeHistoryData()?.entries).toHaveLength(1);
  });
});
