/**
 * When a push campaign really goes out. Offers are delivered only inside an IST window (10:00 to 20:00;
 * a super admin may narrow it). The server moves anything outside it to the next opening, so this screen
 * says so instead of promising "within a minute". The server decides; this mirrors
 * `nextPermittedMarketingWindowStart` in apps/api only to tell the staff member beforehand.
 */
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');

/** IST wall times as `HH:mm`. A send at `start` goes out; a send at `end` waits. */
export interface SendWindow {
  start: string;
  end: string;
}

export const DEFAULT_SEND_WINDOW: SendWindow = { start: '10:00', end: '20:00' };

function minutesOf(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

/** `20:00` as `8:00 PM`. */
export function clockLabel(time: string): string {
  const total = minutesOf(time);
  const hours = Math.floor(total / 60);
  const minutes = String(total % 60).padStart(2, '0');
  return `${hours % 12 || 12}:${minutes} ${hours < 12 ? 'AM' : 'PM'}`;
}

/** "Send Now" is picked up at the server's next whole minute, so that is the time the window applies to. */
export function nextDispatch(now: number): number {
  return (Math.floor(now / MINUTE_MS) + 1) * MINUTE_MS;
}

/** The instant a send due at `due` is held until, or null when the window is open then. */
export function heldUntil(due: number, window: SendWindow): number | null {
  const wall = due + IST_OFFSET_MS;
  const midnight = Math.floor(wall / DAY_MS) * DAY_MS;
  const minutes = Math.floor((wall - midnight) / MINUTE_MS);
  const start = minutesOf(window.start);
  if (minutes >= start && minutes < minutesOf(window.end)) return null;
  const day = minutes < start ? midnight : midnight + DAY_MS;
  return day + start * MINUTE_MS - IST_OFFSET_MS;
}

/** An instant as staff would say it in IST: `today at 10:00 AM`, `tomorrow at …`, or `on 25 Dec 2026 at …`. */
export function sendTimeLabel(instant: number, now: number): string {
  const wall = new Date(instant + IST_OFFSET_MS);
  const time = clockLabel(wall.toISOString().slice(11, 16));
  const days =
    Math.floor((instant + IST_OFFSET_MS) / DAY_MS) - Math.floor((now + IST_OFFSET_MS) / DAY_MS);
  if (days === 0) return `today at ${time}`;
  if (days === 1) return `tomorrow at ${time}`;
  return `on ${wall.getUTCDate()} ${MONTHS[wall.getUTCMonth()]} ${wall.getUTCFullYear()} at ${time}`;
}
