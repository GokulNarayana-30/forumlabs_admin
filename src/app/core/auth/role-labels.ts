import type { StaffRole } from '../state/staff-state.service';

export const STAFF_ROLE_LABELS: Record<StaffRole, string> = {
  super_admin: 'Super admin',
  booking_dispatch: 'Booking & dispatch',
  phlebotomist: 'Phlebotomist',
  lab_staff: 'Lab staff',
  pathologist: 'Pathologist',
  report_approver: 'Report approver',
  support: 'Support',
  finance: 'Finance',
  catalog_manager: 'Catalog manager',
  marketing: 'Marketing',
  lab_admin: 'Lab admin',
};

export function formatRoleLabel(role: string): string {
  const known = STAFF_ROLE_LABELS[role as StaffRole];
  if (known) {
    return known;
  }
  const normalized = role.trim().replace(/[_-]+/g, ' ');
  if (!normalized) {
    return '';
  }
  return normalized.charAt(0).toUpperCase() + normalized.slice(1).toLowerCase();
}

export function formatUserInitials(nameOrEmail: string | null | undefined): string {
  const raw = (nameOrEmail ?? '').trim();
  if (!raw) {
    return 'FL';
  }
  const base = raw.includes('@') ? raw.split('@')[0]! : raw;
  const extractLetterWords = (input: string): string[] =>
    input
      .replace(/^(dr|mr|mrs|ms)\.?\s+/i, '')
      .split(/[\s._-]+/)
      .map((part) => part.replace(/[^a-zA-Z]/g, ''))
      .filter((part) => part.length > 0);

  const withoutParens = base.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ');
  let words = extractLetterWords(withoutParens);
  if (words.length === 0) {
    words = extractLetterWords(base);
  }
  if (words.length === 0) {
    return 'FL';
  }
  if (words.length === 1) {
    return words[0]!.charAt(0).toUpperCase();
  }
  return (words[0]!.charAt(0) + words[words.length - 1]!.charAt(0)).toUpperCase();
}
