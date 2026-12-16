import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MyLabPricesComponent } from './my-lab-prices.component';
import { LabsService } from '../services/labs.service';

describe('MyLabPricesComponent', () => {
  let fixture: ComponentFixture<MyLabPricesComponent>;
  let component: MyLabPricesComponent;
  let mockLabsService: any;

  beforeEach(async () => {
    mockLabsService = {
      listMyLabPrices: vi.fn().mockResolvedValue({
        kind: 'my_lab_prices',
        lab_id: 'lab-partner-1',
        as_of_date: '2026-12-14',
        items: [
          {
            catalog_item_id: 'tst-cbc',
            code: 'CBC',
            name: 'Complete Blood Count',
            kind: 'test',
            item_active: true,
            effective_status: 'priced',
            price_paise: 30000,
            starts_on: '2026-12-01',
            upcoming_count: 0,
            result_mode: 'module',
            result_mode_starts_at: '2026-12-01T00:00:00.000Z',
            result_mode_upcoming_count: 0,
          },
        ],
      }),
      getMyLabPriceHistory: vi.fn().mockResolvedValue({
        kind: 'my_lab_price_history',
        lab_id: 'lab-partner-1',
        catalog_item_id: 'tst-cbc',
        code: 'CBC',
        name: 'Complete Blood Count',
        item_kind: 'test',
        as_of_date: '2026-12-14',
        effective_status: 'priced',
        price_paise: 30000,
        starts_on: '2026-12-01',
        entries: [],
      }),
      getMyLabResultModeHistory: vi.fn().mockResolvedValue({
        kind: 'my_lab_result_mode_history',
        lab_id: 'lab-partner-1',
        catalog_item_id: 'tst-cbc',
        code: 'CBC',
        name: 'Complete Blood Count',
        effective_mode: 'module',
        starts_at: '2026-12-01T00:00:00.000Z',
        effective_at: '2026-12-14T05:00:00.000Z',
        entries: [],
      }),
    };

    await TestBed.configureTestingModule({
      imports: [MyLabPricesComponent],
      providers: [{ provide: LabsService, useValue: mockLabsService }],
    }).compileComponents();

    fixture = TestBed.createComponent(MyLabPricesComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  });

  it('renders partner lab prices and result mode read-only without customer prices, margins, or edit controls', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Complete Blood Count');
    expect(el.textContent).toContain('₹300.00');
    expect(el.textContent).toContain('Forum module');
    expect(el.textContent).not.toContain('Customer Price');
    expect(el.textContent).not.toContain('Difference');
    expect(el.querySelector('[data-testid="set-price-btn-tst-cbc"]')).toBeNull();
    expect(el.querySelector('[data-testid="change-result-mode-btn-tst-cbc"]')).toBeNull();
    expect(el.querySelector('[data-testid="upload-prices-xlsx-input"]')).toBeNull();
    expect(el.querySelector('[data-testid="my-result-mode-history-btn-tst-cbc"]')).not.toBeNull();
  });
});
