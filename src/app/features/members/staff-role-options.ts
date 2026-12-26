import type { StaffRole } from '../../core/state/staff-state.service';

export interface RoleOption {
  label: string;
  value: StaffRole;
}

/** The roles of Forum's own staff, in the order of the lists. */
export const ALL_STAFF_ROLES: RoleOption[] = [
  { label: 'Super Admin', value: 'super_admin' },
  { label: 'Booking & Dispatch', value: 'booking_dispatch' },
  { label: 'Phlebotomist', value: 'phlebotomist' },
  { label: 'Lab Staff', value: 'lab_staff' },
  { label: 'Pathologist', value: 'pathologist' },
  { label: 'Report Approver', value: 'report_approver' },
  { label: 'Support Agent', value: 'support' },
  { label: 'Finance Staff', value: 'finance' },
  { label: 'Catalog Manager', value: 'catalog_manager' },
  { label: 'Marketing', value: 'marketing' },
];

export function staffRoleLabel(role: StaffRole): string {
  return ALL_STAFF_ROLES.find(({ value }) => value === role)?.label ?? role;
}
