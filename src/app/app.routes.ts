import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { authGuard } from './core/auth/auth.guard';
import { roleGuard } from './core/auth/role.guard';
import { roleHomeRedirectGuard } from './core/auth/role-home';
import { unsavedRangesGuard } from './features/lab/guards/unsaved-ranges.guard';
import { OverviewComponent } from './features/overview/overview.component';
import { StaffStateService } from './core/state/staff-state.service';

export const refundFinanceGuard: CanActivateFn = () => {
  const staffState = inject(StaffStateService);
  const router = inject(Router);
  if (staffState.roles().includes('finance')) {
    return true;
  }
  return router.createUrlTree(['/no-access']);
};

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./features/auth/login.component').then((m) => m.LoginComponent),
  },
  {
    path: 'no-access',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/auth/no-access.component').then((m) => m.NoAccessComponent),
  },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./layout/admin-layout.component').then((m) => m.AdminLayoutComponent),
    children: [
      {
        path: '',
        canActivate: [roleHomeRedirectGuard],
        children: [],
      },
      {
        path: 'overview',
        canActivate: [roleGuard],
        data: { roles: ['booking_dispatch', 'super_admin'] },
        component: OverviewComponent,
      },
      {
        path: 'bookings',
        canActivate: [roleGuard],
        data: { roles: ['booking_dispatch', 'support', 'super_admin'] },
        loadChildren: () => import('./features/bookings/bookings.routes').then((m) => m.routes),
      },
      {
        path: 'dispatch',
        canActivate: [roleGuard],
        data: { roles: ['booking_dispatch'] },
        loadComponent: () =>
          import('./features/dispatch/dispatch-today.component').then(
            (m) => m.DispatchTodayComponent,
          ),
      },
      {
        path: 'dispatch/calendar',
        canActivate: [roleGuard],
        data: { roles: ['booking_dispatch'] },
        loadComponent: () =>
          import('./features/dispatch/dispatch-calendar.component').then(
            (m) => m.DispatchCalendarComponent,
          ),
      },
      {
        path: 'phlebotomists',
        canActivate: [roleGuard],
        data: { roles: ['booking_dispatch', 'finance'] },
        loadComponent: () =>
          import('./features/phlebotomists/phlebotomist-list.component').then(
            (m) => m.PhlebotomistListComponent,
          ),
      },
      {
        path: 'phlebotomists/work',
        canActivate: [roleGuard],
        data: { roles: ['booking_dispatch', 'finance'] },
        loadComponent: () =>
          import('./features/phlebotomists/phlebotomist-work.component').then(
            (m) => m.PhlebotomistWorkComponent,
          ),
      },
      {
        path: 'phlebotomists/attendance',
        canActivate: [roleGuard],
        data: { roles: ['booking_dispatch', 'finance'] },
        loadComponent: () =>
          import('./features/phlebotomists/phlebotomist-attendance.component').then(
            (m) => m.PhlebotomistAttendanceComponent,
          ),
      },
      {
        path: 'phlebotomists/shifts',
        canActivate: [roleGuard],
        data: { roles: ['booking_dispatch'] },
        loadComponent: () =>
          import('./features/phlebotomists/phlebotomist-shifts.component').then(
            (m) => m.PhlebotomistShiftsComponent,
          ),
      },
      {
        path: 'phlebotomists/settlement',
        canActivate: [roleGuard],
        data: { roles: ['finance'] },
        loadComponent: () =>
          import('./features/phlebotomists/phlebotomist-settlement.component').then(
            (m) => m.PhlebotomistSettlementComponent,
          ),
      },
      {
        path: 'phlebotomists/pay',
        canActivate: [roleGuard],
        data: { roles: ['finance'] },
        loadComponent: () =>
          import('./features/phlebotomists/phlebotomist-pay.component').then(
            (m) => m.PhlebotomistPayComponent,
          ),
      },
      {
        // After the pages above, which would be read as a person otherwise.
        path: 'phlebotomists/:memberId',
        canActivate: [roleGuard],
        data: { roles: ['booking_dispatch', 'finance'] },
        loadComponent: () =>
          import('./features/phlebotomists/phlebotomist-person.component').then(
            (m) => m.PhlebotomistPersonComponent,
          ),
      },
      {
        path: 'slots',
        canActivate: [roleGuard],
        data: { roles: ['booking_dispatch'] },
        loadComponent: () =>
          import('./features/slots/slots-calendar.component').then((m) => m.SlotsCalendarComponent),
      },
      {
        path: 'samples',
        canActivate: [roleGuard],
        data: { roles: ['lab_staff', 'booking_dispatch'] },
        loadComponent: () =>
          import('./features/samples/lab-receipt.component').then((m) => m.LabReceiptComponent),
      },
      {
        path: 'finance/cash-close',
        canActivate: [roleGuard],
        data: { roles: ['finance'] },
        loadComponent: () =>
          import('./features/finance/cash-close-daily.component').then(
            (m) => m.CashCloseDailyComponent,
          ),
      },
      {
        path: 'finance/revenue',
        canActivate: [roleGuard],
        data: { roles: ['finance'] },
        loadComponent: () =>
          import('./features/finance/revenue/revenue-page.component').then(
            (m) => m.RevenuePageComponent,
          ),
      },
      {
        path: 'finance/reconciliation',
        canActivate: [roleGuard],
        data: { roles: ['finance'] },
        loadComponent: () =>
          import('./features/finance/revenue/reconciliation-page.component').then(
            (m) => m.ReconciliationPageComponent,
          ),
      },
      {
        path: 'finance/refunds',
        canActivate: [roleGuard, refundFinanceGuard],
        data: { roles: ['finance'] },
        loadComponent: () =>
          import('./features/finance/refunds-list.component').then((m) => m.RefundsListComponent),
      },
      {
        path: 'finance/missing-prices',
        canActivate: [roleGuard],
        data: { roles: ['finance', 'super_admin'], labKind: 'own' },
        loadComponent: () =>
          import('./features/labs/pages/missing-prices.component').then(
            (m) => m.MissingPricesComponent,
          ),
      },
      {
        path: 'finance/lab-summary',
        canActivate: [roleGuard],
        data: { roles: ['finance', 'super_admin'], labKind: 'own' },
        loadComponent: () =>
          import('./features/labs/pages/lab-monthly-summary.component').then(
            (m) => m.LabMonthlySummaryComponent,
          ),
      },
      {
        path: 'finance/lab-statements',
        canActivate: [roleGuard],
        data: { roles: ['finance', 'super_admin'], labKind: 'own' },
        loadComponent: () =>
          import('./features/labs/pages/lab-statements.component').then(
            (m) => m.LabStatementsComponent,
          ),
      },
      {
        path: 'members',
        canActivate: [roleGuard],
        data: { roles: ['super_admin'] },
        loadComponent: () =>
          import('./features/members/members-list.component').then((m) => m.MembersListComponent),
      },
      {
        path: 'labs',
        canActivate: [roleGuard],
        data: { roles: ['super_admin'], labKind: 'own' },
        loadComponent: () =>
          import('./features/labs/pages/labs-list.component').then((m) => m.LabsListComponent),
      },
      {
        path: 'labs/:labId',
        canActivate: [roleGuard],
        data: { roles: ['super_admin'], labKind: 'own' },
        loadComponent: () =>
          import('./features/labs/pages/lab-detail.component').then((m) => m.LabDetailComponent),
      },
      {
        path: 'labs/:labId/prices',
        canActivate: [roleGuard],
        data: { roles: ['super_admin'], labKind: 'own' },
        loadComponent: () =>
          import('./features/labs/pages/lab-prices.component').then((m) => m.LabPricesComponent),
      },
      {
        path: 'my-lab',
        canActivate: [roleGuard],
        data: { roles: ['lab_admin'], labKind: 'partner' },
        loadComponent: () =>
          import('./features/labs/pages/my-lab.component').then((m) => m.MyLabComponent),
      },
      {
        path: 'my-lab/staff',
        canActivate: [roleGuard],
        data: { roles: ['lab_admin'], labKind: 'partner' },
        loadComponent: () =>
          import('./features/labs/pages/my-lab-staff.component').then((m) => m.MyLabStaffComponent),
      },
      {
        path: 'my-lab/prices',
        canActivate: [roleGuard],
        data: { roles: ['lab_admin'], labKind: 'partner' },
        loadComponent: () =>
          import('./features/labs/pages/my-lab-prices.component').then(
            (m) => m.MyLabPricesComponent,
          ),
      },
      {
        path: 'my-lab/samples',
        canActivate: [roleGuard],
        data: { roles: ['lab_staff'], labKind: 'partner' },
        loadComponent: () =>
          import('./features/labs/pages/partner-samples.component').then(
            (m) => m.PartnerSamplesComponent,
          ),
      },
      {
        path: 'my-lab/results',
        canActivate: [roleGuard],
        data: { roles: ['lab_staff', 'pathologist'], labKind: 'partner' },
        loadComponent: () =>
          import('./features/lab/pages/lab-results-queue.component').then(
            (m) => m.LabResultsQueueComponent,
          ),
      },
      {
        path: 'my-lab/results/:orderId/:patientRowId',
        canActivate: [roleGuard],
        canDeactivate: [unsavedRangesGuard],
        data: { roles: ['lab_staff', 'pathologist'], labKind: 'partner' },
        loadComponent: () =>
          import('./features/lab/pages/lab-result-entry.component').then(
            (m) => m.LabResultEntryComponent,
          ),
      },
      {
        path: 'my-lab/signature',
        canActivate: [roleGuard],
        data: { roles: ['pathologist'], explicitRole: 'pathologist', labKind: 'partner' },
        loadComponent: () =>
          import('./features/lab/pages/my-signature.component').then((m) => m.MySignatureComponent),
      },
      {
        path: 'my-lab/verify',
        canActivate: [roleGuard],
        data: { roles: ['pathologist', 'lab_staff'], labKind: 'partner' },
        loadComponent: () =>
          import('./features/lab/pages/lab-verify-queue.component').then(
            (m) => m.LabVerifyQueueComponent,
          ),
      },
      {
        path: 'my-lab/verify/:orderId/:patientRowId',
        canActivate: [roleGuard],
        canDeactivate: [unsavedRangesGuard],
        data: { roles: ['pathologist', 'lab_staff'], labKind: 'partner' },
        loadComponent: () =>
          import('./features/lab/pages/lab-verify-detail.component').then(
            (m) => m.LabVerifyDetailComponent,
          ),
      },
      {
        path: 'my-lab/ranges',
        canActivate: [roleGuard],
        data: { roles: ['lab_admin', 'lab_staff', 'pathologist'], labKind: 'partner' },
        loadComponent: () =>
          import('./features/lab/pages/lab-test-setup-list.component').then(
            (m) => m.LabTestSetupListComponent,
          ),
      },
      {
        path: 'my-lab/ranges/:catalogItemId',
        canActivate: [roleGuard],
        canDeactivate: [unsavedRangesGuard],
        data: { roles: ['lab_admin', 'lab_staff', 'pathologist'], labKind: 'partner' },
        loadComponent: () =>
          import('./features/lab/pages/lab-range-editor.component').then(
            (m) => m.LabRangeEditorComponent,
          ),
      },
      {
        path: 'my-lab/summary',
        canActivate: [roleGuard],
        data: { roles: ['lab_admin', 'lab_staff'], labKind: 'partner' },
        loadComponent: () =>
          import('./features/labs/pages/lab-monthly-summary.component').then(
            (m) => m.LabMonthlySummaryComponent,
          ),
      },
      {
        path: 'my-lab/statements',
        canActivate: [roleGuard],
        data: { roles: ['lab_admin'], labKind: 'partner' },
        loadComponent: () =>
          import('./features/labs/pages/lab-statements.component').then(
            (m) => m.LabStatementsComponent,
          ),
      },
      {
        path: 'partner-home',
        canActivate: [roleGuard],
        data: { roles: ['lab_staff', 'pathologist'], labKind: 'partner' },
        loadComponent: () =>
          import('./features/labs/pages/partner-home.component').then(
            (m) => m.PartnerHomeComponent,
          ),
      },
      {
        path: 'field',
        canActivate: [roleGuard],
        data: { roles: ['phlebotomist', 'super_admin'] },
        loadChildren: () => import('./features/field/field.routes').then((m) => m.routes),
      },
      {
        path: 'catalog',
        canActivate: [roleGuard],
        data: { roles: ['catalog_manager', 'super_admin'] },
        loadChildren: () => import('./features/catalog/catalog.routes').then((m) => m.routes),
      },
      {
        path: 'lab',
        canActivate: [roleGuard],
        data: { roles: ['lab_staff', 'pathologist'] },
        loadComponent: () =>
          import('./features/lab/pages/lab-home.component').then((m) => m.LabHomeComponent),
      },
      {
        path: 'lab/results',
        canActivate: [roleGuard],
        data: { roles: ['lab_staff', 'pathologist'] },
        loadComponent: () =>
          import('./features/lab/pages/lab-results-queue.component').then(
            (m) => m.LabResultsQueueComponent,
          ),
      },
      {
        path: 'lab/results/:orderId/:patientRowId',
        canActivate: [roleGuard],
        canDeactivate: [unsavedRangesGuard],
        data: { roles: ['lab_staff', 'pathologist'] },
        loadComponent: () =>
          import('./features/lab/pages/lab-result-entry.component').then(
            (m) => m.LabResultEntryComponent,
          ),
      },
      {
        path: 'lab/signature',
        canActivate: [roleGuard],
        data: { roles: ['pathologist'], explicitRole: 'pathologist' },
        loadComponent: () =>
          import('./features/lab/pages/my-signature.component').then((m) => m.MySignatureComponent),
      },
      {
        path: 'lab/verify',
        canActivate: [roleGuard],
        data: { roles: ['pathologist', 'lab_staff'] },
        loadComponent: () =>
          import('./features/lab/pages/lab-verify-queue.component').then(
            (m) => m.LabVerifyQueueComponent,
          ),
      },
      {
        path: 'lab/verify/:orderId/:patientRowId',
        canActivate: [roleGuard],
        canDeactivate: [unsavedRangesGuard],
        data: { roles: ['pathologist', 'lab_staff'] },
        loadComponent: () =>
          import('./features/lab/pages/lab-verify-detail.component').then(
            (m) => m.LabVerifyDetailComponent,
          ),
      },
      {
        path: 'lab/setup/ranges',
        canActivate: [roleGuard],
        data: { roles: ['pathologist', 'catalog_manager', 'lab_staff'] },
        loadComponent: () =>
          import('./features/lab/pages/lab-test-setup-list.component').then(
            (m) => m.LabTestSetupListComponent,
          ),
      },
      {
        path: 'lab/setup/ranges/:catalogItemId',
        canActivate: [roleGuard],
        canDeactivate: [unsavedRangesGuard],
        data: { roles: ['pathologist', 'catalog_manager', 'lab_staff'] },
        loadComponent: () =>
          import('./features/lab/pages/lab-range-editor.component').then(
            (m) => m.LabRangeEditorComponent,
          ),
      },
      {
        path: 'doctors',
        canActivate: [roleGuard],
        data: { roles: ['catalog_manager'] },
        loadComponent: () =>
          import('./features/doctors/doctors-page.component').then((m) => m.DoctorsPageComponent),
      },
      {
        path: 'doctors/card/:doctor_id/:code_id',
        canActivate: [roleGuard],
        data: { roles: ['catalog_manager'] },
        loadComponent: () =>
          import('./features/doctors/opd-card.component').then((m) => m.OpdCardComponent),
      },
      {
        path: 'reports',
        canActivate: [roleGuard],
        data: { roles: ['lab_staff', 'report_approver', 'pathologist', 'super_admin'] },
        loadChildren: () => import('./features/reports/reports.routes').then((m) => m.routes),
      },
      {
        path: 'patients',
        canActivate: [roleGuard],
        data: { roles: ['support', 'booking_dispatch', 'super_admin'] },
        loadChildren: () => import('./features/patients/patients.routes').then((m) => m.routes),
      },
      {
        path: 'tickets',
        canActivate: [roleGuard],
        data: { roles: ['support', 'report_approver', 'super_admin'] },
        loadChildren: () => import('./features/tickets/tickets.routes').then((m) => m.routes),
      },
      {
        path: 'marketing/promos',
        canActivate: [roleGuard],
        data: { roles: ['marketing', 'super_admin'] },
        loadChildren: () =>
          import('./features/marketing/promos/promos.routes').then((m) => m.routes),
      },
      {
        path: 'marketing/coupons',
        canActivate: [roleGuard],
        data: { roles: ['marketing', 'super_admin'] },
        loadChildren: () =>
          import('./features/marketing/coupons/coupons.routes').then((m) => m.routes),
      },
      {
        path: 'marketing/campaigns',
        canActivate: [roleGuard],
        data: { roles: ['marketing', 'super_admin'] },
        loadChildren: () =>
          import('./features/marketing/campaigns/campaigns.routes').then((m) => m.routes),
      },
      {
        path: 'content',
        canActivate: [roleGuard],
        data: { roles: ['marketing', 'catalog_manager', 'support', 'super_admin'] },
        loadChildren: () => import('./features/content/content.routes').then((m) => m.routes),
      },
      {
        path: 'marketing/settings',
        canActivate: [roleGuard],
        data: { roles: ['super_admin'] },
        loadComponent: () =>
          import('./features/marketing/settings/marketing-settings.component').then(
            (m) => m.MarketingSettingsComponent,
          ),
      },
    ],
  },
  {
    path: '**',
    redirectTo: 'login',
  },
];
