import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient, ApiClientError } from '../../../core/api/api-client.service';
import { StaffStateService } from '../../../core/state/staff-state.service';
import { clearDarkEdges, packInk, readSignaturePhoto } from '../domain/signature-ink';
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

  async function mount(explicit = true, { partner = false, title = profile.signature_title } = {}) {
    const user = signal('doctor');
    const staff = {
      currentUserId: user,
      hasExplicitRole: () => explicit,
      isPartnerLab: () => partner,
      setDisplayName: vi.fn(),
    };
    const api = {
      get: vi.fn().mockReturnValue(of({ ...profile, signature_title: title })),
      post: vi.fn().mockReturnValue(of({ revision: 1 })),
      patch: vi.fn(),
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
    const el = fixture.nativeElement as HTMLElement;
    const type = (name: string, value: string) => {
      const box = el.querySelector<HTMLInputElement>(`input[name=${name}]`)!;
      box.value = value;
      box.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    return { fixture, component: fixture.componentInstance, user, api, ctx, staff, el, type };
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

  it('binds upload and draw to a single self-only save', async () => {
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

  describe('the details under the signature', () => {
    const button = (el: HTMLElement) =>
      [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Save details'));

    it('shows them while typing and sends only the lines that changed', async () => {
      const { fixture, api, staff, el, type } = await mount();
      const values = [...el.querySelectorAll<HTMLInputElement>('input[type=text]')].map(
        (box) => box.value,
      );
      expect(values).toEqual(['Dr Example', 'MD Pathology', 'Consultant Pathologist', 'TEST']);
      expect(button(el)!.disabled).toBe(true);

      type('name', ' Dr Asha Example ');
      type('role', 'Head of the laboratory');
      expect(el.querySelector('aside h2')!.textContent).toContain('Preview with your changes');
      expect(el.querySelector('aside .font-bold')!.textContent).toContain('Dr Asha Example');
      const saved = {
        display_name: 'Dr Asha Example',
        signature_title: 'MD Pathology\nHead of the laboratory',
        registration_no: 'TEST',
      };
      api.patch.mockReturnValue(of(saved));
      button(el)!.click();
      await fixture.whenStable();
      fixture.detectChanges();
      expect(api.patch).toHaveBeenCalledExactlyOnceWith(
        '/staff/me/signature',
        {
          expected_user_id: 'doctor',
          display_name: saved.display_name,
          signature_title: saved.signature_title,
        },
        { idempotent: true },
      );
      expect(staff.setDisplayName).toHaveBeenCalledWith('Dr Asha Example');
      expect(el.textContent).toContain('Details saved.');
      expect(el.querySelector('aside h2')!.textContent).toContain('Current report preview');
      expect(button(el)!.disabled).toBe(true);
    });

    it('asks for what is missing, and keeps the text when the server refuses it', async () => {
      const { component, api, el, type, fixture } = await mount();
      type('qualifications', ' ');
      await component.saveDetails();
      fixture.detectChanges();
      expect(el.querySelector('aside [role=alert]')!.textContent).toContain('qualifications');
      type('qualifications', 'MBBS');
      type('registrationNo', 'KMC_1');
      await component.saveDetails();
      expect(component.detailsError()).toContain('registration number');
      type('registrationNo', 'KMC 1');
      type('role', 'r'.repeat(118));
      await component.saveDetails();
      expect(component.detailsError()).toContain('120');
      expect(api.patch).not.toHaveBeenCalled();
      type('role', 'Médecin');
      api.patch.mockReturnValue(
        throwError(
          () => new ApiClientError(422, 'unsupported_pdf_text', 'Reports cannot print é.'),
        ),
      );
      await component.saveDetails();
      fixture.detectChanges();
      expect(el.querySelector('aside [role=alert]')!.textContent).toContain('cannot print é');
      expect(component.form().role).toBe('Médecin');
    });

    it('keeps unsaved details when the signature is saved, and a title with more lines as it is', async () => {
      const title = 'MBBS\nMD Pathology\nConsultant';
      const { component, api, el, type } = await mount(true, { title });
      expect(el.querySelector('aside .whitespace-pre-line')!.textContent).toBe(title);
      type('name', 'Dr New');
      component.pending.set(drawnInk());
      await component.save();
      expect(component.form().name).toBe('Dr New');
      api.patch.mockReturnValue(
        of({ display_name: 'Dr New', signature_title: title, registration_no: 'TEST' }),
      );
      await component.saveDetails();
      expect(api.patch.mock.calls[0][1]).toEqual({
        expected_user_id: 'doctor',
        display_name: 'Dr New',
      });
      expect(component.profile()).toMatchObject({ revision: 1, display_name: 'Dr New' });
    });

    it('stays with the lab administrator in a partner lab', async () => {
      const { el } = await mount(true, { partner: true });
      expect(el.querySelector('input[type=text]')).toBeNull();
      expect(button(el)).toBeUndefined();
      expect(el.textContent).toContain('My lab → Staff → Credentials');
      expect(el.textContent).toContain('Dr Example');
    });
  });

  describe('the dark edge of a photo', () => {
    const [width, height] = [400, 160];
    type Box = [x: number, y: number, w: number, h: number];
    const paint = (...boxes: Box[]) => {
      const ink = new Uint8Array(width * height);
      for (const [x, y, w, h] of boxes)
        for (let row = y; row < y + h; row++) ink.fill(1, row * width + x, row * width + x + w);
      return ink;
    };
    const cleared = (ink: Uint8Array) => {
      const copy = ink.slice();
      clearDarkEdges(copy, width, height);
      return copy;
    };
    const strokes: Box[] = [
      [60, 30, 120, 4],
      [100, 30, 4, 60],
    ];

    it('leaves out a band along the bottom, also where it is uneven and gets thinner', () => {
      const band = Array.from({ length: 340 }, (_, i): Box => {
        const deep = Math.min(4 + i, 26 + (i % 7));
        return [60 + i, height - deep, 1, deep];
      });
      expect(cleared(paint(...strokes, ...band))).toEqual(paint(...strokes));
    });

    it('leaves out the table around a sheet and the corner of a turned sheet', () => {
      const table: Box[] = [
        [0, 0, width, 20],
        [0, 140, width, 20],
        [0, 0, 30, height],
        [360, 0, 40, height],
      ];
      expect(cleared(paint(...strokes, ...table))).toEqual(paint(...strokes));
      const wedge = Array.from({ length: 120 }, (_, i): Box => {
        const deep = Math.ceil(i / 2);
        return [280 + i, height - deep, 1, deep];
      });
      expect(cleared(paint(...strokes, ...wedge))).toEqual(paint(...strokes));
    });

    it('leaves out two dark sides that meet at a slant', () => {
      const right = Array.from({ length: height }, (_, y): Box => {
        const deep = 60 - Math.round(y / 5);
        return [width - deep, y, deep, 1];
      });
      const result = cleared(paint(...strokes, ...right, [0, 130, width, 30]));
      expect(result).toEqual(paint(...strokes));
    });

    it('leaves out a thin strip that runs into a corner', () => {
      const strip = Array.from({ length: 200 }, (_, x): Box => {
        const deep = 8 - Math.floor(x / 25);
        return [x, height - deep, 1, deep];
      });
      expect(cleared(paint(...strokes, ...strip))).toEqual(paint(...strokes));
    });

    it('keeps strokes that run off the photo or lie along its edge', () => {
      const throughCorner = Array.from({ length: 30 }, (_, i): Box => [i, i, 6, 1]);
      const signature = paint(
        ...strokes,
        ...throughCorner,
        [20, 154, 360, 6],
        [200, 20, 8, 140],
        [0, 60, 90, 5],
      );
      expect(cleared(signature)).toEqual(signature);
    });

    it('keeps the part of a stroke that is above the band', () => {
      const result = cleared(paint([200, 40, 6, 120], [0, 130, width, 30]));
      const left = paint([200, 40, 6, 120]).slice(0, 115 * width);
      expect(result.slice(0, 115 * width)).toEqual(left);
      expect(result.slice(115 * width).some(Boolean)).toBe(false);
    });
  });
});
