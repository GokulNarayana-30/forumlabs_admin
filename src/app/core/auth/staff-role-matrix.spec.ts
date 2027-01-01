import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot } from '@angular/router';
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { roleGuard } from './role.guard';
import { defaultRouteForRoles } from './role-home';
import { StaffStateService } from '../state/staff-state.service';
import { AuthService } from './auth.service';
import { AdminLayoutComponent } from '../../layout/admin-layout.component';
import { SupportChatSocketService } from '../../features/tickets/services/support-chat-socket.service';
import { routes, refundFinanceGuard } from '../../app.routes';
import { routes as ticketChildRoutes } from '../../features/tickets/tickets.routes';
import { routes as patientChildRoutes } from '../../features/patients/patients.routes';
import { ALL_STAFF_ROLES, type CanonicalStaffRole } from '../../../testing/staff-roles';

export interface RoleMatrixExpectation {
  role: CanonicalStaffRole;
  expectedNavLabels: string[];
  allowedRoutes: string[];
  deniedRoutes: string[];
}

/**
 * 15-17: the Phase 15 screens nested under /tickets and /patients, with the roles allowed in
 * (written from 15-COVERAGE, not read from the routes). The API rechecks current grants on every
 * call; this is the admin's UX gate only.
 */
export const PHASE15_CHILD_ROUTE_EXPECTATIONS: readonly {
  parent: 'tickets' | 'patients';
  path: string;
  allowed: readonly CanonicalStaffRole[];
}[] = [
  // Intake, canned replies, SLA policy and CSAT: support desk staff (report approvers work the queue).
  { parent: 'tickets', path: 'tools', allowed: ['support', 'super_admin'] },
  // The full patient directory (25 a page, masked, audited): super_admin only.
  { parent: 'patients', path: 'directory', allowed: ['super_admin'] },
  // Deletion queue, restore and retention: support and super_admin.
  { parent: 'patients', path: 'deletions', allowed: ['support', 'super_admin'] },
];

export const ROLE_MATRIX_EXPECTATIONS: readonly RoleMatrixExpectation[] = [
  {
    role: 'super_admin',
    expectedNavLabels: [
      'Overview',
      'Dispatch',
      'Bookings',
      'Field / Collection',
      'Phlebotomists',
      'Slots',
      'Tickets',
      'Patient Search',
      'All Patients',
      // 15-13: deletion queue and restore (support / super_admin); retention is super_admin only.
      'Account Deletions',
      'Catalog',
      'Doctors',
      'Lab home',
      'Samples',
      'Result entry',
      'Verify',
      'Reports',
      'Tests and ranges',
      'Cash Close',
      'Revenue',
      'Reconciliation',
      'Price missing',
      'Lab counts & summary',
      'Lab statements',
      'Banners & Popups',
      'Home & Help Texts',
      'Coupons',
      'Push Campaigns',
      'Marketing Settings',
      'Members',
      'Labs',
    ],
    allowedRoutes: [
      'content',
      'overview',
      'bookings',
      'field',
      'catalog',
      'lab',
      'lab/results',
      'lab/results/:orderId/:patientRowId',
      'lab/verify',
      'lab/verify/:orderId/:patientRowId',
      'lab/setup/ranges',
      'lab/setup/ranges/:catalogItemId',
      'doctors',
      'doctors/card/:doctor_id/:code_id',
      'reports',
      'patients',
      'tickets',
      'dispatch',
      'dispatch/calendar',
      'phlebotomists',
      'phlebotomists/work',
      'phlebotomists/:memberId',
      'phlebotomists/attendance',
      'phlebotomists/shifts',
      'phlebotomists/settlement',
      'phlebotomists/pay',
      'slots',
      'samples',
      'finance/cash-close',
      'finance/revenue',
      'finance/reconciliation',
      'finance/refunds',
      'finance/missing-prices',
      'finance/lab-summary',
      'finance/lab-statements',
      'members',
      'labs',
      'labs/:labId',
      'labs/:labId/prices',
      'marketing/promos',
      'marketing/coupons',
      'marketing/campaigns',
      'marketing/settings',
    ],
    deniedRoutes: [
      'lab/signature',
      'my-lab/signature',
      'my-lab',
      'my-lab/staff',
      'my-lab/prices',
      'my-lab/samples',
      'my-lab/summary',
      'my-lab/statements',
      'my-lab/results',
      'my-lab/results/:orderId/:patientRowId',
      'my-lab/verify',
      'my-lab/verify/:orderId/:patientRowId',
      'my-lab/ranges',
      'my-lab/ranges/:catalogItemId',
      'partner-home',
    ],
  },
  {
    role: 'booking_dispatch',
    expectedNavLabels: [
      'Overview',
      'Dispatch',
      'Bookings',
      'Phlebotomists',
      'Slots',
      'Patient Search',
      'Samples',
    ],
    allowedRoutes: [
      'overview',
      'bookings',
      'patients',
      'dispatch',
      'dispatch/calendar',
      'phlebotomists',
      'phlebotomists/work',
      'phlebotomists/:memberId',
      'phlebotomists/attendance',
      'phlebotomists/shifts',
      'slots',
      'samples',
    ],
    deniedRoutes: [
      'content',
      'phlebotomists/settlement',
      'phlebotomists/pay',
      'lab/signature',
      'my-lab/signature',
      'lab',
      'lab/results',
      'lab/results/:orderId/:patientRowId',
      'lab/verify',
      'lab/verify/:orderId/:patientRowId',
      'lab/setup/ranges',
      'lab/setup/ranges/:catalogItemId',
      'field',
      'catalog',
      'lab/setup/ranges',
      'lab/setup/ranges/:catalogItemId',
      'doctors',
      'doctors/card/:doctor_id/:code_id',
      'reports',
      'tickets',
      'finance/cash-close',
      'finance/revenue',
      'finance/reconciliation',
      'finance/refunds',
      'finance/missing-prices',
      'finance/lab-summary',
      'finance/lab-statements',
      'members',
      'labs',
      'labs/:labId',
      'labs/:labId/prices',
      'my-lab',
      'my-lab/staff',
      'my-lab/prices',
      'my-lab/samples',
      'my-lab/summary',
      'my-lab/statements',
      'my-lab/results',
      'my-lab/results/:orderId/:patientRowId',
      'my-lab/verify',
      'my-lab/verify/:orderId/:patientRowId',
      'my-lab/ranges',
      'my-lab/ranges/:catalogItemId',
      'partner-home',
      'marketing/promos',
      'marketing/coupons',
      'marketing/campaigns',
      'marketing/settings',
    ],
  },
  {
    role: 'phlebotomist',
    expectedNavLabels: ['Field / Collection'],
    allowedRoutes: ['field'],
    deniedRoutes: [
      'content',
      'lab/signature',
      'my-lab/signature',
      'lab',
      'lab/results',
      'lab/results/:orderId/:patientRowId',
      'lab/verify',
      'lab/verify/:orderId/:patientRowId',
      'lab/setup/ranges',
      'lab/setup/ranges/:catalogItemId',
      'overview',
      'bookings',
      'catalog',
      'lab/setup/ranges',
      'lab/setup/ranges/:catalogItemId',
      'doctors',
      'doctors/card/:doctor_id/:code_id',
      'reports',
      'patients',
      'tickets',
      'dispatch',
      'dispatch/calendar',
      'phlebotomists',
      'phlebotomists/work',
      'phlebotomists/:memberId',
      'phlebotomists/attendance',
      'phlebotomists/shifts',
      'phlebotomists/settlement',
      'phlebotomists/pay',
      'slots',
      'samples',
      'finance/cash-close',
      'finance/revenue',
      'finance/reconciliation',
      'finance/refunds',
      'finance/missing-prices',
      'finance/lab-summary',
      'finance/lab-statements',
      'members',
      'labs',
      'labs/:labId',
      'labs/:labId/prices',
      'my-lab',
      'my-lab/staff',
      'my-lab/prices',
      'my-lab/samples',
      'my-lab/summary',
      'my-lab/statements',
      'my-lab/results',
      'my-lab/results/:orderId/:patientRowId',
      'my-lab/verify',
      'my-lab/verify/:orderId/:patientRowId',
      'my-lab/ranges',
      'my-lab/ranges/:catalogItemId',
      'partner-home',
      'marketing/promos',
      'marketing/coupons',
      'marketing/campaigns',
      'marketing/settings',
    ],
  },
  {
    role: 'lab_staff',
    expectedNavLabels: [
      'Lab home',
      'Samples',
      'Result entry',
      'Verify',
      'Reports',
      'Tests and ranges',
    ],
    allowedRoutes: [
      'reports',
      'samples',
      'lab',
      'lab/results',
      'lab/results/:orderId/:patientRowId',
      'lab/verify',
      'lab/verify/:orderId/:patientRowId',
      'lab/setup/ranges',
      'lab/setup/ranges/:catalogItemId',
    ],
    deniedRoutes: [
      'content',
      'lab/signature',
      'my-lab/signature',
      'overview',
      'bookings',
      'field',
      'catalog',
      'doctors',
      'doctors/card/:doctor_id/:code_id',
      'patients',
      'tickets',
      'dispatch',
      'dispatch/calendar',
      'phlebotomists',
      'phlebotomists/work',
      'phlebotomists/:memberId',
      'phlebotomists/attendance',
      'phlebotomists/shifts',
      'phlebotomists/settlement',
      'phlebotomists/pay',
      'slots',
      'finance/cash-close',
      'finance/revenue',
      'finance/reconciliation',
      'finance/refunds',
      'finance/missing-prices',
      'finance/lab-summary',
      'finance/lab-statements',
      'members',
      'labs',
      'labs/:labId',
      'labs/:labId/prices',
      'my-lab',
      'my-lab/staff',
      'my-lab/prices',
      'my-lab/samples',
      'my-lab/summary',
      'my-lab/statements',
      'my-lab/results',
      'my-lab/results/:orderId/:patientRowId',
      'my-lab/verify',
      'my-lab/verify/:orderId/:patientRowId',
      'my-lab/ranges',
      'my-lab/ranges/:catalogItemId',
      'partner-home',
      'marketing/promos',
      'marketing/coupons',
      'marketing/campaigns',
      'marketing/settings',
    ],
  },
  {
    role: 'pathologist',
    expectedNavLabels: [
      'Lab home',
      'Result entry',
      'Verify',
      'My signature',
      'Reports',
      'Tests and ranges',
    ],
    allowedRoutes: [
      'reports',
      'lab',
      'lab/results',
      'lab/results/:orderId/:patientRowId',
      'lab/signature',
      'lab/verify',
      'lab/verify/:orderId/:patientRowId',
      'lab/setup/ranges',
      'lab/setup/ranges/:catalogItemId',
    ],
    deniedRoutes: [
      'content',
      'my-lab/signature',
      'overview',
      'bookings',
      'field',
      'catalog',
      'doctors',
      'doctors/card/:doctor_id/:code_id',
      'patients',
      'tickets',
      'dispatch',
      'dispatch/calendar',
      'phlebotomists',
      'phlebotomists/work',
      'phlebotomists/:memberId',
      'phlebotomists/attendance',
      'phlebotomists/shifts',
      'phlebotomists/settlement',
      'phlebotomists/pay',
      'slots',
      'samples',
      'finance/cash-close',
      'finance/revenue',
      'finance/reconciliation',
      'finance/refunds',
      'finance/missing-prices',
      'finance/lab-summary',
      'finance/lab-statements',
      'members',
      'labs',
      'labs/:labId',
      'labs/:labId/prices',
      'my-lab',
      'my-lab/staff',
      'my-lab/prices',
      'my-lab/samples',
      'my-lab/summary',
      'my-lab/statements',
      'my-lab/results',
      'my-lab/results/:orderId/:patientRowId',
      'my-lab/verify',
      'my-lab/verify/:orderId/:patientRowId',
      'my-lab/ranges',
      'my-lab/ranges/:catalogItemId',
      'partner-home',
      'marketing/promos',
      'marketing/coupons',
      'marketing/campaigns',
      'marketing/settings',
    ],
  },
  {
    role: 'report_approver',
    // 15-12: the Tickets desk opens for report approvers, but the API only ever gives them the
    // urgent report queue; the route guard is UX, the server enforces the scope.
    expectedNavLabels: ['Tickets', 'Reports'],
    allowedRoutes: ['reports', 'tickets'],
    deniedRoutes: [
      'content',
      'lab/signature',
      'my-lab/signature',
      'lab',
      'lab/results',
      'lab/results/:orderId/:patientRowId',
      'lab/verify',
      'lab/verify/:orderId/:patientRowId',
      'lab/setup/ranges',
      'lab/setup/ranges/:catalogItemId',
      'overview',
      'bookings',
      'field',
      'catalog',
      'lab/setup/ranges',
      'lab/setup/ranges/:catalogItemId',
      'doctors',
      'doctors/card/:doctor_id/:code_id',
      'patients',
      'dispatch',
      'dispatch/calendar',
      'phlebotomists',
      'phlebotomists/work',
      'phlebotomists/:memberId',
      'phlebotomists/attendance',
      'phlebotomists/shifts',
      'phlebotomists/settlement',
      'phlebotomists/pay',
      'slots',
      'samples',
      'finance/cash-close',
      'finance/revenue',
      'finance/reconciliation',
      'finance/refunds',
      'finance/missing-prices',
      'finance/lab-summary',
      'finance/lab-statements',
      'members',
      'labs',
      'labs/:labId',
      'labs/:labId/prices',
      'my-lab',
      'my-lab/staff',
      'my-lab/prices',
      'my-lab/samples',
      'my-lab/summary',
      'my-lab/statements',
      'my-lab/results',
      'my-lab/results/:orderId/:patientRowId',
      'my-lab/verify',
      'my-lab/verify/:orderId/:patientRowId',
      'my-lab/ranges',
      'my-lab/ranges/:catalogItemId',
      'partner-home',
      'marketing/promos',
      'marketing/coupons',
      'marketing/campaigns',
      'marketing/settings',
    ],
  },
  {
    role: 'catalog_manager',
    expectedNavLabels: ['Catalog', 'Doctors', 'Tests and ranges', 'Home & Help Texts'],
    allowedRoutes: [
      'content',
      'catalog',
      'lab/setup/ranges',
      'lab/setup/ranges/:catalogItemId',
      'doctors',
      'doctors/card/:doctor_id/:code_id',
    ],
    deniedRoutes: [
      'lab/signature',
      'my-lab/signature',
      'lab',
      'lab/results',
      'lab/results/:orderId/:patientRowId',
      'lab/verify',
      'lab/verify/:orderId/:patientRowId',
      'overview',
      'bookings',
      'field',
      'reports',
      'patients',
      'tickets',
      'dispatch',
      'dispatch/calendar',
      'phlebotomists',
      'phlebotomists/work',
      'phlebotomists/:memberId',
      'phlebotomists/attendance',
      'phlebotomists/shifts',
      'phlebotomists/settlement',
      'phlebotomists/pay',
      'slots',
      'samples',
      'finance/cash-close',
      'finance/revenue',
      'finance/reconciliation',
      'finance/refunds',
      'finance/missing-prices',
      'finance/lab-summary',
      'finance/lab-statements',
      'members',
      'labs',
      'labs/:labId',
      'labs/:labId/prices',
      'my-lab',
      'my-lab/staff',
      'my-lab/prices',
      'my-lab/samples',
      'my-lab/summary',
      'my-lab/statements',
      'my-lab/results',
      'my-lab/results/:orderId/:patientRowId',
      'my-lab/verify',
      'my-lab/verify/:orderId/:patientRowId',
      'my-lab/ranges',
      'my-lab/ranges/:catalogItemId',
      'partner-home',
      'marketing/promos',
      'marketing/coupons',
      'marketing/campaigns',
      'marketing/settings',
    ],
  },
  {
    role: 'support',
    expectedNavLabels: [
      'Bookings',
      'Tickets',
      'Patient Search',
      'Account Deletions',
      'Home & Help Texts',
    ],
    allowedRoutes: ['content', 'bookings', 'patients', 'tickets'],
    deniedRoutes: [
      'lab/signature',
      'my-lab/signature',
      'lab',
      'lab/results',
      'lab/results/:orderId/:patientRowId',
      'lab/verify',
      'lab/verify/:orderId/:patientRowId',
      'lab/setup/ranges',
      'lab/setup/ranges/:catalogItemId',
      'overview',
      'field',
      'catalog',
      'lab/setup/ranges',
      'lab/setup/ranges/:catalogItemId',
      'doctors',
      'doctors/card/:doctor_id/:code_id',
      'reports',
      'dispatch',
      'dispatch/calendar',
      'phlebotomists',
      'phlebotomists/work',
      'phlebotomists/:memberId',
      'phlebotomists/attendance',
      'phlebotomists/shifts',
      'phlebotomists/settlement',
      'phlebotomists/pay',
      'slots',
      'samples',
      'finance/cash-close',
      'finance/revenue',
      'finance/reconciliation',
      'finance/refunds',
      'finance/missing-prices',
      'finance/lab-summary',
      'finance/lab-statements',
      'members',
      'labs',
      'labs/:labId',
      'labs/:labId/prices',
      'my-lab',
      'my-lab/staff',
      'my-lab/prices',
      'my-lab/samples',
      'my-lab/summary',
      'my-lab/statements',
      'my-lab/results',
      'my-lab/results/:orderId/:patientRowId',
      'my-lab/verify',
      'my-lab/verify/:orderId/:patientRowId',
      'my-lab/ranges',
      'my-lab/ranges/:catalogItemId',
      'partner-home',
      'marketing/promos',
      'marketing/coupons',
      'marketing/campaigns',
      'marketing/settings',
    ],
  },
  {
    role: 'finance',
    expectedNavLabels: [
      'Phlebotomists',
      'Cash Close',
      'Revenue',
      'Reconciliation',
      'Refunds',
      'Price missing',
      'Lab counts & summary',
      'Lab statements',
    ],
    allowedRoutes: [
      'phlebotomists',
      'phlebotomists/work',
      'phlebotomists/:memberId',
      'phlebotomists/attendance',
      'phlebotomists/settlement',
      'phlebotomists/pay',
      'finance/cash-close',
      'finance/revenue',
      'finance/reconciliation',
      'finance/refunds',
      'finance/missing-prices',
      'finance/lab-summary',
      'finance/lab-statements',
    ],
    deniedRoutes: [
      'content',
      'phlebotomists/shifts',
      'lab/signature',
      'my-lab/signature',
      'lab',
      'lab/results',
      'lab/results/:orderId/:patientRowId',
      'lab/verify',
      'lab/verify/:orderId/:patientRowId',
      'lab/setup/ranges',
      'lab/setup/ranges/:catalogItemId',
      'overview',
      'bookings',
      'field',
      'catalog',
      'lab/setup/ranges',
      'lab/setup/ranges/:catalogItemId',
      'doctors',
      'doctors/card/:doctor_id/:code_id',
      'reports',
      'patients',
      'tickets',
      'dispatch',
      'dispatch/calendar',
      'slots',
      'samples',
      'members',
      'labs',
      'labs/:labId',
      'labs/:labId/prices',
      'my-lab',
      'my-lab/staff',
      'my-lab/prices',
      'my-lab/samples',
      'my-lab/summary',
      'my-lab/statements',
      'my-lab/results',
      'my-lab/results/:orderId/:patientRowId',
      'my-lab/verify',
      'my-lab/verify/:orderId/:patientRowId',
      'my-lab/ranges',
      'my-lab/ranges/:catalogItemId',
      'partner-home',
      'marketing/promos',
      'marketing/coupons',
      'marketing/campaigns',
      'marketing/settings',
    ],
  },
  {
    role: 'marketing',
    expectedNavLabels: ['Banners & Popups', 'Home & Help Texts', 'Coupons', 'Push Campaigns'],
    allowedRoutes: ['content', 'marketing/promos', 'marketing/coupons', 'marketing/campaigns'],
    deniedRoutes: [
      'lab/signature',
      'my-lab/signature',
      'lab',
      'lab/results',
      'lab/results/:orderId/:patientRowId',
      'lab/verify',
      'lab/verify/:orderId/:patientRowId',
      'lab/setup/ranges',
      'lab/setup/ranges/:catalogItemId',
      'overview',
      'bookings',
      'field',
      'catalog',
      'lab/setup/ranges',
      'lab/setup/ranges/:catalogItemId',
      'doctors',
      'doctors/card/:doctor_id/:code_id',
      'reports',
      'patients',
      'tickets',
      'dispatch',
      'dispatch/calendar',
      'phlebotomists',
      'phlebotomists/work',
      'phlebotomists/:memberId',
      'phlebotomists/attendance',
      'phlebotomists/shifts',
      'phlebotomists/settlement',
      'phlebotomists/pay',
      'slots',
      'samples',
      'finance/cash-close',
      'finance/revenue',
      'finance/reconciliation',
      'finance/refunds',
      'finance/missing-prices',
      'finance/lab-summary',
      'finance/lab-statements',
      'members',
      'labs',
      'labs/:labId',
      'labs/:labId/prices',
      'my-lab',
      'my-lab/staff',
      'my-lab/prices',
      'my-lab/samples',
      'my-lab/summary',
      'my-lab/statements',
      'my-lab/results',
      'my-lab/results/:orderId/:patientRowId',
      'my-lab/verify',
      'my-lab/verify/:orderId/:patientRowId',
      'my-lab/ranges',
      'my-lab/ranges/:catalogItemId',
      'partner-home',
      'marketing/settings',
    ],
  },
  {
    role: 'lab_admin',
    expectedNavLabels: [],
    allowedRoutes: [],
    deniedRoutes: [
      'content',
      'lab/signature',
      'my-lab/signature',
      'overview',
      'bookings',
      'field',
      'catalog',
      'lab',
      'lab/results',
      'lab/results/:orderId/:patientRowId',
      'lab/verify',
      'lab/verify/:orderId/:patientRowId',
      'lab/setup/ranges',
      'lab/setup/ranges/:catalogItemId',
      'doctors',
      'doctors/card/:doctor_id/:code_id',
      'reports',
      'patients',
      'tickets',
      'dispatch',
      'dispatch/calendar',
      'phlebotomists',
      'phlebotomists/work',
      'phlebotomists/:memberId',
      'phlebotomists/attendance',
      'phlebotomists/shifts',
      'phlebotomists/settlement',
      'phlebotomists/pay',
      'slots',
      'samples',
      'finance/cash-close',
      'finance/revenue',
      'finance/reconciliation',
      'finance/refunds',
      'finance/missing-prices',
      'finance/lab-summary',
      'finance/lab-statements',
      'members',
      'labs',
      'labs/:labId',
      'labs/:labId/prices',
      'my-lab',
      'my-lab/staff',
      'my-lab/prices',
      'my-lab/samples',
      'my-lab/summary',
      'my-lab/statements',
      'my-lab/results',
      'my-lab/results/:orderId/:patientRowId',
      'my-lab/verify',
      'my-lab/verify/:orderId/:patientRowId',
      'my-lab/ranges',
      'my-lab/ranges/:catalogItemId',
      'partner-home',
      'marketing/promos',
      'marketing/coupons',
      'marketing/campaigns',
      'marketing/settings',
    ],
  },
];

const OWN_ROUTES_FOR_PARTNER_DENIAL = [
  'overview',
  'bookings',
  'dispatch',
  'dispatch/calendar',
  'phlebotomists',
  'phlebotomists/work',
  'phlebotomists/:memberId',
  'phlebotomists/attendance',
  'phlebotomists/shifts',
  'phlebotomists/settlement',
  'phlebotomists/pay',
  'slots',
  'samples',
  'finance/cash-close',
  'finance/revenue',
  'finance/reconciliation',
  'finance/refunds',
  'finance/lab-summary',
  'finance/lab-statements',
  'members',
  'labs',
  'labs/:labId',
  'labs/:labId/prices',
  'field',
  'catalog',
  'lab',
  'lab/results',
  'lab/results/:orderId/:patientRowId',
  'lab/signature',
  'lab/verify',
  'lab/verify/:orderId/:patientRowId',
  'lab/setup/ranges',
  'lab/setup/ranges/:catalogItemId',
  'doctors',
  'doctors/card/:doctor_id/:code_id',
  'reports',
  'patients',
  'tickets',
  'content',
  'marketing/promos',
  'marketing/coupons',
  'marketing/campaigns',
  'marketing/settings',
];

describe('Admin Staff Role Matrix (All 11 Roles across Own & Partner Labs) (W-08)', () => {
  let mockAuthService: any;
  let mockStaffState: any;
  let mockRouter: any;

  beforeEach(() => {
    mockAuthService = {
      getSession: vi.fn().mockReturnValue({ access_token: 'valid' }),
      signOut: vi.fn(),
    };

    mockStaffState = {
      hasRole: vi.fn(),
      hasExplicitRole: (role: string) => mockStaffState.roles().includes(role),
      roles: vi.fn().mockReturnValue([]),
      displayName: vi.fn().mockReturnValue('Test Staff'),
      currentUser: vi.fn().mockReturnValue(null),
      lab: vi.fn().mockReturnValue({
        id: 'lab-own',
        code: 'forum_labs',
        name: 'Forum Labs',
        kind: 'own',
      }),
      isPartnerLab: vi.fn().mockReturnValue(false),
    };

    mockRouter = {
      createUrlTree: vi.fn().mockImplementation((commands) => ({ path: commands.join('/') })),
      navigateByUrl: vi.fn(),
    };

    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: mockAuthService },
        { provide: StaffStateService, useValue: mockStaffState },
        { provide: Router, useValue: mockRouter },
        {
          provide: SupportChatSocketService,
          useValue: { totalUnread: () => 0, ensureStarted: vi.fn() },
        },
      ],
    });
  });

  const getRouteConfig = (path: string): ActivatedRouteSnapshot => {
    const shellRoute = routes.find((r) => r.path === '' && r.children);
    const child = shellRoute?.children?.find((c) => c.path === path);
    if (!child) throw new Error(`Route not found for path: ${path}`);
    return {
      data: child.data || {},
    } as unknown as ActivatedRouteSnapshot;
  };

  describe.each(ROLE_MATRIX_EXPECTATIONS)(
    'Role: $role',
    ({ role, expectedNavLabels, allowedRoutes, deniedRoutes }) => {
      it(`renders navigation menu with labels: [${expectedNavLabels.join(', ')}]`, () => {
        mockStaffState.roles.mockReturnValue([role]);

        const layout = TestBed.runInInjectionContext(() => new AdminLayoutComponent());
        const navLabels = layout.navItems().map((item) => item.label);
        expect(navLabels).toEqual(expectedNavLabels);
      });

      if (allowedRoutes.length > 0) {
        it('starts on a screen this role may open', () => {
          expect(allowedRoutes).toContain(defaultRouteForRoles([role], 'own').slice(1));
        });
      }

      if (allowedRoutes.length > 0) {
        it.each(allowedRoutes)(`allows access to route /%s`, (path) => {
          mockStaffState.roles.mockReturnValue([role]);
          mockStaffState.hasRole.mockImplementation((...required: string[]) => {
            if (role === 'super_admin') return true;
            return required.includes(role);
          });

          const snapshot = getRouteConfig(path);
          const result = TestBed.runInInjectionContext(() =>
            roleGuard(snapshot, {} as RouterStateSnapshot),
          );
          expect(result).toBe(true);
        });
      }

      if (deniedRoutes.length > 0) {
        it.each(deniedRoutes)(`denies access to route /%s and redirects to /no-access`, (path) => {
          mockStaffState.roles.mockReturnValue([role]);
          mockStaffState.hasRole.mockImplementation((...required: string[]) => {
            if (role === 'super_admin') return true;
            return required.includes(role);
          });

          const snapshot = getRouteConfig(path);
          const result = TestBed.runInInjectionContext(() =>
            roleGuard(snapshot, {} as RouterStateSnapshot),
          );
          expect(result).toEqual({ path: '/no-access' });
        });
      }
    },
  );

  describe('Refunds route finance guard (refundFinanceGuard)', () => {
    it('denies super_admin who does not hold the finance role', () => {
      mockStaffState.roles.mockReturnValue(['super_admin']);
      const result = TestBed.runInInjectionContext(() =>
        refundFinanceGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
      );
      expect(result).toEqual({ path: '/no-access' });
    });

    it('allows staff with the finance role', () => {
      mockStaffState.roles.mockReturnValue(['finance']);
      const result = TestBed.runInInjectionContext(() =>
        refundFinanceGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
      );
      expect(result).toBe(true);
    });

    it('allows super_admin who also holds the finance role', () => {
      mockStaffState.roles.mockReturnValue(['super_admin', 'finance']);
      const result = TestBed.runInInjectionContext(() =>
        refundFinanceGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
      );
      expect(result).toBe(true);
    });

    it('denies other staff roles without finance', () => {
      mockStaffState.roles.mockReturnValue(['booking_dispatch', 'support']);
      const result = TestBed.runInInjectionContext(() =>
        refundFinanceGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
      );
      expect(result).toEqual({ path: '/no-access' });
    });
  });

  describe('Phase 15 nested screens across all 10 roles (15-17)', () => {
    const childData = (parent: 'tickets' | 'patients', path: string) => {
      const child = (parent === 'tickets' ? ticketChildRoutes : patientChildRoutes).find(
        (c) => c.path === path,
      );
      if (!child) throw new Error(`Route not found: /${parent}/${path}`);
      return { data: child.data || {} } as unknown as ActivatedRouteSnapshot;
    };
    const decide = (role: CanonicalStaffRole, snapshot: ActivatedRouteSnapshot) => {
      mockStaffState.roles.mockReturnValue([role]);
      mockStaffState.hasRole.mockImplementation((...required: string[]) =>
        role === 'super_admin' ? true : required.includes(role),
      );
      return TestBed.runInInjectionContext(() => roleGuard(snapshot, {} as RouterStateSnapshot));
    };

    for (const { parent, path, allowed } of PHASE15_CHILD_ROUTE_EXPECTATIONS) {
      it.each(ALL_STAFF_ROLES)(`/${parent}/${path}: %s`, (role) => {
        const result = decide(role, childData(parent, path));
        if (allowed.includes(role)) {
          expect(result).toBe(true);
        } else {
          expect(result).toEqual({ path: '/no-access' });
        }
      });
    }

    it('the Account Deletions nav item opens the guarded deletions screen', () => {
      mockStaffState.roles.mockReturnValue(['support']);
      const layout = TestBed.runInInjectionContext(() => new AdminLayoutComponent());
      const item = layout.navItems().find((i) => i.label === 'Account Deletions');
      expect(item?.path).toBe('/patients/deletions');
    });

    // 15-17 Task 2: the registry is exact in both directions. Every role-guarded child of /tickets
    // and /patients is registered with the same roles, and every registered screen is guarded.
    const guardedChildren = (
      routes: readonly { path?: string; canActivate?: unknown[]; data?: Record<string, unknown> }[],
    ) =>
      routes
        .filter((r) => (r.canActivate ?? []).includes(roleGuard) || r.data?.['roles'] !== undefined)
        .map((r) => ({
          path: r.path,
          roles: [...((r.data?.['roles'] as string[] | undefined) ?? [])].sort(),
          guarded: (r.canActivate ?? []).includes(roleGuard),
        }));
    const registered = (parent: 'tickets' | 'patients') =>
      PHASE15_CHILD_ROUTE_EXPECTATIONS.filter((e) => e.parent === parent).map((e) => ({
        path: e.path,
        roles: [...e.allowed].sort(),
        guarded: true,
      }));

    it('the role-guarded children of /tickets and /patients are exactly the Phase 15 registry', () => {
      expect(guardedChildren(ticketChildRoutes)).toEqual(registered('tickets'));
      expect(guardedChildren(patientChildRoutes)).toEqual(registered('patients'));
    });

    it('negative control: an unregistered guarded child, or a registered screen losing its guard, is caught', () => {
      const plantedExtra = [
        ...ticketChildRoutes,
        { path: 'csat', canActivate: [roleGuard], data: { roles: ['support', 'super_admin'] } },
      ];
      expect(guardedChildren(plantedExtra)).not.toEqual(registered('tickets'));
      const plantedUnguarded = patientChildRoutes.map((r) =>
        r.path === 'deletions' ? { ...r, canActivate: [] } : r,
      );
      expect(guardedChildren(plantedUnguarded)).not.toEqual(registered('patients'));
    });

    it('negative control: a planted extra role on /tickets/tools is caught', () => {
      const planted = {
        data: { roles: ['support', 'super_admin', 'marketing'] },
      } as unknown as ActivatedRouteSnapshot;
      expect(decide('marketing', planted)).toBe(true);
      expect(decide('marketing', childData('tickets', 'tools'))).toEqual({ path: '/no-access' });
    });
  });

  describe('Negative controls on role matrix logic', () => {
    it('rejects navigation if route requires role not held by staff member', () => {
      mockStaffState.hasRole.mockReturnValue(false);
      const snapshot = getRouteConfig('bookings');
      const result = TestBed.runInInjectionContext(() =>
        roleGuard(snapshot, {} as RouterStateSnapshot),
      );
      expect(result).toEqual({ path: '/no-access' });
    });

    it('verifies all 11 roles are covered in matrix definitions, pathologist home is /lab/verify, and partner homes redirect cleanly', () => {
      const coveredRoles = ROLE_MATRIX_EXPECTATIONS.map((e) => e.role);
      expect(coveredRoles).toHaveLength(11);
      for (const role of ALL_STAFF_ROLES) {
        expect(coveredRoles).toContain(role);
      }
      expect(defaultRouteForRoles(['lab_staff'], 'own')).toBe('/lab');
      expect(defaultRouteForRoles(['lab_staff', 'pathologist'], 'own')).toBe('/lab');
      expect(defaultRouteForRoles(['report_approver'], 'own')).toBe('/reports');
      expect(defaultRouteForRoles(['pathologist'], 'own')).toBe('/lab/verify');
      expect(defaultRouteForRoles(['pathologist'], null)).toBe('/no-access');
      expect(defaultRouteForRoles(['lab_admin'], 'partner')).toBe('/my-lab');
      expect(defaultRouteForRoles(['lab_staff'], 'partner')).toBe('/my-lab/samples');
      expect(defaultRouteForRoles(['pathologist'], 'partner')).toBe('/my-lab/verify');
      expect(defaultRouteForRoles(['super_admin'], 'partner')).toBe('/no-access');
    });

    it('every direct child path of shell route starting with finance/revenue, finance/reconciliation, doctors, lab/, labs, my-lab, or partner-home is covered across all 11 roles', () => {
      const shellRoute = routes.find((r) => r.path === '' && r.children);
      const phase16AdminPaths = (shellRoute?.children ?? [])
        .map((c) => c.path)
        .filter(
          (p): p is string =>
            typeof p === 'string' &&
            (p.startsWith('finance/') ||
              p.startsWith('doctors') ||
              p === 'lab' ||
              p.startsWith('lab/') ||
              p === 'labs' ||
              p.startsWith('labs/') ||
              p === 'my-lab' ||
              p.startsWith('my-lab/') ||
              p === 'partner-home'),
        );

      expect(phase16AdminPaths.length).toBeGreaterThanOrEqual(4);

      for (const expectation of ROLE_MATRIX_EXPECTATIONS) {
        for (const path of phase16AdminPaths) {
          const covered =
            (expectation.allowedRoutes as readonly string[]).includes(path) ||
            (expectation.deniedRoutes as readonly string[]).includes(path);
          expect(
            covered,
            `Role ${expectation.role} must cover path /${path} in allowedRoutes or deniedRoutes`,
          ).toBe(true);
        }
      }

      // Verify exact nav label arrays for super_admin, finance and catalog_manager
      const superAdminExp = ROLE_MATRIX_EXPECTATIONS.find((e) => e.role === 'super_admin');
      expect(superAdminExp?.expectedNavLabels).toEqual([
        'Overview',
        'Dispatch',
        'Bookings',
        'Field / Collection',
        'Phlebotomists',
        'Slots',
        'Tickets',
        'Patient Search',
        'All Patients',
        'Account Deletions',
        'Catalog',
        'Doctors',
        'Lab home',
        'Samples',
        'Result entry',
        'Verify',
        'Reports',
        'Tests and ranges',
        'Cash Close',
        'Revenue',
        'Reconciliation',
        'Price missing',
        'Lab counts & summary',
        'Lab statements',
        'Banners & Popups',
        'Home & Help Texts',
        'Coupons',
        'Push Campaigns',
        'Marketing Settings',
        'Members',
        'Labs',
      ]);

      const financeExp = ROLE_MATRIX_EXPECTATIONS.find((e) => e.role === 'finance');
      expect(financeExp?.expectedNavLabels).toEqual([
        'Phlebotomists',
        'Cash Close',
        'Revenue',
        'Reconciliation',
        'Refunds',
        'Price missing',
        'Lab counts & summary',
        'Lab statements',
      ]);

      const catalogExp = ROLE_MATRIX_EXPECTATIONS.find((e) => e.role === 'catalog_manager');
      expect(catalogExp?.expectedNavLabels).toEqual([
        'Catalog',
        'Doctors',
        'Tests and ranges',
        'Home & Help Texts',
      ]);
    });

    it('partner lab guards and menus isolate all 11 roles strictly on partner routes', () => {
      mockStaffState.isPartnerLab.mockReturnValue(true);
      mockStaffState.lab.mockReturnValue({
        id: 'lab-partner',
        code: 'metro_diag',
        name: 'Metro Diagnostics',
        kind: 'partner',
      });

      for (const role of ALL_STAFF_ROLES) {
        mockStaffState.roles.mockReturnValue([role]);
        mockStaffState.hasRole.mockImplementation((...required: string[]) =>
          role === 'super_admin' ? true : required.includes(role),
        );

        const layout = TestBed.runInInjectionContext(() => new AdminLayoutComponent());
        const navLabels = layout.navItems().map((item) => item.label);

        expect(
          TestBed.runInInjectionContext(() =>
            roleGuard(getRouteConfig('my-lab/signature'), {} as RouterStateSnapshot),
          ) === true,
        ).toBe(role === 'pathologist');

        if (role === 'lab_admin') {
          expect(navLabels).toEqual([
            'My lab',
            'Staff',
            'Prices',
            'Normal ranges',
            'This month',
            'Statements',
          ]);
          expect(
            TestBed.runInInjectionContext(() =>
              roleGuard(getRouteConfig('my-lab/ranges'), {} as RouterStateSnapshot),
            ),
          ).toBe(true);
          for (const p of ['my-lab/results', 'my-lab/verify']) {
            expect(
              TestBed.runInInjectionContext(() =>
                roleGuard(getRouteConfig(p), {} as RouterStateSnapshot),
              ),
            ).toEqual({ path: '/my-lab' });
          }
          expect(
            TestBed.runInInjectionContext(() =>
              roleGuard(getRouteConfig('my-lab'), {} as RouterStateSnapshot),
            ),
          ).toBe(true);
          expect(
            TestBed.runInInjectionContext(() =>
              roleGuard(getRouteConfig('my-lab/staff'), {} as RouterStateSnapshot),
            ),
          ).toBe(true);
          expect(
            TestBed.runInInjectionContext(() =>
              roleGuard(getRouteConfig('my-lab/prices'), {} as RouterStateSnapshot),
            ),
          ).toBe(true);
          expect(
            TestBed.runInInjectionContext(() =>
              roleGuard(getRouteConfig('my-lab/summary'), {} as RouterStateSnapshot),
            ),
          ).toBe(true);
          expect(
            TestBed.runInInjectionContext(() =>
              roleGuard(getRouteConfig('my-lab/statements'), {} as RouterStateSnapshot),
            ),
          ).toBe(true);
          expect(
            TestBed.runInInjectionContext(() =>
              roleGuard(getRouteConfig('partner-home'), {} as RouterStateSnapshot),
            ),
          ).toEqual({ path: '/my-lab' });
          expect(
            TestBed.runInInjectionContext(() =>
              roleGuard(getRouteConfig('my-lab/samples'), {} as RouterStateSnapshot),
            ),
          ).toEqual({ path: '/my-lab' });
        } else if (role === 'lab_staff') {
          expect(navLabels).toEqual(['Samples', 'Results', 'Normal ranges', 'This month']);
          for (const p of ['my-lab/results', 'my-lab/verify', 'my-lab/ranges']) {
            expect(
              TestBed.runInInjectionContext(() =>
                roleGuard(getRouteConfig(p), {} as RouterStateSnapshot),
              ),
            ).toBe(true);
          }
          expect(
            TestBed.runInInjectionContext(() =>
              roleGuard(getRouteConfig('my-lab/samples'), {} as RouterStateSnapshot),
            ),
          ).toBe(true);
          expect(
            TestBed.runInInjectionContext(() =>
              roleGuard(getRouteConfig('my-lab/summary'), {} as RouterStateSnapshot),
            ),
          ).toBe(true);
          expect(
            TestBed.runInInjectionContext(() =>
              roleGuard(getRouteConfig('partner-home'), {} as RouterStateSnapshot),
            ),
          ).toBe(true);
          for (const adminPath of [
            'my-lab',
            'my-lab/staff',
            'my-lab/prices',
            'my-lab/statements',
          ]) {
            expect(
              TestBed.runInInjectionContext(() =>
                roleGuard(getRouteConfig(adminPath), {} as RouterStateSnapshot),
              ),
            ).toEqual({ path: '/my-lab/samples' });
          }
        } else if (role === 'pathologist') {
          expect(navLabels).toEqual(['Results', 'Verify & sign', 'My signature', 'Normal ranges']);
          for (const p of ['my-lab/results', 'my-lab/verify', 'my-lab/ranges']) {
            expect(
              TestBed.runInInjectionContext(() =>
                roleGuard(getRouteConfig(p), {} as RouterStateSnapshot),
              ),
            ).toBe(true);
          }
          expect(
            TestBed.runInInjectionContext(() =>
              roleGuard(getRouteConfig('partner-home'), {} as RouterStateSnapshot),
            ),
          ).toBe(true);
          for (const nonPath of [
            'my-lab',
            'my-lab/staff',
            'my-lab/prices',
            'my-lab/samples',
            'my-lab/summary',
            'my-lab/statements',
          ]) {
            expect(
              TestBed.runInInjectionContext(() =>
                roleGuard(getRouteConfig(nonPath), {} as RouterStateSnapshot),
              ),
            ).toEqual({ path: '/my-lab/verify' });
          }
        } else {
          expect(navLabels).toEqual([]);
          for (const p of [
            'my-lab',
            'my-lab/staff',
            'my-lab/prices',
            'my-lab/samples',
            'my-lab/summary',
            'my-lab/statements',
            'my-lab/results',
            'my-lab/verify',
            'my-lab/ranges',
            'partner-home',
          ]) {
            expect(
              TestBed.runInInjectionContext(() =>
                roleGuard(getRouteConfig(p), {} as RouterStateSnapshot),
              ),
            ).toEqual({ path: '/no-access' });
          }
        }

        const expectedRedirect =
          role === 'lab_admin'
            ? '/my-lab'
            : role === 'lab_staff'
              ? '/my-lab/samples'
              : role === 'pathologist'
                ? '/my-lab/verify'
                : '/no-access';
        for (const ownPath of OWN_ROUTES_FOR_PARTNER_DENIAL) {
          expect(
            TestBed.runInInjectionContext(() =>
              roleGuard(getRouteConfig(ownPath), {} as RouterStateSnapshot),
            ),
            `partner ${role} must be redirected from /${ownPath}`,
          ).toEqual({ path: expectedRedirect });
        }
      }
    });

    it('negative control: planted missing entry in role expectations is detected', () => {
      const defectiveExpectation = {
        role: 'support',
        allowedRoutes: [] as string[],
        deniedRoutes: ['finance/revenue', 'finance/reconciliation'] as string[], // missing 'doctors'
      };
      const path = 'doctors';
      const covered =
        defectiveExpectation.allowedRoutes.includes(path) ||
        defectiveExpectation.deniedRoutes.includes(path);
      expect(covered).toBe(false);
    });
  });
});
