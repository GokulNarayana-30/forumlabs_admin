import { inject } from '@angular/core';
import { CanActivateFn, Router, UrlTree } from '@angular/router';
import { StaffStateService } from '../state/staff-state.service';

/**
 * Computes the default landing route path for a staff member's roles.
 */
export function defaultRouteForRoles(roles: readonly string[] | null | undefined): string {
  if (!roles || roles.length === 0) {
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
  if (roles.includes('lab_staff') || roles.includes('report_approver')) {
    return '/reports';
  }
  if (roles.includes('finance')) {
    return '/finance/cash-close';
  }
  if (roles.includes('support')) {
    return '/tickets';
  }
  return '/no-access';
}

/**
 * Redirects authenticated staff landing on `/` to their primary role home route.
 */
export const roleHomeRedirectGuard: CanActivateFn = (): UrlTree => {
  const staffState = inject(StaffStateService);
  const router = inject(Router);
  return router.parseUrl(defaultRouteForRoles(staffState.roles()));
};
