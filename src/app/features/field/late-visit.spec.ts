import { ofEarlierDay } from './late-visit';

describe('ofEarlierDay', () => {
  const visit = (slot_starts_at: string, status = 'phlebotomist_assigned') => ({
    slot_starts_at,
    status,
  });

  it('names the day of an open visit that was booked for an earlier day', () => {
    expect(ofEarlierDay(visit('2026-12-21T02:30:00Z'), '2026-12-26')).toEqual({
      text: 'Late, booked for Mon, 21 Dec',
      isOpen: true,
    });
  });

  it.each(['confirmed', 'phlebotomist_assigned', 'on_the_way', 'arrived'])(
    'a visit that is %s is still open',
    (status) => {
      expect(ofEarlierDay(visit('2026-12-21T02:30:00Z', status), '2026-12-26')?.isOpen).toBe(true);
    },
  );

  it.each(['collected', 'collection_failed', 'received_by_lab', 'report_ready', 'cancelled'])(
    'a visit that is %s is not late any more, but the day stays',
    (status) => {
      expect(ofEarlierDay(visit('2026-12-21T02:30:00Z', status), '2026-12-26')).toEqual({
        text: 'Booked for Mon, 21 Dec',
        isOpen: false,
      });
    },
  );

  it('goes by the day in India, and says nothing about a visit of the day itself or a later one', () => {
    // 18:29 UTC is 23:59 in India; one minute later the next day begins there.
    expect(ofEarlierDay(visit('2026-12-25T18:29:00Z'), '2026-12-26')).not.toBeNull();
    expect(ofEarlierDay(visit('2026-12-25T18:30:00Z'), '2026-12-26')).toBeNull();
    expect(ofEarlierDay(visit('2026-12-28T02:30:00Z'), '2026-12-26')).toBeNull();
  });
});
