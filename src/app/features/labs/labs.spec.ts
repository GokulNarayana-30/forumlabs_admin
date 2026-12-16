import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../../core/api/api-client.service';
import { AuthService } from '../../core/auth/auth.service';
import {
  StaffStateService,
  type LabKind,
  type StaffRole,
} from '../../core/state/staff-state.service';
import { MembersService } from '../members/members.service';
import {
  CHAT_WEBSOCKET_FACTORY,
  SupportChatSocketService,
} from '../tickets/services/support-chat-socket.service';
import { TicketsService } from '../tickets/services/tickets.service';
import { LabDetailComponent } from './pages/lab-detail.component';
import { LabsListComponent } from './pages/labs-list.component';
import { MyLabStaffComponent } from './pages/my-lab-staff.component';
import { MyLabComponent } from './pages/my-lab.component';
import { PartnerHomeComponent } from './pages/partner-home.component';
import { LabsService, type LabRecord } from './services/labs.service';

describe('Labs feature & partner Admin isolation', () => {
  const sampleOwnLab: LabRecord = {
    id: '11111111-1111-4111-8111-111111111111',
    code: 'forum_labs',
    name: 'Forum Labs',
    kind: 'own',
    city: 'Bengaluru',
    address: 'HQ',
    contact_name: null,
    contact_phone: null,
    contact_email: null,
    active: true,
    staff_count: 5,
    created_at: '2026-12-14T00:00:00.000Z',
    updated_at: '2026-12-14T00:00:00.000Z',
  };

  const samplePartnerLab: LabRecord = {
    id: '22222222-2222-4222-8222-222222222222',
    code: 'metro_diag',
    name: 'Metro Diagnostics',
    kind: 'partner',
    city: 'Pune',
    address: '12 MG Road',
    contact_name: 'Dr Rao',
    contact_phone: '+919800000001',
    contact_email: 'ops@metro.invalid',
    active: true,
    staff_count: 2,
    created_at: '2026-12-14T00:00:00.000Z',
    updated_at: '2026-12-14T00:00:00.000Z',
  };

  describe('LabsService API calls', () => {
    let mockApi: { get: any; post: any; patch: any; delete: any };
    let service: LabsService;

    beforeEach(() => {
      mockApi = { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() };
      TestBed.configureTestingModule({
        providers: [LabsService, { provide: ApiClient, useValue: mockApi }],
      });
      service = TestBed.inject(LabsService);
    });

    it('sends /staff/labs* requests with Idempotency-Key on mutations', async () => {
      mockApi.get.mockReturnValueOnce(of({ kind: 'labs', labs: [sampleOwnLab, samplePartnerLab] }));
      await service.listLabs({ kind: 'partner', active: true, search: 'Metro' });
      expect(mockApi.get).toHaveBeenCalledWith('/staff/labs', {
        params: { kind: 'partner', active: 'true', search: 'Metro' },
      });

      mockApi.post.mockReturnValueOnce(of({ kind: 'lab', lab: samplePartnerLab }));
      await service.createLab(
        { code: 'metro_diag', name: 'Metro Diagnostics', city: 'Pune' },
        'key-create-1',
      );
      expect(mockApi.post).toHaveBeenCalledWith(
        '/staff/labs',
        { code: 'metro_diag', name: 'Metro Diagnostics', city: 'Pune' },
        { headers: { 'Idempotency-Key': 'key-create-1' } },
      );

      mockApi.post.mockReturnValueOnce(
        of({ kind: 'lab', lab: { ...samplePartnerLab, active: false } }),
      );
      await service.deactivateLab(samplePartnerLab.id);
      expect(mockApi.post).toHaveBeenLastCalledWith(
        `/staff/labs/${samplePartnerLab.id}/deactivate`,
        {},
        { headers: { 'Idempotency-Key': expect.any(String) } },
      );
    });

    it('sends /staff/my-lab* requests with Idempotency-Key on partner worker mutations', async () => {
      mockApi.get.mockReturnValueOnce(of({ kind: 'lab', lab: samplePartnerLab }));
      await service.getMyLab();
      expect(mockApi.get).toHaveBeenCalledWith('/staff/my-lab');

      mockApi.post.mockReturnValueOnce(of({ kind: 'staff_member_updated', member: {} }));
      await service.grantMyLabRole('m-1', 'pathologist');
      expect(mockApi.post).toHaveBeenCalledWith(
        '/staff/my-lab/members/m-1/roles',
        { role: 'pathologist' },
        { headers: { 'Idempotency-Key': expect.any(String) } },
      );

      mockApi.delete.mockReturnValueOnce(of({ kind: 'staff_member_updated', member: {} }));
      await service.revokeMyLabRole('m-1', 'lab_staff');
      expect(mockApi.delete).toHaveBeenCalledWith('/staff/my-lab/members/m-1/roles/lab_staff', {
        headers: { 'Idempotency-Key': expect.any(String) },
      });
    });
  });

  describe('SupportChatSocketService partner suppression', () => {
    it('never opens Support Chat WebSocket when caller belongs to a partner lab', () => {
      const socketFactory = vi.fn();
      const staffState = {
        roles: signal<StaffRole[]>(['support', 'super_admin']),
        isPartnerLab: signal(true),
      };
      TestBed.configureTestingModule({
        providers: [
          SupportChatSocketService,
          { provide: ApiClient, useValue: {} },
          { provide: AuthService, useValue: { registerBeforeSignOutHook: () => () => {} } },
          { provide: StaffStateService, useValue: staffState },
          { provide: TicketsService, useValue: {} },
          { provide: CHAT_WEBSOCKET_FACTORY, useValue: socketFactory },
        ],
      });
      const socketService = TestBed.inject(SupportChatSocketService);
      socketService.ensureStarted();
      expect(socketService.canManageLiveChat()).toBe(false);
      expect(socketFactory).not.toHaveBeenCalled();
    });
  });

  describe('Admin Lab Pages', () => {
    it('LabsListComponent renders labs and supports add modal', async () => {
      const mockLabsService = {
        listLabs: vi
          .fn()
          .mockResolvedValue({ kind: 'labs', labs: [sampleOwnLab, samplePartnerLab] }),
        createLab: vi.fn().mockResolvedValue({ kind: 'lab', lab: samplePartnerLab }),
      };
      TestBed.configureTestingModule({
        imports: [LabsListComponent],
        providers: [provideRouter([]), { provide: LabsService, useValue: mockLabsService }],
      });
      const fixture = TestBed.createComponent(LabsListComponent);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      expect(el.textContent).toContain('Forum Labs');
      expect(el.textContent).toContain('Metro Diagnostics');

      (el.querySelector('[data-testid="add-lab-btn"]') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="add-lab-modal"]')).toBeTruthy();
    });

    it('LabDetailComponent shows confirm dialog before partner lab deactivation', async () => {
      const mockLabsService = {
        getLab: vi.fn().mockResolvedValue({ kind: 'lab', lab: samplePartnerLab }),
        deactivateLab: vi
          .fn()
          .mockResolvedValue({ kind: 'lab', lab: { ...samplePartnerLab, active: false } }),
      };
      const mockMembersService = {
        listMembers: vi
          .fn()
          .mockResolvedValue({ kind: 'staff_members', members: [], next_cursor: null }),
      };
      TestBed.configureTestingModule({
        imports: [LabDetailComponent],
        providers: [
          provideRouter([]),
          {
            provide: ActivatedRoute,
            useValue: { snapshot: { paramMap: { get: () => samplePartnerLab.id } } },
          },
          { provide: LabsService, useValue: mockLabsService },
          { provide: MembersService, useValue: mockMembersService },
        ],
      });
      const fixture = TestBed.createComponent(LabDetailComponent);
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      (el.querySelector('[data-testid="toggle-lab-status-btn"]') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="lab-status-confirm-modal"]')).toBeTruthy();

      (el.querySelector('[data-testid="confirm-lab-status-btn"]') as HTMLButtonElement).click();
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(mockLabsService.deactivateLab).toHaveBeenCalledWith(samplePartnerLab.id);
    });

    it('LabDetailComponent shows open order counts on 409 lab_has_open_orders and confirms on retry (F4)', async () => {
      const mockLabsService = {
        getLab: vi.fn().mockResolvedValue({ kind: 'lab', lab: samplePartnerLab }),
        deactivateLab: vi
          .fn()
          .mockRejectedValueOnce({
            status: 409,
            error: {
              code: 'lab_has_open_orders',
              details: {
                not_received_count: 3,
                received_without_released_report_count: 2,
              },
            },
          })
          .mockResolvedValueOnce({ kind: 'lab', lab: { ...samplePartnerLab, active: false } }),
      };
      const mockMembersService = {
        listMembers: vi
          .fn()
          .mockResolvedValue({ kind: 'staff_members', members: [], next_cursor: null }),
      };
      TestBed.configureTestingModule({
        imports: [LabDetailComponent],
        providers: [
          provideRouter([]),
          {
            provide: ActivatedRoute,
            useValue: { snapshot: { paramMap: { get: () => samplePartnerLab.id } } },
          },
          { provide: LabsService, useValue: mockLabsService },
          { provide: MembersService, useValue: mockMembersService },
        ],
      });
      const fixture = TestBed.createComponent(LabDetailComponent);
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      (el.querySelector('[data-testid="toggle-lab-status-btn"]') as HTMLButtonElement).click();
      fixture.detectChanges();
      (el.querySelector('[data-testid="confirm-lab-status-btn"]') as HTMLButtonElement).click();
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      const warning = el.querySelector('[data-testid="lab-open-orders-warning"]');
      expect(warning?.textContent).toContain('3 not-received order(s)');
      expect(warning?.textContent).toContain('2 received order(s)');
      expect(el.querySelector('[data-testid="confirm-lab-status-btn"]')?.textContent?.trim()).toBe(
        'Deactivate anyway',
      );

      (el.querySelector('[data-testid="confirm-lab-status-btn"]') as HTMLButtonElement).click();
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, 0));
      fixture.detectChanges();

      expect(mockLabsService.deactivateLab).toHaveBeenLastCalledWith(samplePartnerLab.id, {
        confirm_open_orders: true,
      });
      expect(el.querySelector('[data-testid="view-inactive-lab-dispatch-link"]')).toBeTruthy();
    });

    it('MyLabComponent displays read-only lab details', async () => {
      const mockLabsService = {
        getMyLab: vi.fn().mockResolvedValue({ kind: 'lab', lab: samplePartnerLab }),
      };
      TestBed.configureTestingModule({
        imports: [MyLabComponent],
        providers: [provideRouter([]), { provide: LabsService, useValue: mockLabsService }],
      });
      const fixture = TestBed.createComponent(MyLabComponent);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
      const el = fixture.nativeElement as HTMLElement;
      expect(el.textContent).toContain('Metro Diagnostics');
      expect(el.textContent).toContain('Pune');
      expect(el.querySelector('input')).toBeNull();
    });

    it('MyLabStaffComponent protects self/lab_admin rows and allows only worker roles in create modal', async () => {
      const selfAdmin = {
        member_id: 'm-admin',
        user_id: 'u-admin',
        email: 'admin@metro.invalid',
        display_name: 'Metro Admin',
        signature_title: null,
        registration_no: null,
        phone: null,
        status: 'active' as const,
        roles: ['lab_admin'] as StaffRole[],
        created_at: '2026-12-14T00:00:00.000Z',
        is_self: true,
      };
      const worker = {
        ...selfAdmin,
        member_id: 'm-worker',
        user_id: 'u-worker',
        email: 'tech@metro.invalid',
        display_name: 'Metro Tech',
        roles: ['lab_staff', 'pathologist'] as StaffRole[],
        is_self: false,
      };
      const updatedWorker = {
        ...worker,
        display_name: 'Dr Metro Path',
        signature_title: 'MD Pathology',
        registration_no: 'KMC 77001',
      };
      const mockLabsService = {
        listMyLabMembers: vi.fn().mockResolvedValue({
          kind: 'staff_members',
          members: [selfAdmin, worker],
          next_cursor: null,
        }),
        updateMyLabWorkerCredentials: vi.fn().mockResolvedValue({
          kind: 'staff_member_updated',
          member: updatedWorker,
        }),
      };
      TestBed.configureTestingModule({
        imports: [MyLabStaffComponent],
        providers: [{ provide: LabsService, useValue: mockLabsService }],
      });
      const fixture = TestBed.createComponent(MyLabStaffComponent);
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      expect(el.textContent).toContain('Your account');
      expect(el.textContent).toContain('Reset Password');
      expect(el.textContent).toContain('Signature title and reg. no. required before signing');

      // Open Credentials modal for partner pathologist & save
      (el.querySelector('[data-testid="edit-partner-creds-btn"]') as HTMLButtonElement).click();
      fixture.detectChanges();
      expect(el.querySelector('[data-testid="partner-creds-modal"]')).toBeTruthy();

      fixture.componentInstance.credsDisplayName.set('Dr Metro Path');
      fixture.componentInstance.credsTitle.set('MD Pathology');
      fixture.componentInstance.credsRegNo.set('KMC 77001');
      await fixture.componentInstance.submitCredentials();
      fixture.detectChanges();

      expect(mockLabsService.updateMyLabWorkerCredentials).toHaveBeenCalledWith('m-worker', {
        display_name: 'Dr Metro Path',
        signature_title: 'MD Pathology',
        registration_no: 'KMC 77001',
      });
      expect(el.textContent).toContain('Dr Metro Path');
      expect(el.textContent).toContain('MD Pathology · Reg KMC 77001');

      (el.querySelector('[data-testid="add-partner-worker-btn"]') as HTMLButtonElement).click();
      fixture.detectChanges();
      const modalText =
        el.querySelector('[data-testid="add-partner-worker-modal"]')?.textContent ?? '';
      expect(modalText).toContain('Lab Staff');
      expect(modalText).toContain('Pathologist');
      expect(modalText).not.toContain('Super Admin');
      expect(modalText).not.toContain('Lab Admin');
    });

    it('PartnerHomeComponent displays required waiting message', () => {
      TestBed.configureTestingModule({
        imports: [PartnerHomeComponent],
        providers: [
          {
            provide: StaffStateService,
            useValue: {
              lab: signal({
                id: '2',
                code: 'metro',
                name: 'Metro Diagnostics',
                kind: 'partner' as LabKind,
              }),
            },
          },
        ],
      });
      const fixture = TestBed.createComponent(PartnerHomeComponent);
      fixture.detectChanges();
      expect((fixture.nativeElement as HTMLElement).textContent).toContain(
        "Your lab's orders will appear here",
      );
    });
  });
});
