import { inject } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivateFn, Router, UrlTree } from '@angular/router';
import { type LabKind, StaffStateService, StaffRole } from '../state/staff-state.service';
import { defaultRouteForRoles } from './role-home';

export const roleGuard: CanActivateFn = (route: ActivatedRouteSnapshot): boolean | UrlTree => {
  const staffState = inject(StaffStateService);
  const router = inject(Router);

  const expectedLabKind = (route.data?.['labKind'] as LabKind | undefined) ?? 'own';
  const isPartner = staffState.isPartnerLab?.() ?? false;
  if (isPartner && expectedLabKind !== 'partner') {
    return router.createUrlTree([defaultRouteForRoles(staffState.roles(), 'partner')]);
  }
  if (!isPartner && expectedLabKind === 'partner') {
    return router.createUrlTree(['/no-access']);
  }

  const explicitRole = route.data?.['explicitRole'] as StaffRole | undefined;
  if (explicitRole && !staffState.hasExplicitRole(explicitRole)) {
    return router.createUrlTree(['/no-access']);
  }

  const requiredRoles = route.data?.['roles'] as StaffRole[] | undefined;
  if (!requiredRoles || requiredRoles.length === 0) {
    return true;
  }

  if (isPartner) {
    const roles = staffState.roles();
    if (requiredRoles.some((r) => roles.includes(r))) {
      return true;
    }
    return router.createUrlTree([defaultRouteForRoles(roles, 'partner')]);
  }

  if (staffState.hasRole(...requiredRoles)) {
    return true;
  }

  return router.createUrlTree(['/no-access']);
};
