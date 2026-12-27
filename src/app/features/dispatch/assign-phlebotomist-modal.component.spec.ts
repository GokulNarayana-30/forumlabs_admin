import { TestBed } from '@angular/core/testing';
import { BookingsService } from '../bookings/services/bookings.service';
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
  const bookings = { getOpenSlots: vi.fn(), changeSlot: vi.fn() };
  beforeEach(() => {
    vi.resetAllMocks();
    // 9:00 AM in India on the day of the visit.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-10-20T03:30:00Z') });
    TestBed.configureTestingModule({
      imports: [AssignPhlebotomistModalComponent],
      providers: [
        { provide: DispatchService, useValue: service },
        { provide: BookingsService, useValue: bookings },
      ],
    });
  });
  afterEach(() => vi.useRealTimers());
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
    f.componentRef.setInput('visible', true);
    await f.whenStable();
    f.detectChanges();
    const options = Array.from(
      f.nativeElement.querySelectorAll('option') as NodeListOf<HTMLOptionElement>,
    ).map((o) => o.textContent?.replace(/\s+/g, ' ').trim());
    expect(options).toContain('A (0 visits, on duty)');
    expect(options).toContain('B (0 visits)');
  });
  it('ignores a roster response of the visit that was open before', async () => {
    let old!: (value: any) => void;
    service.getPhlebotomistsRoster
      .mockReturnValueOnce(new Promise((r) => (old = r)))
      .mockResolvedValueOnce({ phlebotomists: [row('B')] });
    const f = TestBed.createComponent(AssignPhlebotomistModalComponent);
    f.componentRef.setInput('visit', visit);
    f.componentRef.setInput('visible', true);
    f.detectChanges();
    f.componentRef.setInput('visit', { ...visit, order_id: 'o2' });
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

  it('counts the visits of the day of the visit, also when that is a later one', async () => {
    service.getPhlebotomistsRoster.mockResolvedValue({ phlebotomists: [row('A')] });
    service.getVisits.mockResolvedValue({ visits: [], next_cursor: null });
    const f = TestBed.createComponent(AssignPhlebotomistModalComponent);
    f.componentRef.setInput('visit', {
      ...visit,
      // 00:30 in India on the 22nd.
      slot_starts_at: '2026-10-21T19:00:00Z',
      slot_ends_at: '2026-10-21T20:00:00Z',
    });
    f.componentRef.setInput('visible', true);
    await f.whenStable();
    expect(service.getPhlebotomistsRoster).toHaveBeenCalledExactlyOnceWith('2026-10-22');
  });

  describe('the day of the visit is over', () => {
    const late = {
      ...visit,
      slot_starts_at: '2026-10-18T02:30:00Z',
      slot_ends_at: '2026-10-18T03:30:00Z',
    };
    const newTime = {
      slot_starts_at: '2026-10-21T02:30:00Z',
      slot_ends_at: '2026-10-21T03:30:00Z',
    };

    const open = async (value: object = late) => {
      service.getPhlebotomistsRoster.mockResolvedValue({ phlebotomists: [row('A'), row('B')] });
      service.getVisits.mockResolvedValue({ visits: [], next_cursor: null });
      service.assignPhlebotomist.mockResolvedValue({ kind: 'event_recorded' });
      bookings.getOpenSlots.mockResolvedValue([
        {
          day_key: '2026-10-21',
          slots: [
            {
              id: 'slot-2026-10-21-0800',
              starts_at: newTime.slot_starts_at,
              ends_at: newTime.slot_ends_at,
              capacity_left: 4,
            },
          ],
        },
      ]);
      bookings.changeSlot.mockResolvedValue({
        kind: 'slot_changed',
        change: 'rescheduled',
        status: 'confirmed',
        ...newTime,
      });
      const f = TestBed.createComponent(AssignPhlebotomistModalComponent);
      const told = { assigned: vi.fn(), slotChanged: vi.fn(), visible: vi.fn() };
      f.componentInstance.assigned.subscribe(told.assigned);
      f.componentInstance.slotChanged.subscribe(told.slotChanged);
      f.componentInstance.visibleChange.subscribe(told.visible);
      f.componentRef.setInput('visit', value);
      f.componentRef.setInput('visible', true);
      const settle = async () => {
        await f.whenStable();
        f.detectChanges();
      };
      await settle();
      const el = f.nativeElement as HTMLElement;
      const part = (id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
      const press = async (button: HTMLElement) => {
        button.click();
        await settle();
      };
      const button = (words: string) =>
        Array.from(el.querySelectorAll('button')).find((b) => b.textContent?.includes(words))!;
      const giveNewTime = async () => {
        await press(part('change-slot-time')!);
        await press(part('confirm-change-slot')!);
      };
      const choose = async (id: string) => {
        const select = el.querySelector<HTMLSelectElement>('#dispatchPhleboSelect')!;
        select.value = id;
        select.dispatchEvent(new Event('change'));
        await settle();
      };
      return { f, el, told, part, press, button, giveNewTime, choose };
    };

    it('asks for a new time first, then for the phlebotomist on the new day', async () => {
      const { el, told, part, press, button, giveNewTime, choose } = await open();
      expect(part('day-is-over')!.textContent).toContain('This visit was booked for Sun 18 Oct');
      expect(bookings.getOpenSlots).toHaveBeenCalledExactlyOnceWith('560001');
      expect(el.querySelector('#dispatchPhleboSelect')).toBeNull();
      expect(service.getPhlebotomistsRoster).not.toHaveBeenCalled();

      await giveNewTime();
      expect(bookings.changeSlot).toHaveBeenCalledExactlyOnceWith('o', 'slot-2026-10-21-0800');
      expect(part('change-slot-modal')).toBeNull();
      expect(part('new-time-saved')!.textContent).toContain('Now choose the phlebotomist.');
      expect(part('old-time-kept')).toBeNull();
      expect(el.textContent).toContain('Wed 21 Oct, 8:00 AM');
      // The new time took the visit from A.
      expect(el.textContent).not.toContain('Current Assignee');
      expect(el.querySelector<HTMLSelectElement>('#dispatchPhleboSelect')!.value).toBe('');
      expect(service.getPhlebotomistsRoster).toHaveBeenCalledExactlyOnceWith('2026-10-21');
      expect(service.getVisits).toHaveBeenCalledExactlyOnceWith({
        date: '2026-10-21',
        limit: 100,
        cursor: undefined,
      });
      expect(told.visible).not.toHaveBeenCalled();

      await choose('B');
      await press(button('Confirm Assignment'));
      expect(service.assignPhlebotomist).toHaveBeenCalledExactlyOnceWith('o', 'B');
      expect(told.assigned).toHaveBeenCalledOnce();
      expect(told.slotChanged).not.toHaveBeenCalled();
      expect(told.visible).toHaveBeenCalledExactlyOnceWith(false);
    });

    it('tells the page the new time when it is closed without a phlebotomist', async () => {
      const { told, press, button, giveNewTime } = await open();
      await giveNewTime();
      expect(told.slotChanged).not.toHaveBeenCalled();
      await press(button('Cancel'));
      expect(told.slotChanged).toHaveBeenCalledExactlyOnceWith(
        expect.stringContaining('BK is now booked for 21 Oct 2026'),
      );
      expect(told.visible).toHaveBeenCalledExactlyOnceWith(false);
      expect(told.assigned).not.toHaveBeenCalled();
    });

    it('can keep the old time: the visit is done today, and nobody is alerted', async () => {
      const { el, told, part, press, button, choose } = await open();
      await press(part('keep-old-time')!);
      expect(part('change-slot-modal')).toBeNull();
      expect(part('old-time-kept')!.textContent).toContain('no alert for it, so call them');
      expect(el.textContent).toContain('Sun 18 Oct, 8:00 AM');
      expect(service.getPhlebotomistsRoster).toHaveBeenCalledExactlyOnceWith('2026-10-20');
      // Nobody is busy on a day that is over.
      expect(service.getVisits).not.toHaveBeenCalled();
      expect(el.querySelector<HTMLSelectElement>('#dispatchPhleboSelect')!.value).toBe('A');

      await choose('B');
      await press(button('Confirm Assignment'));
      expect(bookings.changeSlot).not.toHaveBeenCalled();
      expect(service.assignPhlebotomist).toHaveBeenCalledExactlyOnceWith('o', 'B');
      expect(told.assigned).toHaveBeenCalledOnce();
    });

    it('changes nothing when the window for the time is closed', async () => {
      const { told, press, button, el } = await open();
      await press(button('Close'));
      expect(told.visible).toHaveBeenCalledExactlyOnceWith(false);
      expect(told.slotChanged).not.toHaveBeenCalled();
      expect(service.getPhlebotomistsRoster).not.toHaveBeenCalled();
      expect(el.textContent!.trim()).toBe('');
    });

    it.each(['on_the_way', 'arrived'])(
      'does not ask for a time while the phlebotomist is %s',
      async (status) => {
        const { el, part } = await open({ ...late, status });
        expect(part('change-slot-modal')).toBeNull();
        expect(part('old-time-kept')).not.toBeNull();
        expect(el.querySelector('#dispatchPhleboSelect')).not.toBeNull();
      },
    );

    it('finds the visit again under its own day after a refusal', async () => {
      const { part, press, button } = await open();
      await press(part('keep-old-time')!);
      service.assignPhlebotomist.mockResolvedValue({
        kind: 'event_not_allowed',
        reason: 'wrong_status',
      });
      await press(button('Confirm Assignment'));
      expect(service.getVisits).toHaveBeenCalledExactlyOnceWith({
        date: '2026-10-18',
        limit: 100,
        cursor: undefined,
      });
      expect(service.getPhlebotomistsRoster).toHaveBeenLastCalledWith('2026-10-20');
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
    f.componentRef.setInput('visible', true);
    await f.whenStable();
    await f.componentInstance.onSubmit();
    f.detectChanges();
    const alert = f.nativeElement.querySelector('[role="alert"]').textContent;
    expect(alert).not.toContain('phlebotomist_not_found');
    expect(alert).toContain('no longer active');
  });
});
