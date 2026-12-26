import { TestBed } from '@angular/core/testing';
import { AssignPhlebotomistModalComponent } from './assign-phlebotomist-modal.component';
import { DispatchService } from './dispatch.service';

describe('Assignment modal authoritative state', () => {
  const member = (id: string) => ({
    member_id: id,
    display_name: id,
    status: 'active',
    roles: ['phlebotomist'],
  });
  const row = (id: string) => ({ member: member(id), is_available: true, active_workload: 0 });
  const visit = {
    order_id: 'o',
    booking_ref: 'BK',
    status: 'confirmed',
    slot_starts_at: '2026-10-20T04:30:00Z',
    slot_ends_at: '2026-10-20T05:30:00Z',
    patients: [],
    address: { area: 'Area', pincode: '560001' },
    assignee: member('A'),
  };
  const service = {
    getVisits: vi.fn(),
    getPhlebotomistsRoster: vi.fn(),
    assignPhlebotomist: vi.fn(),
  };
  beforeEach(() => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      imports: [AssignPhlebotomistModalComponent],
      providers: [{ provide: DispatchService, useValue: service }],
    });
  });
  it('restores the actual dropdown to a changed server assignee while retaining refusal', async () => {
    service.getPhlebotomistsRoster.mockResolvedValue({ phlebotomists: [row('A'), row('B')] });
    service.getVisits.mockResolvedValue({
      visits: [{ ...visit, assignee: member('B'), status: 'collected' }],
      next_cursor: null,
    });
    service.assignPhlebotomist.mockResolvedValue({
      kind: 'event_not_allowed',
      reason: 'wrong_status',
    });
    const f = TestBed.createComponent(AssignPhlebotomistModalComponent);
    f.componentRef.setInput('visit', visit);
    f.componentRef.setInput('targetDate', '2026-10-20');
    f.componentRef.setInput('visible', true);
    await f.whenStable();
    f.detectChanges();
    const select = f.nativeElement.querySelector('select') as HTMLSelectElement;
    select.value = 'A';
    select.dispatchEvent(new Event('change'));
    await f.whenStable();
    f.detectChanges();
    Array.from(f.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>)
      .find((b) => b.textContent?.includes('Confirm Assignment'))!
      .click();
    await f.whenStable();
    f.detectChanges();
    expect(service.getVisits).toHaveBeenCalledWith({
      date: '2026-10-20',
      limit: 100,
      cursor: undefined,
    });
    expect(select.value).toBe('B');
    expect(f.nativeElement.querySelector('[role="alert"]').textContent).toContain(
      'refresh the list and try again',
    );
    expect(f.nativeElement.textContent).toContain('Current Assignee:');
  });
  it('says who is on duty now', async () => {
    service.getVisits.mockResolvedValue({ visits: [], next_cursor: null });
    service.getPhlebotomistsRoster.mockResolvedValue({
      phlebotomists: [
        { ...row('A'), duty: { since: '2026-10-20T01:00:00Z', waiting: false } },
        { ...row('B'), duty: null },
      ],
    });
    const f = TestBed.createComponent(AssignPhlebotomistModalComponent);
    f.componentRef.setInput('visit', visit);
    f.componentRef.setInput('targetDate', '2026-10-20');
    f.componentRef.setInput('visible', true);
    await f.whenStable();
    f.detectChanges();
    const options = Array.from(
      f.nativeElement.querySelectorAll('option') as NodeListOf<HTMLOptionElement>,
    ).map((o) => o.textContent?.replace(/\s+/g, ' ').trim());
    expect(options).toContain('A (0 visits, on duty)');
    expect(options).toContain('B (0 visits)');
  });
  it('ignores a roster response from an earlier modal date', async () => {
    let old!: (value: any) => void;
    service.getPhlebotomistsRoster
      .mockReturnValueOnce(new Promise((r) => (old = r)))
      .mockResolvedValueOnce({ phlebotomists: [row('B')] });
    const f = TestBed.createComponent(AssignPhlebotomistModalComponent);
    f.componentRef.setInput('visit', visit);
    f.componentRef.setInput('targetDate', '2026-10-20');
    f.componentRef.setInput('visible', true);
    f.detectChanges();
    f.componentRef.setInput('targetDate', '2026-10-21');
    await f.whenStable();
    f.detectChanges();
    old({ phlebotomists: [row('A')] });
    await f.whenStable();
    f.detectChanges();
    const options = Array.from(
      f.nativeElement.querySelectorAll('option') as NodeListOf<HTMLOptionElement>,
    ).map((o) => o.value);
    expect(options).toContain('B');
    expect(options).not.toContain('A');
  });
  it('reopens the same visit without requiring a different input object', async () => {
    service.getPhlebotomistsRoster.mockResolvedValue({ phlebotomists: [row('A')] });
    const f = TestBed.createComponent(AssignPhlebotomistModalComponent);
    f.componentRef.setInput('visit', visit);
    f.componentRef.setInput('targetDate', '2026-10-20');
    f.componentRef.setInput('visible', true);
    await f.whenStable();
    f.detectChanges();
    Array.from(f.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>)
      .find((b) => b.textContent?.includes('Cancel'))!
      .click();
    f.componentRef.setInput('visible', false);
    f.detectChanges();
    f.componentRef.setInput('visible', true);
    await f.whenStable();
    f.detectChanges();
    expect(f.nativeElement.textContent).toContain('BK');
    expect(f.nativeElement.querySelector('select').value).toBe('A');
    expect(f.nativeElement.querySelector('select').disabled).toBe(false);
  });

  describe('the same phlebotomist booked twice at one time', () => {
    const other = (over: object) => ({
      ...visit,
      order_id: 'o2',
      booking_ref: 'BK-OTHER',
      status: 'phlebotomist_assigned',
      assignee: member('B'),
      ...over,
    });
    const open = async (visits: object[] | Error) => {
      service.getPhlebotomistsRoster.mockResolvedValue({ phlebotomists: [row('A'), row('B')] });
      if (visits instanceof Error) service.getVisits.mockRejectedValue(visits);
      else service.getVisits.mockResolvedValue({ visits, next_cursor: null });
      const f = TestBed.createComponent(AssignPhlebotomistModalComponent);
      f.componentRef.setInput('visit', { ...visit, assignee: null });
      f.componentRef.setInput('targetDate', '2026-10-20');
      f.componentRef.setInput('visible', true);
      await f.whenStable();
      f.detectChanges();
      const el = f.nativeElement as HTMLElement;
      const choose = async (id: string) => {
        const select = el.querySelector('select')!;
        select.value = id;
        select.dispatchEvent(new Event('change'));
        await f.whenStable();
        f.detectChanges();
      };
      const warning = () => el.querySelector('[data-testid="same-time-warning"]');
      return { f, el, choose, warning };
    };

    it('warns, names the other booking, and still lets staff assign', async () => {
      const { f, el, choose, warning } = await open([other({})]);
      expect(el.querySelector('option[value="B"]')!.textContent).toContain('busy at this time');
      expect(el.querySelector('option[value="A"]')!.textContent).not.toContain('busy');
      await choose('A');
      expect(warning()).toBeNull();
      await choose('B');
      expect(warning()!.textContent).toContain('BK-OTHER');

      service.assignPhlebotomist.mockResolvedValue({ kind: 'event_recorded' });
      const done = vi.fn();
      f.componentInstance.assigned.subscribe(done);
      await f.componentInstance.onSubmit();
      expect(service.assignPhlebotomist).toHaveBeenCalledWith('o', 'B');
      expect(done).toHaveBeenCalledOnce();
    });

    it('does not warn for the next slot, a finished visit, or this same booking', async () => {
      const { choose, warning } = await open([
        other({ slot_starts_at: '2026-10-20T05:30:00Z', slot_ends_at: '2026-10-20T06:30:00Z' }),
        other({ order_id: 'o3', status: 'collected' }),
        other({ order_id: 'o' }),
      ]);
      await choose('B');
      expect(warning()).toBeNull();
    });

    it('says when the other visits could not be checked, and assigning still works', async () => {
      const { f, el, choose } = await open(new Error('down'));
      await choose('B');
      expect(f.componentInstance.sameTimeCheckFailed()).toBe(true);
      expect(el.textContent).toContain('Could not check');
      const confirm = Array.from(el.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Confirm Assignment'),
      )!;
      expect(confirm.disabled).toBe(false);
    });
  });

  it('puts a refusal in plain words', async () => {
    service.getPhlebotomistsRoster.mockResolvedValue({ phlebotomists: [row('A')] });
    service.getVisits.mockResolvedValue({ visits: [visit], next_cursor: null });
    service.assignPhlebotomist.mockResolvedValue({
      kind: 'phlebotomist_not_found',
    });
    const f = TestBed.createComponent(AssignPhlebotomistModalComponent);
    f.componentRef.setInput('visit', visit);
    f.componentRef.setInput('targetDate', '2026-10-20');
    f.componentRef.setInput('visible', true);
    await f.whenStable();
    await f.componentInstance.onSubmit();
    f.detectChanges();
    const alert = f.nativeElement.querySelector('[role="alert"]').textContent;
    expect(alert).not.toContain('phlebotomist_not_found');
    expect(alert).toContain('no longer active');
  });
});
