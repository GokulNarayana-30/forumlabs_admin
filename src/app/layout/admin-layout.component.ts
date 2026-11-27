import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { StaffStateService, StaffRole } from '../core/state/staff-state.service';
import { AuthService } from '../core/auth/auth.service';
import { SupportChatSocketService } from '../features/tickets/services/support-chat-socket.service';

export interface NavItem {
  label: string;
  path: string;
  roles: StaffRole[];
}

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
  readonly ticketsUnread = computed(() => this.chatSocket.totalUnread());

  ngOnInit(): void {
    this.chatSocket.ensureStarted();
  }

  private readonly allNavItems: NavItem[] = [
    { label: 'Overview', path: '/overview', roles: ['booking_dispatch', 'super_admin'] },
    { label: 'Bookings', path: '/bookings', roles: ['booking_dispatch', 'super_admin'] },
    { label: 'Field / Collection', path: '/field', roles: ['phlebotomist', 'super_admin'] },
    { label: 'Catalog', path: '/catalog', roles: ['catalog_manager', 'super_admin'] },
    { label: 'Doctors', path: '/doctors', roles: ['catalog_manager', 'super_admin'] },
    { label: 'Reports', path: '/reports', roles: ['lab_staff', 'report_approver', 'super_admin'] },
    {
      label: 'Patient Search',
      path: '/patients',
      roles: ['support', 'booking_dispatch', 'super_admin'],
    },
    { label: 'All Patients', path: '/patients/directory', roles: ['super_admin'] },
    { label: 'Account Deletions', path: '/patients/deletions', roles: ['support', 'super_admin'] },
    // report_approver: the API scopes them to the urgent report queue (15-12).
    { label: 'Tickets', path: '/tickets', roles: ['support', 'report_approver', 'super_admin'] },
    { label: 'Dispatch', path: '/dispatch', roles: ['booking_dispatch', 'super_admin'] },
    { label: 'Slots', path: '/slots', roles: ['booking_dispatch', 'super_admin'] },
    { label: 'Samples', path: '/samples', roles: ['lab_staff', 'booking_dispatch', 'super_admin'] },
    { label: 'Cash Close', path: '/finance/cash-close', roles: ['finance', 'super_admin'] },
    { label: 'Revenue', path: '/finance/revenue', roles: ['finance', 'super_admin'] },
    { label: 'Reconciliation', path: '/finance/reconciliation', roles: ['finance', 'super_admin'] },
    { label: 'Refunds', path: '/finance/refunds', roles: ['finance'] },
    { label: 'Members', path: '/members', roles: ['super_admin'] },
    {
      label: 'Banners & Popups',
      path: '/marketing/promos',
      roles: ['marketing', 'super_admin'],
    },
    {
      label: 'Coupons',
      path: '/marketing/coupons',
      roles: ['marketing', 'super_admin'],
    },
    {
      label: 'Push Campaigns',
      path: '/marketing/campaigns',
      roles: ['marketing', 'super_admin'],
    },
    {
      label: 'Marketing Settings',
      path: '/marketing/settings',
      roles: ['super_admin'],
    },
  ];

  readonly navItems = computed(() => {
    const userRoles = this.roles();
    const isSuperAdmin = userRoles.includes('super_admin');
    return this.allNavItems.filter((item) => {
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

  async signOut(): Promise<void> {
    await this.auth.signOut();
  }
}
