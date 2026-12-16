import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import type { LabWorklistEntry } from '../models/lab-results.models';
import { LabResultsService } from '../services/lab-results.service';
import { LabResultsQueueComponent } from './lab-results-queue.component';

describe('LabResultsQueueComponent (/lab/results)', () => {
  const sampleItems: LabWorklistEntry[] = [
    {
      order_id: 'ord-1',
      booking_ref: 'FL-1001',
      order_status: 'received_by_lab',
      order_created_at: '2026-12-10T04:00:00Z',
      patient_row_id: 'pat-1',
      patient_code: 'P001',
      patient_name: 'Asha Rao',
      gender: 'female',
      date_of_birth: '1990-05-01',
      age_days: 13372,
      current_attempt: 1,
      collected_at: '2026-12-10T05:00:00Z',
      tube_codes: ['TB-101'],
      test_names: ['Complete Blood Count', 'Lipid Profile'],
      not_set_up_test_names: ['Special Stain'],
      bench_test_count: 2,
      entered_test_count: 1,
      signed_test_count: 0,
      not_set_up_count: 1,
      missing_item_count: 1,
      has_critical: true,
      has_abnormal: false,
      is_correcting_released_report: true,
      worklist_status: 'in_progress',
    },
  ];

  it('renders worklist entries with critical badge, not-set-up count, missing item notice, correcting banner, and Load more', async () => {
    const page2Item: LabWorklistEntry = {
      ...sampleItems[0]!,
      order_id: 'ord-2',
      patient_row_id: 'pat-2',
      patient_name: 'Vikram Dev',
      booking_ref: 'FL-1002',
    };
    const mockService = {
      listWorklist: vi
        .fn()
        .mockReturnValueOnce(of({ kind: 'lab_worklist', items: sampleItems, next_cursor: 'cur-1' }))
        .mockReturnValueOnce(of({ kind: 'lab_worklist', items: [page2Item], next_cursor: null })),
    };

    await TestBed.configureTestingModule({
      imports: [LabResultsQueueComponent],
      providers: [provideRouter([]), { provide: LabResultsService, useValue: mockService }],
    }).compileComponents();

    const fixture = TestBed.createComponent(LabResultsQueueComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Asha Rao');
    expect(text).toContain('FL-1001');
    expect(text).toContain('Complete Blood Count');
    expect(text).toContain('Lipid Profile');
    expect(text).not.toContain('bench tests');
    expect(text).toContain('Critical value');
    expect(text).toContain('1 not set up');
    expect(text).toContain('1 line missing item link');
    expect(text).toContain('A released report is being corrected');
    expect(text).toContain('Load more');

    await fixture.componentInstance.loadMore();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Vikram Dev');
    expect(mockService.listWorklist).toHaveBeenNthCalledWith(2, {
      search: '',
      status: 'all',
      limit: 50,
      cursor: 'cur-1',
    });
  });

  it('reloads from page 1 when status filter changes and recovers after load failure', async () => {
    const mockService = {
      listWorklist: vi
        .fn()
        .mockReturnValueOnce(throwError(() => new Error('Server down')))
        .mockReturnValueOnce(of({ kind: 'lab_worklist', items: [], next_cursor: null })),
    };

    await TestBed.configureTestingModule({
      imports: [LabResultsQueueComponent],
      providers: [provideRouter([]), { provide: LabResultsService, useValue: mockService }],
    }).compileComponents();

    const fixture = TestBed.createComponent(LabResultsQueueComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Could not load lab worklist.');
    expect(fixture.nativeElement.textContent).toContain('Retry');
    await fixture.componentInstance.onStatusChange('pending');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No patients are waiting');
    expect(mockService.listWorklist).toHaveBeenLastCalledWith({
      search: '',
      status: 'pending',
      limit: 50,
    });
  });

  it('initializes status=awaiting filter from route queryParams', async () => {
    const listWorklist = vi
      .fn()
      .mockReturnValue(of({ kind: 'lab_worklist', items: [], next_cursor: null }));

    await TestBed.configureTestingModule({
      imports: [LabResultsQueueComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap({ status: 'awaiting' }) } },
        },
        { provide: LabResultsService, useValue: { listWorklist } },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(LabResultsQueueComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(fixture.componentInstance.statusFilter()).toBe('awaiting');
    expect(listWorklist).toHaveBeenCalledWith({
      search: '',
      status: 'awaiting',
      limit: 50,
    });
  });
});
