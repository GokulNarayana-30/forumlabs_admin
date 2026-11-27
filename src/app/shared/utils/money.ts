/** Formats an integer amount in paise as rupees with two decimals (without currency symbol). */
export function formatPaise(paise: number): string {
  const safe = Number.isFinite(paise) ? paise : 0;
  return (safe / 100).toFixed(2);
}
