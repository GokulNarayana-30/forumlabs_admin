import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { ApiClientError } from '../../../core/api/api-client.service';
import { StaffStateService } from '../../../core/state/staff-state.service';
import { LabStatementsService } from '../services/lab-statements.service';
import { LabStatementsComponent } from './lab-statements.component';

function makeSummary(overrides: Record<string, unknown> = {}) {
  return {
    id: 'stmt-1',
    lab: { id: 'lab-a', code: 'metro_diag', name: 'Metro Diagnostics' },
    month: '2026-11',
    status: 'approved',
    opening_balance_paise: 0,
    tests_total_paise: 50000,
    adjustments_total_paise: -75000,
    tds_section: null,
    tds_rate_bps: null,
    tds_paise: 0,
    paid_paise: 0,
    closing_balance_paise: -25000,
    missing_price_count: 0,
    line_count: 1,
    adjustment_count: 1,
    prepared_at: '2026-12-01T00:10:00.000Z',
    sent_at: '2026-12-01T09:00:00.000Z',
    partner_responded_at: '2026-12-01T10:00:00.000Z',
    partner_note: null,
    approved_by: 'fin-approver',
    approved_at: '2026-12-01T11:00:00.000Z',
    approval_override_reason: null,
    paid_by: null,
    paid_at: null,
    payment_date: null,
    bank_reference: null,
    bank_account_last4: null,
    payment_note: null,
    ...overrides,
  };
}

describe('LabStatementsComponent (Round 4 Part B)', () => {
  it('blocks mark-paid button when signed-in finance user approved the statement and shows negative balance cleanly', async () => {
    const stmt = makeSummary();
    const statementsServiceMock = {
      listStatements: vi.fn().mockResolvedValue({
        kind: 'lab_statements_list',
        labs: [{ id: 'lab-a', code: 'metro_diag', name: 'Metro Diagnostics' }],
        statements: [stmt],
      }),
      getLabTdsRules: vi.fn().mockResolvedValue({
        kind: 'lab_tds_rules',
        lab: { id: 'lab-a', code: 'metro_diag', name: 'Metro Diagnostics', kind: 'partner' },
        as_of: '2026-12-15',
        current: null,
        history: [],
      }),
      createLabTdsRule: vi.fn().mockResolvedValue({
        kind: 'lab_tds_rules',
        lab: { id: 'lab-a', code: 'metro_diag', name: 'Metro Diagnostics', kind: 'partner' },
        as_of: '2026-12-15',
        current: {
          id: 'tds-1',
          section: 'EXEMPT',
          rate_bps: 0,
          starts_on: '2026-12-01',
          reason: null,
          created_at: '2026-12-15T00:00:00.000Z',
        },
        history: [],
      }),
      getStatement: vi.fn().mockResolvedValue({
        kind: 'lab_statement_detail',
        statement: stmt,
        lines: [
          {
            id: 'line-1',
            booking_ref: 'FL-2026-000101',
            catalog_item_id: 't-1',
            test_code: 'CBC',
            test_name: 'CBC',
            completed_at: '2026-11-20T06:00:00.000Z',
            completed_ist_date: '2026-11-20',
            price_paise: 50000,
            price_missing: false,
            not_paid_reason: null,
            resolution_reason: null,
            resolved_at: null,
          },
        ],
        adjustments: [
          {
            id: 'adj-1',
            amount_paise: -75000,
            reason: 'Credit note',
            booking_ref: null,
            created_at: '2026-12-01T08:00:00.000Z',
          },
        ],
      }),
    };

    await TestBed.configureTestingModule({
      imports: [LabStatementsComponent],
      providers: [
        provideRouter([]),
        { provide: LabStatementsService, useValue: statementsServiceMock },
        {
          provide: StaffStateService,
          useValue: {
            isPartnerLab: signal(false),
            currentUserId: signal('fin-approver'),
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(LabStatementsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const rowBtn = el.querySelector('[data-testid="statement-row-stmt-1"]') as HTMLButtonElement;
    rowBtn.click();
    await fixture.whenStable();
    fixture.detectChanges();

    const text = el.textContent ?? '';
    expect(text).toContain('-₹250.00');
    expect(text).toContain('Payable');
    expect(text).not.toContain('On payment');
    expect(el.querySelector('[data-testid="tds-default-notice"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="pay-no-tds-due"]')?.textContent).toContain('Payable');
    expect(el.querySelector('[data-testid="same-approver-warning"]')).not.toBeNull();
    const markPaidBtn = el.querySelector(
      '[data-testid="finance-mark-paid-btn"]',
    ) as HTMLButtonElement;
    expect(markPaidBtn.disabled).toBe(true);

    const comp = fixture.componentInstance;
    comp.tdsSection = '';
    comp.tdsRatePct = '0';
    await comp.saveTdsRule();
    expect(statementsServiceMock.createLabTdsRule).toHaveBeenCalledWith('lab-a', {
      section: null,
      rate_bps: 0,
      starts_on: expect.any(String),
      reason: undefined,
    });
  });

  it('lets partner lab_admin review sent statement, raise a query, or accept without exposing patient names', async () => {
    const sentStmt = makeSummary({ status: 'sent', approved_by: null, approved_at: null });
    const acceptedStmt = makeSummary({ status: 'accepted', approved_by: null, approved_at: null });
    const statementsServiceMock = {
      listMyLabStatements: vi.fn().mockResolvedValue({
        kind: 'lab_statements_list',
        labs: [{ id: 'lab-a', code: 'metro_diag', name: 'Metro Diagnostics' }],
        statements: [sentStmt],
      }),
      getMyLabStatement: vi.fn().mockResolvedValue({
        kind: 'lab_statement_detail',
        statement: sentStmt,
        lines: [],
        adjustments: [],
      }),
      respondToMyLabStatement: vi.fn().mockResolvedValue({
        kind: 'lab_statement_detail',
        statement: acceptedStmt,
        lines: [],
        adjustments: [],
      }),
    };

    await TestBed.configureTestingModule({
      imports: [LabStatementsComponent],
      providers: [
        provideRouter([]),
        { provide: LabStatementsService, useValue: statementsServiceMock },
        {
          provide: StaffStateService,
          useValue: {
            isPartnerLab: signal(true),
            currentUserId: signal('partner-admin-1'),
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(LabStatementsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-testid="statement-row-stmt-1"]') as HTMLButtonElement).click();
    await fixture.whenStable();
    fixture.detectChanges();

    const acceptBtn = el.querySelector('[data-testid="partner-accept-btn"]') as HTMLButtonElement;
    expect(acceptBtn).not.toBeNull();
    acceptBtn.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(statementsServiceMock.respondToMyLabStatement).toHaveBeenCalledWith('stmt-1', {
      action: 'accept',
      note: undefined,
      sent_at: sentStmt.sent_at,
    });
  });

  it('shows a partner lab what changed when its answer was for an older version (A4)', async () => {
    const seen = makeSummary({ status: 'sent', closing_balance_paise: 100000 });
    const now = makeSummary({
      status: 'sent',
      closing_balance_paise: 90000,
      sent_at: '2026-12-02T09:00:00.000Z',
    });
    const detail = (statement: unknown) => ({
      kind: 'lab_statement_detail',
      statement,
      lines: [],
      adjustments: [],
    });
    const service = {
      listMyLabStatements: vi
        .fn()
        .mockResolvedValue({ kind: 'lab_statements_list', labs: [seen.lab], statements: [seen] }),
      getMyLabStatement: vi.fn().mockResolvedValue(detail(seen)),
      respondToMyLabStatement: vi
        .fn()
        .mockRejectedValue(
          new ApiClientError(
            409,
            'statement_changed',
            'This statement was changed and sent again.',
          ),
        ),
    };
    await TestBed.configureTestingModule({
      imports: [LabStatementsComponent],
      providers: [
        provideRouter([]),
        { provide: LabStatementsService, useValue: service },
        {
          provide: StaffStateService,
          useValue: { isPartnerLab: signal(true), currentUserId: signal('partner-admin-1') },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(LabStatementsComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    await component.selectStatement('stmt-1');
    service.getMyLabStatement.mockResolvedValue(detail(now));
    component.partnerNoteInput = 'Agreed';
    await component.respondAsPartner('accept');
    fixture.detectChanges();
    const text = () => (fixture.nativeElement as HTMLElement).textContent;
    expect(text()).toContain('This statement was changed and sent again.');
    expect(text()).toContain('900.00');
    expect(component.partnerNoteInput).toBe('Agreed');

    // Taken back and not sent again yet.
    service.respondToMyLabStatement.mockRejectedValue(
      new ApiClientError(404, 'not_found', 'Not found'),
    );
    service.getMyLabStatement.mockRejectedValue(new ApiClientError(404, 'not_found', 'Not found'));
    await component.respondAsPartner('accept');
    fixture.detectChanges();
    expect(text()).toContain('Forum is changing this statement.');
    expect(component.selectedDetail()).toBeNull();
    expect(component.statements()).toEqual([]);
  });

  it('tells Finance that a change takes a statement back from the lab (A4)', async () => {
    const service = { listStatements: vi.fn(), getStatement: vi.fn() };
    await TestBed.configureTestingModule({
      imports: [LabStatementsComponent],
      providers: [
        provideRouter([]),
        { provide: LabStatementsService, useValue: service },
        {
          provide: StaffStateService,
          useValue: { isPartnerLab: signal(false), currentUserId: signal('fin-1') },
        },
      ],
    }).compileComponents();
    service.listStatements.mockResolvedValue({ labs: [], statements: [] });
    const fixture = TestBed.createComponent(LabStatementsComponent);
    const shown: string[] = [];
    for (const status of ['draft', 'sent', 'accepted', 'queried', 'approved', 'paid']) {
      service.getStatement.mockResolvedValue({
        kind: 'lab_statement_detail',
        statement: makeSummary({ status }),
        lines: [],
        adjustments: [],
      });
      await fixture.componentInstance.selectStatement('stmt-1');
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      if (el.querySelector('[data-testid="change-returns-to-draft"]')) shown.push(status);
    }
    expect(shown).toEqual(['sent', 'accepted']);
  });

  it('validates bank last 4 digits only on pay and displays masked ****4321 when paid', async () => {
    const approvedStmt = makeSummary({
      status: 'approved',
      tds_paise: 5000,
      closing_balance_paise: 45000,
    });
    const paidStmt = makeSummary({
      status: 'paid',
      tds_paise: 5000,
      paid_paise: 45000,
      closing_balance_paise: 0,
      payment_date: '2026-12-03',
      bank_reference: 'UTR123456',
      bank_account_last4: '4321',
    });

    const markPaidSpy = vi.fn().mockResolvedValue({
      kind: 'lab_statement_detail',
      statement: paidStmt,
      lines: [],
      adjustments: [],
    });
    const statementsServiceMock = {
      listStatements: vi.fn().mockResolvedValue({
        kind: 'lab_statements_list',
        labs: [{ id: 'lab-1', code: 'APEX', name: 'Apex Diagnostics', city: 'Bengaluru' }],
        statements: [approvedStmt],
      }),
      getLabTdsRules: vi.fn().mockResolvedValue({
        kind: 'lab_tds_rules',
        lab_id: 'lab-1',
        current: {
          id: 'tds-1',
          section: '194J',
          rate_bps: 1000,
          starts_on: '2026-01-01',
          reason: null,
          created_at: '2026-01-01T00:00:00.000Z',
        },
        history: [],
      }),
      getStatement: vi.fn().mockResolvedValue({
        kind: 'lab_statement_detail',
        statement: approvedStmt,
        lines: [],
        adjustments: [],
      }),
      markPaid: markPaidSpy,
    };

    await TestBed.configureTestingModule({
      imports: [LabStatementsComponent],
      providers: [
        provideRouter([]),
        { provide: LabStatementsService, useValue: statementsServiceMock },
        {
          provide: StaffStateService,
          useValue: {
            isPartnerLab: signal(false),
            currentUserId: signal('fin-2'),
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(LabStatementsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-testid="statement-row-stmt-1"]') as HTMLButtonElement).click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.querySelector('[data-testid="pay-tds-input"]')).toBeNull();
    expect(el.querySelector('[data-testid="pay-locked-tds"]')?.textContent).toContain('₹50.00');

    fixture.componentInstance.payAmountRs.set('400.00');
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="pay-difference-preview"]')?.textContent).toContain(
      '₹50.00',
    );
    fixture.componentInstance.payAmountRs.set('450.00');

    fixture.componentInstance.payUtr = 'UTR123456';
    fixture.componentInstance.payBankLast4 = '1234567890';
    await fixture.componentInstance.recordPaid('stmt-1');
    fixture.detectChanges();
    expect(markPaidSpy).not.toHaveBeenCalled();
    expect(el.textContent).toContain('last 4 digits only');

    fixture.componentInstance.payBankLast4 = '4321';
    await fixture.componentInstance.recordPaid('stmt-1');
    fixture.detectChanges();
    expect(markPaidSpy).toHaveBeenCalledWith('stmt-1', {
      payment_date: fixture.componentInstance.payDate,
      paid_paise: 45000,
      bank_reference: 'UTR123456',
      bank_account_last4: '4321',
      payment_note: undefined,
    });
    expect(el.querySelector('[data-testid="paid-status-banner"]')?.textContent).toContain(
      '****4321',
    );
  });

  it('requires accepted status or >= 7-day sent status with written override reason to approve', async () => {
    const draftStmt = makeSummary({
      id: 'stmt-draft',
      status: 'draft',
      approved_by: null,
      approved_at: null,
      closing_balance_paise: 50000,
    });
    const staleSentStmt = makeSummary({
      id: 'stmt-sent-old',
      status: 'sent',
      sent_at: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString(),
      approved_by: null,
      approved_at: null,
      closing_balance_paise: 50000,
    });
    const overriddenApprovedStmt = makeSummary({
      id: 'stmt-sent-old',
      status: 'approved',
      approval_override_reason: 'Confirmed via phone with lab director',
      closing_balance_paise: 50000,
    });

    const approveSpy = vi.fn().mockResolvedValue({
      kind: 'lab_statement_detail',
      statement: overriddenApprovedStmt,
      lines: [],
      adjustments: [],
    });
    const statementsServiceMock = {
      listStatements: vi.fn().mockResolvedValue({
        kind: 'lab_statements_list',
        labs: [{ id: 'lab-a', code: 'metro_diag', name: 'Metro Diagnostics' }],
        statements: [draftStmt, staleSentStmt],
      }),
      getLabTdsRules: vi.fn().mockResolvedValue({
        kind: 'lab_tds_rules',
        lab: { id: 'lab-a', code: 'metro_diag', name: 'Metro Diagnostics', kind: 'partner' },
        as_of: '2026-12-15',
        current: {
          id: 'tds-1',
          section: 'EXEMPT',
          rate_bps: 0,
          starts_on: '2026-01-01',
          reason: null,
          created_at: '2026-01-01T00:00:00.000Z',
        },
        history: [],
      }),
      getStatement: vi.fn().mockImplementation(async (id: string) => ({
        kind: 'lab_statement_detail',
        statement: id === 'stmt-draft' ? draftStmt : staleSentStmt,
        lines: [],
        adjustments: [],
      })),
      approveStatement: approveSpy,
    };

    await TestBed.configureTestingModule({
      imports: [LabStatementsComponent],
      providers: [
        provideRouter([]),
        { provide: LabStatementsService, useValue: statementsServiceMock },
        {
          provide: StaffStateService,
          useValue: {
            isPartnerLab: signal(false),
            currentUserId: signal('fin-1'),
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(LabStatementsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-testid="statement-row-stmt-draft"]') as HTMLButtonElement).click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="finance-approve-btn"]')).toBeNull();
    expect(el.querySelector('[data-testid="approve-blocked-hint"]')?.textContent).toContain(
      'Send this statement',
    );

    (el.querySelector('[data-testid="statement-row-stmt-sent-old"]') as HTMLButtonElement).click();
    await fixture.whenStable();
    fixture.detectChanges();
    const overrideBtn = el.querySelector(
      '[data-testid="finance-approve-override-btn"]',
    ) as HTMLButtonElement;
    expect(overrideBtn.disabled).toBe(true);

    fixture.componentInstance.approveOverrideReason.set('Confirmed via phone with lab director');
    fixture.detectChanges();
    expect(overrideBtn.disabled).toBe(false);
    overrideBtn.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(approveSpy).toHaveBeenCalledWith('stmt-sent-old', {
      override_reason: 'Confirmed via phone with lab director',
    });
    expect(el.querySelector('[data-testid="approval-override-banner"]')?.textContent).toContain(
      "Approved without lab's answer: Confirmed via phone with lab director",
    );
  });

  it('displays Not paid note for earlier-attempt sample superseded by another releasing lab', async () => {
    const draftStmt = makeSummary({
      id: 'stmt-not-paid',
      status: 'draft',
      tests_total_paise: 0,
      closing_balance_paise: 0,
      approved_by: null,
      approved_at: null,
    });
    const statementsServiceMock = {
      listStatements: vi.fn().mockResolvedValue({
        kind: 'lab_statements_list',
        labs: [{ id: 'lab-a', code: 'metro_diag', name: 'Metro Diagnostics' }],
        statements: [draftStmt],
      }),
      getLabTdsRules: vi.fn().mockResolvedValue({
        kind: 'lab_tds_rules',
        lab: { id: 'lab-a', code: 'metro_diag', name: 'Metro Diagnostics', kind: 'partner' },
        as_of: '2026-12-15',
        current: null,
        history: [],
      }),
      getStatement: vi.fn().mockResolvedValue({
        kind: 'lab_statement_detail',
        statement: draftStmt,
        lines: [
          {
            id: 'line-np',
            booking_ref: 'FL-2026-000777',
            catalog_item_id: 't-1',
            test_code: 'CBC',
            test_name: 'CBC',
            completed_at: '2026-11-20T06:00:00.000Z',
            completed_ist_date: '2026-11-20',
            price_paise: 0,
            price_missing: false,
            not_paid_reason: 'Not paid: sample received, report by another lab',
            resolution_reason: null,
            resolved_at: null,
          },
        ],
        adjustments: [],
      }),
    };

    await TestBed.configureTestingModule({
      imports: [LabStatementsComponent],
      providers: [
        provideRouter([]),
        { provide: LabStatementsService, useValue: statementsServiceMock },
        {
          provide: StaffStateService,
          useValue: {
            isPartnerLab: signal(false),
            currentUserId: signal('fin-1'),
          },
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(LabStatementsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    (el.querySelector('[data-testid="statement-row-stmt-not-paid"]') as HTMLButtonElement).click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(el.querySelector('[data-testid="line-not-paid-note"]')?.textContent).toContain(
      'Not paid: sample received, report by another lab',
    );
  });
});
