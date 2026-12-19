import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LeftOutItem, ReportsService } from '../../services/reports.service';
import { LeftOutTestsComponent } from './left-out-tests.component';

describe('LeftOutTestsComponent', () => {
  let fixture: ComponentFixture<LeftOutTestsComponent>;
  let component: LeftOutTestsComponent;
  const finishWithoutTests = vi.fn();

  const item: LeftOutItem = {
    order_id: 'ord-7',
    booking_ref: 'BK-1007',
    status: 'processing',
    slot_date: '2026-12-18',
    can_finish: true,
    patients: [
      {
        patient_id: 'pat-7',
        name: 'Asha Rao',
        patient_code: 'P07',
        tests: [
          { key: 't-1', name: 'TSH' },
          { key: 't-2', name: 'HbA1c' },
        ],
      },
    ],
  };
  const el = () => fixture.nativeElement as HTMLElement;
  const button = (label: string) =>
    [...el().querySelectorAll('button')].find((b) => b.textContent?.trim() === label);
  const set = (inputs: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    finishWithoutTests.mockReset();
    await TestBed.configureTestingModule({
      imports: [LeftOutTestsComponent],
      providers: [{ provide: ReportsService, useValue: { finishWithoutTests } }],
    }).compileComponents();
    fixture = TestBed.createComponent(LeftOutTestsComponent);
    component = fixture.componentInstance;
    set({ items: [item], canAdd: true, canFinish: true });
  });

  it('names the person and the tests, and asks for their report', () => {
    const addReport = vi.fn();
    component.addReport.subscribe(addReport);
    expect(el().querySelector('[data-testid="left-out-row"]')?.textContent).toContain('TSH, HbA1c');
    button('Add Report')!.click();
    expect(addReport).toHaveBeenCalledWith({ item, patient: item.patients[0] });
  });

  it('shows each role only what it may do', () => {
    set({ canAdd: false, canFinish: false });
    expect(button('Add Report')).toBeUndefined();
    expect(button('Finish without')).toBeUndefined();
    expect(el().textContent).toContain('A report approver can finish it');
  });

  it('cannot finish while someone else on the booking has no report', () => {
    set({ items: [{ ...item, can_finish: false }] });
    expect(button('Finish without')).toBeUndefined();
    expect(el().querySelector('[data-testid="left-out-waiting"]')).not.toBeNull();
  });

  it('finishes only after a reason is picked', async () => {
    finishWithoutTests.mockResolvedValue({ kind: 'booking_finished' });
    const finished = vi.fn();
    component.finished.subscribe(finished);
    component.openFinish(item);
    await component.finish();
    expect(finishWithoutTests).not.toHaveBeenCalled();

    component.reason.set('refunded');
    await component.finish();
    expect(finishWithoutTests).toHaveBeenCalledWith(item, 'refunded');
    expect(finished).toHaveBeenCalledWith('BK-1007');
    expect(component.finishing()).toBeNull();
  });

  it.each([
    ['tests_changed', 'This booking changed meanwhile'],
    ['person_without_report', 'has no report yet'],
  ])('keeps the window open with the reason when refused (%s)', async (reason, text) => {
    finishWithoutTests.mockResolvedValue({ kind: 'finish_refused', reason });
    const changed = vi.fn();
    component.changed.subscribe(changed);
    component.openFinish(item);
    component.reason.set('not_done');
    await component.finish();
    expect(component.errorMessage()).toContain(text);
    expect(component.finishing()).toBe(item);
    expect(changed).toHaveBeenCalled();
  });
});
