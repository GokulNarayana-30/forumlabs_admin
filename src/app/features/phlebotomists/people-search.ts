import type { WorkMember } from './phlebotomists.service';

/**
 * Whether somebody has the typed words in the name, in any order, or the typed digits in the phone number, with or
 * without spaces, +91 or a 0 in front. Everyone, as long as nothing is typed that can be looked for.
 */
export function isPersonLike({ display_name, phone }: WorkMember, typed: string): boolean {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  const name = display_name.toLowerCase();
  if (words.every((word) => name.includes(word))) return true;
  if (/[^\d\s+()-]/.test(typed)) return false;
  const digits = typed.replace(/\D/g, '').replace(/^0+/, '');
  return (phone ?? '').includes(digits);
}
