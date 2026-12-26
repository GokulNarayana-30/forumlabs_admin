/**
 * The staff roles for tests, written by hand so that a role missing in the app is noticed.
 *
 * It has a file of its own because a test file must not import another test file: the imported tests then run twice,
 * and their own file ends with "No test suite found" when both share a process.
 */
export const ALL_STAFF_ROLES = [
  'super_admin',
  'booking_dispatch',
  'phlebotomist',
  'lab_staff',
  'pathologist',
  'report_approver',
  'catalog_manager',
  'support',
  'finance',
  'marketing',
  'lab_admin',
] as const;

export type CanonicalStaffRole = (typeof ALL_STAFF_ROLES)[number];
