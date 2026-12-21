import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient, ApiClientError } from '../../../core/api/api-client.service';
import { StaffStateService } from '../../../core/state/staff-state.service';
import { packInk, readSignaturePhoto } from '../domain/signature-ink';
import { MySignatureComponent } from './my-signature.component';

const profile = {
  user_id: 'doctor',
  revision: 0,
  ink: null,
  display_name: 'Dr Example',
  signature_title: 'MD Pathology\nConsultant Pathologist',
  registration_no: 'TEST',
};

function drawnInk(): string {
  const pixels = new Uint8ClampedArray(480 * 160 * 4);
  for (let x = 30; x < 440; x++) pixels[(x + 480 * (15 + Math.floor(x / 4))) * 4 + 3] = 255;
  return packInk(pixels)!;
}

describe('My signature', () => {
  afterEach(() => vi.restoreAllMocks());

  async function mount(explicit = true) {
    const user = signal('doctor');
    const staff = {
      currentUserId: user,
      hasExplicitRole: () => explicit,
      isPartnerLab: () => false,
    };
    const api = {
      get: vi.fn().mockReturnValue(of(profile)),
      post: vi.fn().mockReturnValue(of({ revision: 1 })),
    };
    const ctx = {
      clearRect: vi.fn(),
      putImageData: vi.fn(),
      createImageData: () => ({ data: new Uint8ClampedArray(480 * 160 * 4) }),
    };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);
    await TestBed.configureTestingModule({
      imports: [MySignatureComponent],
      providers: [
        provideRouter([]),
        { provide: StaffStateService, useValue: staff },
        { provide: ApiClient, useValue: api },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(MySignatureComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance, user, api, ctx };
  }

  it('packs a fixed-size ink mask and rejects blank, solid and malformed input', () => {
    const ink = drawnInk();
    expect(ink).toHaveLength(12800);
    expect(atob(ink).length).toBe(9600);
    // Row 22 contains exactly x=30 and x=31, the two low bits of byte 3.
    expect(atob(ink).charCodeAt(22 * 60 + 3)).toBe(0b00000011);
    expect(atob(ink).charCodeAt(23 * 60 + 4)).toBe(0b11110000);
    const pixels = new Uint8ClampedArray(480 * 160 * 4);
    expect(packInk(pixels)).toBeNull();
    expect(packInk(pixels.fill(255))).toBeNull();
    expect(packInk(pixels.slice(1))).toBeNull();
  });

  it('refuses non-raster and oversized uploads before decoding', async () => {
    await expect(
      readSignaturePhoto(new File(['fake'], 'bad.svg', { type: 'image/svg+xml' })),
    ).rejects.toThrow();
    await expect(
      readSignaturePhoto({ type: 'image/jpeg', size: 8 * 1024 * 1024 + 1 } as File),
    ).rejects.toThrow();
  });

  it('binds upload and draw to a single self-only save with no editable credentials', async () => {
    const { fixture, component, api, ctx } = await mount();
    expect(api.get).toHaveBeenCalledWith('/staff/me/signature');
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Dr Example');
    expect(el.textContent).toContain('Consultant Pathologist');
    expect(el.querySelector('input[type=file]')?.getAttribute('accept')).toBe(
      'image/png,image/jpeg',
    );
    expect(el.querySelector('ui-button button')?.hasAttribute('disabled')).toBe(true);
    component.pending.set(drawnInk());
    component.switchMode('draw');
    expect(component.pending()).toBeNull();
    component.pending.set(drawnInk());
    const first = component.save();
    await component.save();
    await first;
    fixture.detectChanges();
    expect(api.post).toHaveBeenCalledExactlyOnceWith(
      '/staff/me/signature',
      {
        expected_user_id: 'doctor',
        expected_revision: 0,
        ink: drawnInk(),
      },
      { idempotent: true },
    );
    expect(component.profile()?.revision).toBe(1);
    expect(component.pending()).toBeNull();
    expect(ctx.putImageData).toHaveBeenCalledOnce();
    expect(el.textContent).toContain('Signature saved');
  });

  it('shows no ink or settings without the explicit role', async () => {
    const { fixture, api } = await mount(false);
    expect(api.get).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('canvas')).toBeNull();
  });

  it('removes the private preview and prevents submission after an account switch', async () => {
    const { fixture, user, component, api } = await mount();
    component.pending.set(drawnInk());
    user.set('other');
    fixture.detectChanges();
    await component.save();
    expect(api.post).not.toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).not.toContain('Dr Example');
    expect(fixture.nativeElement.querySelector('canvas')).toBeNull();
  });

  it('requires a fresh read on a stale replacement', async () => {
    const { component, api, fixture } = await mount();
    api.post.mockReturnValue(
      throwError(() => new ApiClientError(409, 'signature_changed', 'Reload')),
    );
    component.pending.set(drawnInk());
    await component.save();
    await component.save();
    fixture.detectChanges();
    expect(component.stale()).toBe(true);
    expect(fixture.nativeElement.querySelector('section').hidden).toBe(true);
    expect(fixture.nativeElement.querySelector('[role=alert]').textContent).toContain(
      'Reload signature',
    );
    expect(api.post).toHaveBeenCalledOnce();
    await component.load();
    expect(component.stale()).toBe(false);
    expect(component.pending()).toBeNull();
  });
});
