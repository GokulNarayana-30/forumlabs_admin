import { rupeesToPaise } from '../finance/cash-close.service';

/** What was typed in rupees, in whole paise; NaN when it is no amount. */
export function typedPaise(rupees: string): number {
  try {
    return rupeesToPaise(rupees);
  } catch {
    return NaN;
  }
}
