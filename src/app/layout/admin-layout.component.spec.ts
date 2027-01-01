import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Component, signal } from '@angular/core';
import { AdminLayoutComponent } from './admin-layout.component';
import { StaffStateService, StaffRole } from '../core/state/staff-state.service';
import { AuthService } from '../core/auth/auth.service';
import { SupportChatSocketService } from '../features/tickets/services/support-chat-socket.service';
import { formatRoleLabel, formatUserInitials, STAFF_ROLE_LABELS } from '../core/auth/role-labels';
import { ALL_STAFF_ROLES } from '../../testing/staff-roles';

describe('AdminLayoutComponent', () => {
  let fixture: ComponentFixture<AdminLayoutComponent>;
  let component: AdminLayoutComponent;
  let mockStaffState: any;
  let mockAuthService: any;
  let mockChatSocket: any;
  let rolesSignal: any;
  let displayNameSignal: any;
  let totalUnreadSignal: any;
  let labSignal: any;
  let isPartnerLabSignal: any;

  beforeEach(async () => {
    rolesSignal = signal<StaffRole[]>(['super_admin']);
    displayNameSignal = signal<string>('Super Admin User');
    totalUnreadSignal = signal<number>(0);
    labSignal = signal({
      id: 'lab-own',
      code: 'forum_labs',
      name: 'Forum Labs',
      kind: 'own',
    });
    isPartnerLabSignal = signal(false);

    mockStaffState = {
      roles: rolesSignal,
      displayName: displayNameSignal,
      lab: labSignal,
      isPartnerLab: isPartnerLabSignal,
      currentUser: signal({
        id: 'staff-1',
        email: 'staff@example.com',
        displayName: 'Super Admin User',
        roles: ['super_admin'],
        status: 'active',
      }),
      hasRole: vi.fn().mockImplementation((...checkRoles: StaffRole[]) => {
        const current = rolesSignal();
        if (current.includes('super_admin')) return true;
        return checkRoles.some((r) => current.includes(r));
      }),
    };

    mockAuthService = {
      signOut: vi.fn(),
    };

    mockChatSocket = {
      totalUnread: totalUnreadSignal,
      ensureStarted: vi.fn(),
    };

    await TestBed.configureTestingModule({
      imports: [AdminLayoutComponent],
      providers: [
        provideRouter([]),
        { provide: StaffStateService, useValue: mockStaffState },
        { provide: AuthService, useValue: mockAuthService },
        { provide: SupportChatSocketService, useValue: mockChatSocket },
      ],
    }).compileComponents();

    const router = TestBed.inject(Router);
    vi.spyOn(router, 'navigateByUrl').mockImplementation(() => Promise.resolve(true));

    fixture = TestBed.createComponent(AdminLayoutComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('renders Forum Labs wordmark, user display name, and human-readable role labels', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Forum Labs');
    expect(el.textContent).toContain('Super Admin User');
    expect(el.textContent).toContain('Super admin');
    expect(el.textContent).not.toContain('super_admin');
  });

  it('uses Forum purple sidebar, icon rail collapse on md, all 6 section headings, user name once, and letters-only initials', () => {
    rolesSignal.set(['lab_staff', 'pathologist']);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const aside = el.querySelector('#main-menu') as HTMLElement;
    const footer = el.querySelector('[data-testid="sidebar-user-footer"]') as HTMLElement;
    expect(aside.className).toContain('bg-primary-700');
    expect(aside.className).not.toContain('bg-primary-950');
    expect(aside.className).toContain('md:w-16');
    expect(aside.className).toContain('lg:w-60');
    expect(aside.querySelectorAll('nav a i.pi').length).toBeGreaterThan(0);
    expect(footer.textContent).toContain('Super Admin User');
    expect(footer.textContent).toContain('Lab staff');
    expect(footer.textContent).toContain('Pathologist');
    expect(el.textContent).not.toContain('lab_staff');
    expect(el.textContent?.match(/Super Admin User/g)).toHaveLength(1);

    rolesSignal.set(['super_admin']);
    fixture.detectChanges();
    const headings = Array.from(el.querySelectorAll('[data-nav-heading]')).map((n) =>
      n.textContent?.trim(),
    );
    expect(headings).toEqual([
      'Operations',
      'Lab',
      'Lab setup',
      'Finance',
      'Marketing',
      'Administration',
    ]);

    expect(formatUserInitials('Lab (Staging)')).toBe('L');
    expect(formatUserInitials('Lab Staff (Demo)')).toBe('LS');
    expect(formatUserInitials('L (Test)')).toBe('L');
    expect(formatUserInitials('Dr. Asha Rao')).toBe('AR');
    expect(formatUserInitials('')).toBe('FL');

    for (const role of ALL_STAFF_ROLES) {
      const label = formatRoleLabel(role);
      expect(STAFF_ROLE_LABELS[role]).toBe(label);
      expect(label).not.toContain('_');
    }
  });

  it('invokes authService.signOut() when sign out button is clicked', () => {
    const signOutBtn = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-testid="sign-out-btn"]',
    ) as HTMLButtonElement;
    expect(signOutBtn).toBeTruthy();
    signOutBtn.click();
    expect(mockAuthService.signOut).toHaveBeenCalled();
  });

  it('displays all nav links for super_admin except refunds unless finance role is held', () => {
    rolesSignal.set(['super_admin']);
    fixture.detectChanges();
    const navText = fixture.nativeElement.textContent;
    expect(navText).toContain('Overview');
    expect(navText).toContain('Bookings');
    expect(navText).toContain('Field / Collection');
    expect(navText).toContain('Catalog');
    expect(navText).toContain('Reports');
    expect(navText).toContain('Patient Search');
    expect(navText).toContain('Tickets');
    expect(navText).toContain('Dispatch');
    expect(navText).toContain('Slots');
    expect(navText).toContain('Samples');
    expect(navText).toContain('Cash Close');
    expect(navText).toContain('Members');
    expect(navText).not.toContain('Refunds');

    rolesSignal.set(['super_admin', 'finance']);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Refunds');
  });

  it('filters navigation strictly for phlebotomist role', () => {
    rolesSignal.set(['phlebotomist']);
    fixture.detectChanges();
    const navItems = component.navItems();
    const labels = navItems.map((item: { label: string }) => item.label);
    expect(labels).toContain('Field / Collection');
    expect(labels).not.toContain('Catalog');
    expect(labels).not.toContain('Reports');
    expect(labels).not.toContain('Bookings');
    expect(labels).not.toContain('Tickets');
    expect(labels).not.toContain('Dispatch');
    expect(labels).not.toContain('Slots');
    expect(labels).not.toContain('Samples');
    expect(labels).not.toContain('Cash Close');
    expect(labels).not.toContain('Refunds');
    expect(labels).not.toContain('Members');
  });

  it('filters navigation strictly for catalog_manager role', () => {
    rolesSignal.set(['catalog_manager']);
    fixture.detectChanges();
    const navItems = component.navItems();
    const labels = navItems.map((item: { label: string }) => item.label);
    expect(labels).toContain('Catalog');
    expect(labels).not.toContain('Field / Collection');
    expect(labels).not.toContain('Reports');
    expect(labels).not.toContain('Tickets');
    expect(labels).not.toContain('Dispatch');
    expect(labels).not.toContain('Slots');
    expect(labels).not.toContain('Samples');
    expect(labels).not.toContain('Cash Close');
    expect(labels).not.toContain('Refunds');
    expect(labels).not.toContain('Members');
  });

  it('filters navigation strictly for lab_staff and report_approver roles', () => {
    rolesSignal.set(['lab_staff']);
    fixture.detectChanges();
    let labels = component.navItems().map((i: { label: string }) => i.label);
    expect(labels).toEqual([
      'Lab home',
      'Samples',
      'Result entry',
      'Verify',
      'Reports',
      'Tests and ranges',
    ]);
    expect(fixture.nativeElement.textContent).toContain('Lab');
    expect(fixture.nativeElement.textContent).toContain('Lab setup');
    expect(labels).not.toContain('Field / Collection');
    expect(labels).not.toContain('Tickets');
    expect(labels).not.toContain('Dispatch');
    expect(labels).not.toContain('Slots');
    expect(labels).not.toContain('Cash Close');
    expect(labels).not.toContain('Refunds');
    expect(labels).not.toContain('Members');

    rolesSignal.set(['pathologist']);
    fixture.detectChanges();
    labels = component.navItems().map((i: { label: string }) => i.label);
    expect(labels).toEqual([
      'Lab home',
      'Result entry',
      'Verify',
      'My signature',
      'Reports',
      'Tests and ranges',
    ]);
    expect(labels).not.toContain('Samples');

    rolesSignal.set(['report_approver']);
    fixture.detectChanges();
    labels = component.navItems().map((i: { label: string }) => i.label);
    expect(labels).toContain('Reports');
    expect(labels).not.toContain('Samples');
    expect(labels).not.toContain('Field / Collection');
    // 15-12: report approvers open the desk; the API gives them only the urgent report queue.
    expect(labels).toContain('Tickets');
    expect(labels).not.toContain('Patient Search');
    expect(labels).not.toContain('Dispatch');
    expect(labels).not.toContain('Slots');
    expect(labels).not.toContain('Cash Close');
    expect(labels).not.toContain('Refunds');
    expect(labels).not.toContain('Members');
  });

  it('filters navigation strictly for support role', () => {
    rolesSignal.set(['support']);
    fixture.detectChanges();
    const labels = component.navItems().map((i: { label: string }) => i.label);
    expect(labels).toContain('Patient Search');
    expect(labels).toContain('Tickets');
    expect(labels).not.toContain('Catalog');
    expect(labels).not.toContain('Field / Collection');
    expect(labels).not.toContain('Dispatch');
    expect(labels).not.toContain('Slots');
    expect(labels).not.toContain('Samples');
    expect(labels).not.toContain('Cash Close');
    expect(labels).not.toContain('Refunds');
    expect(labels).not.toContain('Members');
  });

  it('filters navigation strictly for booking_dispatch role', () => {
    rolesSignal.set(['booking_dispatch']);
    fixture.detectChanges();
    const labels = component.navItems().map((i: { label: string }) => i.label);
    expect(labels).toEqual([
      'Overview',
      'Dispatch',
      'Bookings',
      'Phlebotomists',
      'Slots',
      'Patient Search',
      'Samples',
    ]);
  });

  it('filters navigation strictly for finance role', () => {
    rolesSignal.set(['finance']);
    fixture.detectChanges();
    const labels = component.navItems().map((i: { label: string }) => i.label);
    expect(labels).toEqual([
      'Phlebotomists',
      'Cash Close',
      'Revenue',
      'Reconciliation',
      'Refunds',
      'Price missing',
      'Lab counts & summary',
      'Lab statements',
    ]);
  });

  it('filters navigation for marketing role with its links and no settings', () => {
    rolesSignal.set(['marketing']);
    fixture.detectChanges();
    const labels = component.navItems().map((i: { label: string }) => i.label);
    expect(labels).toEqual(['Banners & Popups', 'Home & Help Texts', 'Coupons', 'Push Campaigns']);
  });

  it('displays all four marketing links for super_admin', () => {
    rolesSignal.set(['super_admin']);
    fixture.detectChanges();
    const labels = component.navItems().map((i: { label: string }) => i.label);
    expect(labels).toContain('Banners & Popups');
    expect(labels).toContain('Coupons');
    expect(labels).toContain('Push Campaigns');
    expect(labels).toContain('Marketing Settings');
  });

  it('does not display any marketing links for unauthorized roles', () => {
    for (const role of ['phlebotomist', 'catalog_manager', 'lab_staff', 'support'] as StaffRole[]) {
      rolesSignal.set([role]);
      fixture.detectChanges();
      const labels = component.navItems().map((i: { label: string }) => i.label);
      expect(labels).not.toContain('Banners & Popups');
      expect(labels).not.toContain('Coupons');
      expect(labels).not.toContain('Push Campaigns');
      expect(labels).not.toContain('Marketing Settings');
    }
  });

  describe('phone layout', () => {
    const el = () => fixture.nativeElement as HTMLElement;
    const menu = () => el().querySelector('#main-menu') as HTMLElement;

    it('the menu is hidden on a phone until the menu button opens it, and the button reports its state', () => {
      const button = el().querySelector('[data-testid="menu-btn"]') as HTMLButtonElement;
      expect(button).toBeTruthy();
      expect(button.getAttribute('aria-expanded')).toBe('false');
      expect(menu().className).toContain('hidden'); // closed: hidden below md (md:flex shows it from md up)
      expect(menu().className).toContain('md:flex');
      expect(el().querySelector('[data-testid="menu-backdrop"]')).toBeNull();

      button.click();
      fixture.detectChanges();
      expect(button.getAttribute('aria-expanded')).toBe('true');
      expect(button.getAttribute('aria-label')).toBe('Close menu');
      expect(menu().className).not.toMatch(/(^|\s)hidden(\s|$)/);
      expect(menu().className).toContain('fixed');
      expect(el().querySelector('[data-testid="menu-backdrop"]')).toBeTruthy();
    });

    it('a tap on the dark layer or on a menu link closes the menu again', () => {
      const button = el().querySelector('[data-testid="menu-btn"]') as HTMLButtonElement;
      button.click();
      fixture.detectChanges();
      (el().querySelector('[data-testid="menu-backdrop"]') as HTMLElement).click();
      fixture.detectChanges();
      expect(component.menuOpen()).toBe(false);

      button.click();
      fixture.detectChanges();
      (menu().querySelector('a') as HTMLAnchorElement).click();
      fixture.detectChanges();
      expect(component.menuOpen()).toBe(false);
    });

    it('keeps the top bar short on a phone: role badges and the word Operations only from wider screens', () => {
      expect(el().querySelector('header .hidden.md\\:flex')).toBeTruthy(); // role badges
      expect(el().querySelector('header span.hidden.sm\\:inline')).toBeTruthy();
      expect((el().querySelector('main') as HTMLElement).className).toContain('p-3');
    });
  });

  it('can hide and restore the desktop sidebar without changing the phone menu state', () => {
    const el = fixture.nativeElement as HTMLElement;
    const toggle = el.querySelector('[data-testid="sidebar-toggle"]') as HTMLButtonElement;
    const menu = el.querySelector('#main-menu') as HTMLElement;
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.getAttribute('aria-label')).toBe('Hide sidebar');

    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.getAttribute('aria-label')).toBe('Show sidebar');
    expect(menu.className).toContain('md:hidden');
    expect(component.menuOpen()).toBe(false);

    // The phone's drawer remains usable even after the desktop sidebar has been tucked away.
    (el.querySelector('[data-testid="menu-btn"]') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(component.menuOpen()).toBe(true);
    expect(el.querySelector('[data-testid="menu-backdrop"]')).toBeTruthy();

    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(menu.className).toContain('md:flex');
    expect(component.navItems().some((item) => item.path === '/bookings')).toBe(true);
  });

  it('shows unread badge beside exact Tickets nav label when unread > 0 and adds no extra sidebar link', () => {
    rolesSignal.set(['support']);
    totalUnreadSignal.set(0);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="tickets-unread-badge"]')).toBeNull();

    totalUnreadSignal.set(4);
    fixture.detectChanges();
    const badge = el.querySelector('[data-testid="tickets-unread-badge"]') as HTMLElement;
    expect(badge).toBeTruthy();
    expect(badge.textContent?.trim()).toBe('4');
    expect(component.navItems().map((i) => i.label)).toEqual([
      'Bookings',
      'Tickets',
      'Patient Search',
      'Account Deletions',
      'Home & Help Texts',
    ]);
  });

  it('shows Labs link for super_admin in Forum own lab and isolates partner roles cleanly with zero chat socket startup', () => {
    rolesSignal.set(['super_admin']);
    isPartnerLabSignal.set(false);
    fixture.detectChanges();
    expect(component.navItems().map((i) => i.label)).toContain('Labs');
    expect(mockChatSocket.ensureStarted).toHaveBeenCalledTimes(1);

    mockChatSocket.ensureStarted.mockClear();
    isPartnerLabSignal.set(true);
    labSignal.set({
      id: 'lab-partner',
      code: 'metro_diag',
      name: 'Metro Diagnostics',
      kind: 'partner',
    });
    rolesSignal.set(['lab_admin']);
    totalUnreadSignal.set(5);
    fixture.detectChanges();

    component.ngOnInit();
    expect(mockChatSocket.ensureStarted).not.toHaveBeenCalled();
    expect(component.ticketsUnread()).toBe(0);
    expect(component.navItems().map((i) => i.label)).toEqual([
      'My lab',
      'Staff',
      'Prices',
      'Normal ranges',
      'This month',
      'Statements',
    ]);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Metro Diagnostics');

    rolesSignal.set(['lab_staff']);
    fixture.detectChanges();
    expect(component.navItems().map((i) => i.label)).toEqual([
      'Samples',
      'Results',
      'Normal ranges',
      'This month',
    ]);

    rolesSignal.set(['pathologist']);
    fixture.detectChanges();
    expect(component.navItems().map((i) => i.label)).toEqual([
      'Results',
      'Verify & sign',
      'My signature',
      'Normal ranges',
    ]);
  });

  it('uses an exact active match for /my-lab so /my-lab/staff highlights only Staff', async () => {
    @Component({ standalone: true, template: '<div>stub</div>' })
    class StubPageComponent {}

    TestBed.resetTestingModule();
    isPartnerLabSignal.set(true);
    labSignal.set({
      id: 'lab-partner',
      code: 'metro_diag',
      name: 'Metro Diagnostics',
      kind: 'partner',
    });
    rolesSignal.set(['lab_admin']);

    await TestBed.configureTestingModule({
      imports: [AdminLayoutComponent],
      providers: [
        provideRouter([
          { path: 'my-lab', component: StubPageComponent },
          { path: 'my-lab/staff', component: StubPageComponent },
        ]),
        { provide: StaffStateService, useValue: mockStaffState },
        { provide: AuthService, useValue: mockAuthService },
        { provide: SupportChatSocketService, useValue: mockChatSocket },
      ],
    }).compileComponents();

    const router = TestBed.inject(Router);
    const localFixture = TestBed.createComponent(AdminLayoutComponent);
    await router.navigateByUrl('/my-lab/staff');
    localFixture.detectChanges();
    await localFixture.whenStable();
    localFixture.detectChanges();

    const links = Array.from(
      (localFixture.nativeElement as HTMLElement).querySelectorAll('#main-menu nav a'),
    ) as HTMLAnchorElement[];
    const myLabLink = links.find((a) => a.textContent?.trim() === 'My lab');
    const staffLink = links.find((a) => a.textContent?.trim() === 'Staff');

    expect(myLabLink).toBeTruthy();
    expect(staffLink).toBeTruthy();
    expect(myLabLink!.className).not.toContain('bg-primary-900');
    expect(staffLink!.className).toContain('bg-primary-900');
  });
});
