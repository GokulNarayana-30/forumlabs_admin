import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { roleGuard } from '../../core/auth/role.guard';
import { StaffStateService } from '../../core/state/staff-state.service';
import { unsavedRangesGuard } from '../lab/guards/unsaved-ranges.guard';
import { HELP_ROLES, HOME_ROLES } from './content-page.component';

/** The menu has one entry for everybody: each person starts on the first tab that is theirs. */
const firstTabGuard: CanActivateFn = () =>
  inject(Router).parseUrl(
    inject(StaffStateService).hasRole(...HOME_ROLES) ? '/content/home' : '/content/help',
  );

export const routes: Routes = [
  { path: '', pathMatch: 'full', canActivate: [firstTabGuard], children: [] },
  {
    path: 'home',
    canActivate: [roleGuard],
    canDeactivate: [unsavedRangesGuard],
    data: { roles: HOME_ROLES },
    loadComponent: () => import('./home-lists.component').then((m) => m.HomeListsComponent),
  },
  {
    path: 'help',
    canActivate: [roleGuard],
    canDeactivate: [unsavedRangesGuard],
    data: { roles: HELP_ROLES },
    loadComponent: () => import('./help-texts.component').then((m) => m.HelpTextsComponent),
  },
  {
    path: 'guides',
    canActivate: [roleGuard],
    canDeactivate: [unsavedRangesGuard],
    data: { roles: HELP_ROLES },
    loadComponent: () => import('./prep-guides.component').then((m) => m.PrepGuidesComponent),
  },
];
