import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClient, ApiClientError } from '../../core/api/api-client.service';
import { StaffStateService } from '../../core/state/staff-state.service';
import { PhlebotomistListComponent } from './phlebotomist-list.component';
import type {
  ListedPhlebotomist,
  OnDuty,
  PlannedShift,
  Presence,
  WorkMember,
} from './phlebotomists.service';

const PATH = '/staff/phlebotomists/people';
const MORNING: PlannedShift = { shift: 'morning', start: '06:00', end: '14:00' };
const listed = (
  member_id: string,
  display_name: string,
  duty: OnDuty | null = null,
  change: Partial<WorkMember> = {},
  presence: Partial<Presence> = {},
): ListedPhlebotomist => ({
  member: { member_id, display_name, status: 'active', phone: null, ...change },
  duty,
  presence:
    change.status === 'disabled'
      ? null
      : {
          state: duty ? 'on_duty' : 'no_shift',
          planned: null,
          late_minutes: null,
          ended_at: null,
          ...presence,
        },
});
const ASHA = listed('m-1', 'Asha Nair');
const FARHAN = listed(
  'm-2',
  'Farhan Ali',
  { since: '2026-12-26T02:00:00.000Z', waiting: true },
  { phone: '+919812345678' },
);
const OLD = listed('m-3', 'Kiran Rao', null, { status: 'disabled' });
const RAVI = listed(
  'm-4',
  'Ravi Kumar',
  { since: '2026-12-26T01:10:00.000Z', waiting: false },
  { phone: '+919876543210' },
  { planned: MORNING, late_minutes: 40 },
);
const SUNITA = listed('m-5', 'Sunita Rao', null, {}, { state: 'not_here', planned: MORNING });

describe('PhlebotomistListComponent', () => {
  let fixture: ComponentFixture<PhlebotomistListComponent>;
  let api: Record<'get' | 'post', ReturnType<typeof vi.fn>>;
  let roles: string[];

  const answer = (...people: ListedPhlebotomist[]) => of({ kind: 'phlebotomist_people', people });
  beforeEach(() => {
    roles = ['booking_dispatch'];
    api = { get: vi.fn(() => answer(ASHA, FARHAN, OLD, RAVI, SUNITA)), post: vi.fn() };
  });

  async function open(): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      imports: [PhlebotomistListComponent],
      providers: [
        provideRouter([{ path: '**', children: [] }]),
        { provide: ApiClient, useValue: api },
        {
          provide: StaffStateService,
          useValue: {
            hasRole: (...wanted: string[]) =>
              roles.includes('super_admin') || wanted.some((role) => roles.includes(role)),
          },
        },
      ],
    });
    await TestBed.inject(Router).navigateByUrl('/phlebotomists');
    fixture = TestBed.createComponent(PhlebotomistListComponent);
    await settle();
    return fixture.nativeElement as HTMLElement;
  }
  async function settle(): Promise<void> {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }
  /** The text on the page, with single spaces. */
  const text = (el: Element | null | undefined) =>
    el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const all = (el: Element, selector: string) =>
    Array.from(el.querySelectorAll<HTMLElement>(selector));
  const buttons = (el: Element) => all(el, 'button') as HTMLButtonElement[];
  const button = (el: Element, label: string) => buttons(el).find((b) => text(b) === label);
  async function press(el: Element, label: string): Promise<void> {
    expect(button(el, label), `button ${label}`).toBeDefined();
    expect(button(el, label)!.disabled, `button ${label} can be pressed`).toBe(false);
    button(el, label)!.click();
    await settle();
  }
  async function type(el: Element, selector: string, value: string): Promise<void> {
    const input = el.querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle();
  }
  const rows = (el: Element) => all(el, '[data-testid="person-row"]').map(text);
  /** The buttons with the numbers: who is shown. */
  const groups = (el: Element) =>
    (all(el, '[aria-label="Who is shown"] button') as HTMLButtonElement[]).map((b) => [
      text(b),
      b.ariaPressed,
    ]);

  it('shows everybody who is active, with the phone number and who is on duty now', async () => {
    const el = await open();
    expect(api.get).toHaveBeenCalledExactlyOnceWith(PATH);
    expect(rows(el)).toEqual([
      'Asha NairNo phone numberNot on duty',
      'Farhan Ali+919812345678Start at 7:30 AM waits for the office',
      'Ravi Kumar+919876543210On duty since 6:40 AM40 min late',
      'Sunita RaoNo phone numberNot here: shift 6:00 AM to 2:00 PM',
    ]);
    expect(groups(el)).toEqual([
      ['Active (4)', 'true'],
      ['On duty now (2)', 'false'],
      ['Not here (1)', 'false'],
      ['Not active (1)', 'false'],
    ]);
    const links = all(el, '[data-testid="person-row"]')[2]!.querySelectorAll('a');
    expect(Array.from(links).map((a) => a.getAttribute('href'))).toEqual([
      '/phlebotomists/m-4',
      'tel:+919876543210',
    ]);
    expect(text(el.querySelector('nav [aria-current="page"]'))).toBe('All phlebotomists');
  });

  it('shows who is on duty now, who is missing, and who is not active any more', async () => {
    const el = await open();
    await press(el, 'On duty now (2)');
    expect(rows(el)).toHaveLength(2);
    await press(el, 'Not here (1)');
    expect(rows(el)).toEqual(['Sunita RaoNo phone numberNot here: shift 6:00 AM to 2:00 PM']);
    await press(el, 'Not active (1)');
    expect(rows(el)).toEqual(['Kiran RaoNot active any moreNo phone number']);
  });

  it('finds people by name or phone, and says in which group they are', async () => {
    const el = await open();
    await type(el, 'input[type="search"]', '98765 43');
    expect(rows(el)).toEqual(['Ravi Kumar+919876543210On duty since 6:40 AM40 min late']);
    await type(el, 'input[type="search"]', 'kiran');
    expect(groups(el).map(([label]) => label)).toEqual([
      'Active (0)',
      'On duty now (0)',
      'Not here (0)',
      'Not active (1)',
    ]);
    expect(text(el)).toContain('Nobody here matches “kiran”.');
    await press(el, 'Not active (1)');
    expect(rows(el)).toHaveLength(1);
  });

  it('is asked again with Refresh, and keeps the list when that fails', async () => {
    const el = await open();
    api.get.mockReturnValue(answer(ASHA));
    await press(el, 'Refresh');
    expect(rows(el)).toHaveLength(1);
    api.get.mockReturnValue(throwError(() => new ApiClientError(503, 'down', 'Try later')));
    await press(el, 'Refresh');
    expect(text(el.querySelector('[role="alert"]'))).toBe('Try later');
    expect(rows(el)).toHaveLength(1);
  });

  it('says who adds people when there are none', async () => {
    api.get.mockReturnValue(answer());
    expect(text(await open())).toContain('A super admin adds them here.');
    TestBed.resetTestingModule();
    roles = ['super_admin'];
    expect(text(await open())).toContain('Add the first one with the button above.');
  });

  describe('adding a phlebotomist', () => {
    const dialog = (el: Element) => el.querySelector('app-create-member-modal [role="dialog"]')!;
    async function fill(el: Element): Promise<void> {
      await press(el, 'Add phlebotomist');
      await type(dialog(el), '#memberName', 'Sunita Rao');
      await type(dialog(el), '#memberEmail', 'sunita@example.test');
      await type(dialog(el), '#memberPassword', 'LongEnough123');
    }
    const created = (phone: string | null) =>
      of({
        kind: 'staff_member_created',
        operation_id: 'op-1',
        member: {
          member_id: 'm-9',
          display_name: 'Sunita Rao',
          email: 'sunita@example.test',
          roles: ['phlebotomist'],
          phone,
        },
      });

    it('is for super admins only', async () => {
      for (const role of ['booking_dispatch', 'finance']) {
        roles = [role];
        const el = await open();
        expect(button(el, 'Add phlebotomist')).toBeUndefined();
        expect(el.querySelector('app-create-member-modal')).toBeNull();
        TestBed.resetTestingModule();
      }
    });

    it('asks for name, phone, email and password, and sets the role by itself', async () => {
      roles = ['super_admin'];
      const el = await open();
      await fill(el);
      expect(text(dialog(el).querySelector('h3'))).toBe('Add phlebotomist');
      expect(all(dialog(el), 'input[type="checkbox"]')).toEqual([]);
      // The number cannot be added later, so it is needed now.
      expect(button(dialog(el), 'Add')!.disabled).toBe(true);
      await type(dialog(el), '#memberPhone', '98111 22233');

      api.post.mockReturnValue(created('+919811122233'));
      api.get.mockReturnValue(answer(ASHA, listed('m-9', 'Sunita Rao')));
      await press(dialog(el), 'Add');
      expect(api.post).toHaveBeenCalledExactlyOnceWith('/staff/members', {
        operation_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        display_name: 'Sunita Rao',
        email: 'sunita@example.test',
        phone: '+919811122233',
        initial_password: 'LongEnough123',
        roles: ['phlebotomist'],
      });
      expect(dialog(el)).toBeNull();
      expect(text(el.querySelector('[role="status"]'))).toBe(
        'Sunita Rao was added, and signs in to the phlebotomist app with sunita@example.test and the password that you chose.',
      );
      expect(rows(el)).toHaveLength(2);
    });

    it('says why nobody was added, and keeps the name and the email to correct them', async () => {
      roles = ['super_admin'];
      const el = await open();
      await fill(el);
      await type(dialog(el), '#memberPhone', '9811122233');
      api.post.mockReturnValue(
        of({ kind: 'staff_change_not_allowed', reason: 'account_exists', operation_id: 'op-1' }),
      );
      await press(dialog(el), 'Add');
      expect(text(dialog(el))).toContain('There is an account with this email already.');
      expect(dialog(el).querySelector<HTMLInputElement>('#memberEmail')!.value).toBe(
        'sunita@example.test',
      );
      expect(api.get).toHaveBeenCalledTimes(1);
    });

    it('says so when the phone number belongs to another account', async () => {
      roles = ['super_admin'];
      const el = await open();
      await fill(el);
      await type(dialog(el), '#memberPhone', '9811122233');
      api.post.mockReturnValue(created(null));
      await press(dialog(el), 'Add');
      expect(text(el.querySelector('[role="status"]'))).toContain(
        'The phone number was not saved: it belongs to another account already.',
      );
    });
  });
});
