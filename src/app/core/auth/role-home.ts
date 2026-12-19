import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { type LabKind, StaffStateService } from '../state/staff-state.service';

/**
 * Computes the default landing route path for a staff member's roles and lab kind.
 */
export function defaultRouteForRoles(
  roles: readonly string[] | null | undefined,
  labKind: LabKind | null | undefined,
): string {
  if (!roles || roles.length === 0 || (labKind !== 'own' && labKind !== 'partner')) {
    return '/no-access';
  }
  if (labKind === 'partner') {
    if (roles.includes('lab_admin')) {
      return '/my-lab';
    }
    if (roles.includes('lab_staff')) {
      return '/my-lab/samples';
    }
    if (roles.includes('pathologist')) {
      return '/my-lab/verify';
    }
    return '/no-access';
  }
  if (roles.includes('super_admin')) {
    return '/overview';
  }
  if (roles.includes('booking_dispatch')) {
    return '/bookings';
  }
  if (roles.includes('phlebotomist')) {
    return '/field';
  }
  if (roles.includes('catalog_manager')) {
    return '/catalog';
  }
  if (roles.includes('lab_staff')) {
    return '/lab';
  }
  if (roles.includes('report_approver')) {
    return '/reports';
  }
  if (roles.includes('pathologist')) {
    return '/lab/verify';
  }
  if (roles.includes('finance')) {
    return '/finance/cash-close';
  }
  if (roles.includes('support')) {
    return '/tickets';
  }
  if (roles.includes('marketing')) {
    return '/marketing/campaigns';
  }
  return '/no-access';
}

/**
 * Redirects authenticated staff landing on `/` to their primary role home route.
 */
export const roleHomeRedirectGuard: CanActivateFn = (): UrlTree => {
  const staffState = inject(StaffStateService);
  const router = inject(Router);
  return router.parseUrl(defaultRouteForRoles(staffState.roles(), staffState.lab()?.kind));
};
