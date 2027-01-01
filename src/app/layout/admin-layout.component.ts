import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { StaffStateService, StaffRole } from '../core/state/staff-state.service';
import { AuthService } from '../core/auth/auth.service';
import { formatRoleLabel, formatUserInitials } from '../core/auth/role-labels';
import { SupportChatSocketService } from '../features/tickets/services/support-chat-socket.service';

export type NavGroup =
  'Operations' | 'Lab' | 'Lab setup' | 'Finance' | 'Marketing' | 'Administration';

export interface NavItem {
  label: string;
  path: string;
  roles: StaffRole[];
  icon: string;
  group?: NavGroup;
  exact?: boolean;
}

export interface NavSection {
  group: NavGroup | null;
  items: NavItem[];
}

const NAV_GROUP_ORDER: readonly NavGroup[] = [
  'Operations',
  'Lab',
  'Lab setup',
  'Finance',
  'Marketing',
  'Administration',
];

@Component({
  selector: 'app-admin-layout',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './admin-layout.component.html',
})
export class AdminLayoutComponent implements OnInit {
  private readonly staffState = inject(StaffStateService);
  private readonly auth = inject(AuthService);
  private readonly chatSocket = inject(SupportChatSocketService);

  /** Phones only: whether the slide-in menu is open. */
  readonly menuOpen = signal(false);

  /** Desktop navigation can be tucked away without changing the phone menu state. */
  readonly sidebarCollapsed = signal(false);

  readonly displayName = this.staffState.displayName;
  readonly roles = this.staffState.roles;
  readonly currentUser = this.staffState.currentUser;
  readonly lab = this.staffState.lab;
  readonly isPartnerLab = this.staffState.isPartnerLab;
  readonly userInitials = computed(() =>
    formatUserInitials(this.displayName() || this.currentUser()?.email),
  );
  readonly humanRolesText = computed(() =>
    this.roles()
      .map((r) => formatRoleLabel(r))
      .filter((r) => r.length > 0)
      .join(' · '),
  );
  readonly ticketsUnread = computed(() =>
    this.isPartnerLab?.() ? 0 : this.chatSocket.totalUnread(),
  );

  roleLabel(role: string): string {
    return formatRoleLabel(role);
  }

  ngOnInit(): void {
    if (!this.staffState.isPartnerLab?.()) {
      this.chatSocket.ensureStarted();
    }
  }

  private readonly allNavItems: NavItem[] = [
    // Operations: the day's work first, set-up last.
    {
      label: 'Overview',
      path: '/overview',
      roles: ['booking_dispatch', 'super_admin'],
      icon: 'pi pi-th-large',
      group: 'Operations',
    },
    {
      label: 'Dispatch',
      path: '/dispatch',
      roles: ['booking_dispatch', 'super_admin'],
      icon: 'pi pi-send',
      group: 'Operations',
    },
    {
      label: 'Bookings',
      path: '/bookings',
      roles: ['booking_dispatch', 'support', 'super_admin'],
      icon: 'pi pi-calendar',
      group: 'Operations',
    },
    {
      label: 'Field / Collection',
      path: '/field',
      roles: ['phlebotomist', 'super_admin'],
      icon: 'pi pi-truck',
      group: 'Operations',
    },
    {
      label: 'Phlebotomists',
      path: '/phlebotomists',
      roles: ['booking_dispatch', 'finance', 'super_admin'],
      icon: 'pi pi-briefcase',
      group: 'Operations',
    },
    {
      label: 'Slots',
      path: '/slots',
      roles: ['booking_dispatch', 'super_admin'],
      icon: 'pi pi-clock',
      group: 'Operations',
    },
    // report_approver: the API scopes them to the urgent report queue (15-12).
    {
      label: 'Tickets',
      path: '/tickets',
      roles: ['support', 'report_approver', 'super_admin'],
      icon: 'pi pi-inbox',
      group: 'Operations',
    },
    {
      label: 'Patient Search',
      path: '/patients',
      roles: ['support', 'booking_dispatch', 'super_admin'],
      icon: 'pi pi-search',
      group: 'Operations',
    },
    {
      label: 'All Patients',
      path: '/patients/directory',
      roles: ['super_admin'],
      icon: 'pi pi-users',
      group: 'Operations',
    },
    {
      label: 'Account Deletions',
      path: '/patients/deletions',
      roles: ['support', 'super_admin'],
      icon: 'pi pi-trash',
      group: 'Operations',
    },
    {
      label: 'Catalog',
      path: '/catalog',
      roles: ['catalog_manager', 'super_admin'],
      icon: 'pi pi-book',
      group: 'Operations',
    },
    {
      label: 'Doctors',
      path: '/doctors',
      roles: ['catalog_manager', 'super_admin'],
      icon: 'pi pi-user',
      group: 'Operations',
    },
    {
      label: 'Lab home',
      path: '/lab',
      roles: ['lab_staff', 'pathologist', 'super_admin'],
      icon: 'pi pi-home',
      group: 'Lab',
      exact: true,
    },
    {
      label: 'Samples',
      path: '/samples',
      roles: ['lab_staff', 'booking_dispatch', 'super_admin'],
      icon: 'pi pi-filter',
      group: 'Lab',
    },
    {
      label: 'Result entry',
      path: '/lab/results',
      roles: ['lab_staff', 'pathologist', 'super_admin'],
      icon: 'pi pi-pen-to-square',
      group: 'Lab',
    },
    {
      label: 'Verify',
      path: '/lab/verify',
      roles: ['pathologist', 'lab_staff', 'super_admin'],
      icon: 'pi pi-check-circle',
      group: 'Lab',
    },
    {
      label: 'My signature',
      path: '/lab/signature',
      roles: ['pathologist'],
      icon: 'pi pi-pencil',
      group: 'Lab',
    },
    {
      label: 'Reports',
      path: '/reports',
      roles: ['lab_staff', 'report_approver', 'pathologist', 'super_admin'],
      icon: 'pi pi-file-pdf',
      group: 'Lab',
    },
    {
      label: 'Tests and ranges',
      path: '/lab/setup/ranges',
      roles: ['pathologist', 'catalog_manager', 'lab_staff', 'super_admin'],
      icon: 'pi pi-sliders-h',
      group: 'Lab setup',
    },
    {
      label: 'Cash Close',
      path: '/finance/cash-close',
      roles: ['finance', 'super_admin'],
      icon: 'pi pi-wallet',
      group: 'Finance',
    },
    {
      label: 'Revenue',
      path: '/finance/revenue',
      roles: ['finance', 'super_admin'],
      icon: 'pi pi-chart-bar',
      group: 'Finance',
    },
    {
      label: 'Reconciliation',
      path: '/finance/reconciliation',
      roles: ['finance', 'super_admin'],
      icon: 'pi pi-receipt',
      group: 'Finance',
    },
    {
      label: 'Refunds',
      path: '/finance/refunds',
      roles: ['finance'],
      icon: 'pi pi-undo',
      group: 'Finance',
    },
    {
      label: 'Price missing',
      path: '/finance/missing-prices',
      roles: ['finance', 'super_admin'],
      icon: 'pi pi-exclamation-triangle',
      group: 'Finance',
    },
    {
      label: 'Lab counts & summary',
      path: '/finance/lab-summary',
      roles: ['finance', 'super_admin'],
      icon: 'pi pi-chart-bar',
      group: 'Finance',
    },
    {
      label: 'Lab statements',
      path: '/finance/lab-statements',
      roles: ['finance', 'super_admin'],
      icon: 'pi pi-file-check',
      group: 'Finance',
    },
    {
      label: 'Banners & Popups',
      path: '/marketing/promos',
      roles: ['marketing', 'super_admin'],
      icon: 'pi pi-megaphone',
      group: 'Marketing',
    },
    {
      label: 'Home & Help Texts',
      path: '/content',
      roles: ['marketing', 'catalog_manager', 'support', 'super_admin'],
      icon: 'pi pi-mobile',
      group: 'Marketing',
    },
    {
      label: 'Coupons',
      path: '/marketing/coupons',
      roles: ['marketing', 'super_admin'],
      icon: 'pi pi-tag',
      group: 'Marketing',
    },
    {
      label: 'Push Campaigns',
      path: '/marketing/campaigns',
      roles: ['marketing', 'super_admin'],
      icon: 'pi pi-bell',
      group: 'Marketing',
    },
    {
      label: 'Marketing Settings',
      path: '/marketing/settings',
      roles: ['super_admin'],
      icon: 'pi pi-cog',
      group: 'Marketing',
    },
    {
      label: 'Members',
      path: '/members',
      roles: ['super_admin'],
      icon: 'pi pi-id-card',
      group: 'Administration',
    },
    {
      label: 'Labs',
      path: '/labs',
      roles: ['super_admin'],
      icon: 'pi pi-building',
      group: 'Administration',
    },
  ];

  private readonly partnerNavItems: NavItem[] = [
    {
      label: 'My lab',
      path: '/my-lab',
      roles: ['lab_admin'],
      icon: 'pi pi-building',
      exact: true,
    },
    { label: 'Staff', path: '/my-lab/staff', roles: ['lab_admin'], icon: 'pi pi-users' },
    { label: 'Prices', path: '/my-lab/prices', roles: ['lab_admin'], icon: 'pi pi-tags' },
    { label: 'Samples', path: '/my-lab/samples', roles: ['lab_staff'], icon: 'pi pi-filter' },
    {
      label: 'Results',
      path: '/my-lab/results',
      roles: ['lab_staff', 'pathologist'],
      icon: 'pi pi-pen-to-square',
    },
    {
      label: 'Verify & sign',
      path: '/my-lab/verify',
      roles: ['pathologist'],
      icon: 'pi pi-check-circle',
    },
    {
      label: 'My signature',
      path: '/my-lab/signature',
      roles: ['pathologist'],
      icon: 'pi pi-pencil',
    },
    {
      label: 'Normal ranges',
      path: '/my-lab/ranges',
      roles: ['lab_admin', 'lab_staff', 'pathologist'],
      icon: 'pi pi-sliders-h',
    },
    {
      label: 'This month',
      path: '/my-lab/summary',
      roles: ['lab_admin', 'lab_staff'],
      icon: 'pi pi-chart-line',
    },
    {
      label: 'Statements',
      path: '/my-lab/statements',
      roles: ['lab_admin'],
      icon: 'pi pi-file-check',
    },
  ];

  readonly navItems = computed(() => {
    const userRoles = this.roles();
    if (this.staffState.isPartnerLab?.()) {
      return this.partnerNavItems.filter((item) => item.roles.some((r) => userRoles.includes(r)));
    }
    const isSuperAdmin = userRoles.includes('super_admin');
    return this.allNavItems.filter((item) => {
      if (item.path === '/lab/signature') return userRoles.includes('pathologist');
      // Refunds nav requires explicit finance role, even for super_admin
      if (item.path === '/finance/refunds') {
        return userRoles.includes('finance');
      }
      if (isSuperAdmin) {
        return true;
      }
      return item.roles.some((r) => userRoles.includes(r));
    });
  });

  readonly navSections = computed<NavSection[]>(() => {
    const items = this.navItems();
    if (items.length === 0) return [];
    const hasGroups = items.some((i) => i.group != null);
    if (!hasGroups) {
      return [{ group: null, items }];
    }
    const sections: NavSection[] = [];
    for (const group of NAV_GROUP_ORDER) {
      const grouped = items.filter((i) => i.group === group);
      if (grouped.length > 0) {
        sections.push({ group, items: grouped });
      }
    }
    const ungrouped = items.filter((i) => i.group == null);
    if (ungrouped.length > 0) {
      sections.push({ group: null, items: ungrouped });
    }
    return sections;
  });

  async signOut(): Promise<void> {
    await this.auth.signOut();
  }
}
