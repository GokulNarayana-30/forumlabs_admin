import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BookingsService, type CollectionSlotDay } from '../../services/bookings.service';
import {
  ChangeSlotModalComponent,
  type ChangeSlotBooking,
  type NewSlot,
} from './change-slot-modal.component';

describe('ChangeSlotModalComponent', () => {
  let fixture: ComponentFixture<ChangeSlotModalComponent>;
  let component: ChangeSlotModalComponent;
  let service: { getOpenSlots: ReturnType<typeof vi.fn>; changeSlot: ReturnType<typeof vi.fn> };

  const booking: ChangeSlotBooking = {
    order_id: 'ord-1',
    booking_ref: 'FL-2026-1001',
    status: 'confirmed',
    pincode: '560034',
    slot_starts_at: '2026-12-19T01:30:00.000Z',
  };
  const slot = (id: string, startsAt: string, endsAt: string, left: number) => ({
    id,
    starts_at: startsAt,
    ends_at: endsAt,
    capacity_left: left,
  });
  const days: CollectionSlotDay[] = [
    {
      day_key: '2026-12-19',
      slots: [
        slot('slot-19-0700', '2026-12-19T01:30:00.000Z', '2026-12-19T03:30:00.000Z', 3),
        slot('slot-19-0900', '2026-12-19T03:30:00.000Z', '2026-12-19T05:30:00.000Z', 0),
      ],
    },
    {
      day_key: '2026-12-20',
      slots: [slot('slot-20-0700', '2026-12-20T01:30:00.000Z', '2026-12-20T03:30:00.000Z', 2)],
    },
  ];

  const el = () => fixture.nativeElement as HTMLElement;
  const times = () =>
    Array.from(el().querySelectorAll<HTMLButtonElement>('[data-testid="change-slot-time"]'));
  const save = () => el().querySelector<HTMLButtonElement>('[data-testid="confirm-change-slot"]')!;

  async function open(value: ChangeSlotBooking = booking): Promise<void> {
    fixture.componentRef.setInput('booking', value);
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    service = {
      getOpenSlots: vi.fn().mockResolvedValue(days),
      changeSlot: vi.fn().mockResolvedValue({
        kind: 'slot_changed',
        change: 'rescheduled',
        status: 'confirmed',
        slot_starts_at: '2026-12-20T01:30:00.000Z',
        slot_ends_at: '2026-12-20T03:30:00.000Z',
      }),
    };
    await TestBed.configureTestingModule({
      imports: [ChangeSlotModalComponent],
      providers: [{ provide: BookingsService, useValue: service }],
    }).compileComponents();
    fixture = TestBed.createComponent(ChangeSlotModalComponent);
    component = fixture.componentInstance;
  });

  it('offers only open times other than the current one, in India time', async () => {
    await open();
    expect(service.getOpenSlots).toHaveBeenCalledWith('560034');
    // The whole of the 19th is out: one time is the booking's own, the other is full.
    expect(component.openDays().map((d) => d.day_key)).toEqual(['2026-12-20']);
    expect(times()).toHaveLength(1);
    expect(times()[0]!.textContent).toContain('7:00 AM');
    expect(save().disabled).toBe(true);
  });

  it('saves the chosen time and says what happened', async () => {
    const said: NewSlot[] = [];
    component.changed.subscribe((m) => said.push(m));
    await open();
    times()[0]!.click();
    fixture.detectChanges();
    save().click();
    await fixture.whenStable();
    expect(service.changeSlot).toHaveBeenCalledExactlyOnceWith('ord-1', 'slot-20-0700');
    expect(said).toEqual([
      {
        message: expect.stringContaining('FL-2026-1001 is now booked for 20 Dec 2026'),
        slot_starts_at: '2026-12-20T01:30:00.000Z',
        slot_ends_at: '2026-12-20T03:30:00.000Z',
      },
    ]);
    expect(component.visible).toBe(false);
  });

  it('keeps the dialog open and reloads the times when the slot was just taken', async () => {
    service.changeSlot.mockResolvedValue({ kind: 'slot_unavailable' });
    await open();
    component.selectedId.set('slot-20-0700');
    await component.submit();
    fixture.detectChanges();
    expect(service.getOpenSlots).toHaveBeenCalledTimes(2);
    expect(el().querySelector('[data-testid="change-slot-error"]')?.textContent).toContain('taken');
    expect(component.visible).toBe(true);
    expect(component.selectedId()).toBe('');
  });

  it('a refusal is never shown as a success', async () => {
    const said: NewSlot[] = [];
    component.changed.subscribe((m) => said.push(m));
    service.changeSlot.mockResolvedValue({
      kind: 'slot_change_not_allowed',
      reason: 'wrong_status',
    });
    await open();
    component.selectedId.set('slot-20-0700');
    await component.submit();
    expect(said).toEqual([]);
    expect(component.submitError()).toContain('refresh the list');
  });

  it('names a new collection after a failed visit or a rejected sample', async () => {
    await open({ ...booking, status: 'recollection_required' });
    expect(el().querySelector('#change-slot-title')?.textContent).toContain(
      'Book a new collection',
    );
  });

  it('says when nothing is open, and drops an answer that comes after closing', async () => {
    service.getOpenSlots.mockResolvedValue([]);
    await open();
    expect(el().querySelector('[data-testid="change-slot-none"]')).not.toBeNull();

    let answer!: (d: CollectionSlotDay[]) => void;
    service.getOpenSlots.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const pending = component.loadSlots();
    component.close();
    answer(days);
    await pending;
    expect(component.days()).toEqual([]);
  });
});
