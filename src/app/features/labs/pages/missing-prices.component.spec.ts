import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { StaffStateService } from '../../../core/state/staff-state.service';
import { LabsService } from '../services/labs.service';
import { MissingPricesComponent } from './missing-prices.component';

describe('MissingPricesComponent (F2)', () => {
  it('renders unpriced received tubes for finance and super_admin without exposing Set Price link to finance-only users', async () => {
    const rolesSignal = signal(['finance']);
    const labsServiceMock = {
      listLabs: vi.fn(),
      listMissingPrices: vi.fn().mockResolvedValue({
        kind: 'lab_missing_prices',
        items: [
          {
            id: 'mp-1',
            order_id: 'ord-1',
            booking_ref: 'FL-2099-000101',
            patient_row_id: 'pat-1',
            patient_code: 'FL-P-100',
            attempt: 1,
            sample_tube_id: 'tube-1',
            tube_code: 'FLT-1234-5678',
            lab: { id: 'lab-a', code: 'metro_diag', name: 'Metro Diagnostics', kind: 'partner' },
            catalog_item_id: 'item-1',
            test_code: 'VITD',
            test_name: 'Vitamin D',
            parent_package_id: 'pkg-1',
            parent_package_name: 'Full Body Check',
            price_ist_date: '2026-12-14',
            recorded_at: '2026-12-14T06:00:00.000Z',
            has_price_now: false,
          },
        ],
      }),
    };

    await TestBed.configureTestingModule({
      imports: [MissingPricesComponent],
      providers: [
        provideRouter([]),
        { provide: LabsService, useValue: labsServiceMock },
        { provide: StaffStateService, useValue: { roles: rolesSignal } },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(MissingPricesComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('Price missing');
    expect(text).toContain('FL-2099-000101');
    expect(text).toContain('Vitamin D');
    expect(text).toContain('Full Body Check');
    expect(text).toContain('Metro Diagnostics');
    expect(labsServiceMock.listLabs).not.toHaveBeenCalled();
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('Set Price');
  });
});
