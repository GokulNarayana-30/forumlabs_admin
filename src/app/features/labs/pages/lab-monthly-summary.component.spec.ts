import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { StaffStateService } from '../../../core/state/staff-state.service';
import { LabSummaryService } from '../services/lab-summary.service';
import { LabMonthlySummaryComponent } from './lab-monthly-summary.component';

describe('LabMonthlySummaryComponent (Round 4 Part A)', () => {
  it('shows counts, prices, amounts and Excel download for partner lab_admin', async () => {
    const summaryServiceMock = {
      listSummaryLabOptions: vi.fn(),
      getMyLabSummary: vi.fn().mockResolvedValue({
        kind: 'lab_monthly_summary',
        lab: { id: 'lab-p1', code: 'metro_diag', name: 'Metro Diagnostics', kind: 'partner' },
        month: '2026-12',
        can_view_money: true,
        counts: {
          samples_received: 5,
          tests_completed: 4,
          tests_pending: 2,
          rejected_samples: 1,
        },
        missing_price_count: 1,
        total_amount_paise: 120000,
        items: [
          {
            catalog_item_id: 'item-1',
            test_code: 'CBC',
            test_name: 'Complete Blood Count',
            count: 3,
            unit_price_paise: 40000,
            amount_paise: 120000,
            price_missing: false,
          },
          {
            catalog_item_id: 'item-2',
            test_code: 'VITD',
            test_name: 'Vitamin D',
            count: 1,
            unit_price_paise: null,
            amount_paise: 0,
            price_missing: true,
          },
        ],
      }),
      downloadMyLabSummaryXlsx: vi.fn().mockResolvedValue(new Blob(['xlsx'])),
    };

    await TestBed.configureTestingModule({
      imports: [LabMonthlySummaryComponent],
      providers: [
        provideRouter([]),
        { provide: LabSummaryService, useValue: summaryServiceMock },
        {
          provide: StaffStateService,
          useValue: {
            isPartnerLab: signal(true),
            roles: signal(['lab_admin']),
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(LabMonthlySummaryComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const text = el.textContent ?? '';
    expect(summaryServiceMock.getMyLabSummary).toHaveBeenCalledTimes(1);
    expect(summaryServiceMock.listSummaryLabOptions).not.toHaveBeenCalled();
    expect(text).toContain('This month');
    expect(text).toContain('Complete Blood Count');
    expect(text).toContain('400.00');
    expect(text).toContain('1200.00');
    expect(text).toContain('Price missing');
    expect(el.querySelector('[data-testid="lab-summary-export-btn"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="lab-summary-lab-select"]')).toBeNull();
  });

  it('hides all prices, amounts and Excel download for partner lab_staff', async () => {
    const summaryServiceMock = {
      listSummaryLabOptions: vi.fn(),
      getMyLabSummary: vi.fn().mockResolvedValue({
        kind: 'lab_monthly_summary',
        lab: { id: 'lab-p1', code: 'metro_diag', name: 'Metro Diagnostics', kind: 'partner' },
        month: '2026-12',
        can_view_money: false,
        counts: {
          samples_received: 5,
          tests_completed: 3,
          tests_pending: 2,
          rejected_samples: 0,
        },
        items: [
          {
            catalog_item_id: 'item-1',
            test_code: 'CBC',
            test_name: 'Complete Blood Count',
            count: 3,
          },
        ],
      }),
    };

    await TestBed.configureTestingModule({
      imports: [LabMonthlySummaryComponent],
      providers: [
        provideRouter([]),
        { provide: LabSummaryService, useValue: summaryServiceMock },
        {
          provide: StaffStateService,
          useValue: {
            isPartnerLab: signal(true),
            roles: signal(['lab_staff']),
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(LabMonthlySummaryComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const text = el.textContent ?? '';
    expect(text).toContain('Complete Blood Count');
    expect(text).toContain('3');
    expect(text).not.toContain('Total amount');
    expect(text).not.toContain('Unit price');
    expect(text).not.toContain('₹');
    expect(el.querySelector('[data-testid="lab-summary-export-btn"]')).toBeNull();
  });

  it('loads lab selector and allows switching labs for finance / super_admin', async () => {
    const summaryServiceMock = {
      listSummaryLabOptions: vi.fn().mockResolvedValue([
        {
          id: 'lab-own',
          code: 'forum_labs',
          name: 'Forum Labs',
          kind: 'own',
          city: null,
          active: true,
        },
        {
          id: 'lab-p1',
          code: 'metro_diag',
          name: 'Metro Diagnostics',
          kind: 'partner',
          city: 'Pune',
          active: true,
        },
      ]),
      getLabSummary: vi
        .fn()
        .mockResolvedValueOnce({
          kind: 'lab_monthly_summary',
          lab: { id: 'lab-p1', code: 'metro_diag', name: 'Metro Diagnostics', kind: 'partner' },
          month: '2026-12',
          can_view_money: true,
          counts: {
            samples_received: 2,
            tests_completed: 1,
            tests_pending: 1,
            rejected_samples: 0,
          },
          missing_price_count: 0,
          total_amount_paise: 50000,
          items: [],
        })
        .mockResolvedValueOnce({
          kind: 'lab_monthly_summary',
          lab: { id: 'lab-own', code: 'forum_labs', name: 'Forum Labs', kind: 'own' },
          month: '2026-12',
          can_view_money: true,
          counts: {
            samples_received: 10,
            tests_completed: 9,
            tests_pending: 1,
            rejected_samples: 0,
          },
          missing_price_count: 0,
          total_amount_paise: 250000,
          items: [],
        }),
    };

    await TestBed.configureTestingModule({
      imports: [LabMonthlySummaryComponent],
      providers: [
        provideRouter([]),
        { provide: LabSummaryService, useValue: summaryServiceMock },
        {
          provide: StaffStateService,
          useValue: {
            isPartnerLab: signal(false),
            roles: signal(['finance']),
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(LabMonthlySummaryComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(summaryServiceMock.getLabSummary).toHaveBeenCalledWith('lab-p1', expect.any(String));

    const select = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-testid="lab-summary-lab-select"]',
    ) as HTMLSelectElement;
    expect(select).not.toBeNull();
    select.value = 'lab-own';
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    fixture.detectChanges();

    expect(summaryServiceMock.getLabSummary).toHaveBeenCalledWith('lab-own', expect.any(String));
    expect((fixture.nativeElement as HTMLElement).textContent ?? '').toContain('2500.00');
  });
});
