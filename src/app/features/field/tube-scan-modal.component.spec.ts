import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from '../../../environments/environment';
import { TestBed } from '@angular/core/testing';
import { TubeScanModalComponent } from './tube-scan-modal.component';
import { FieldService, FieldVisit, StaffTube } from './services/field.service';

const tube = (code: string, order = 'a', attempt = 1): StaffTube => ({
  id: code,
  tube_code: code,
  order_id: order,
  attempt,
  patient_row_id: 'p',
  test_ordinal: 0,
  status: 'generated',
  created_at: '2026-10-20T00:00:00Z',
});
const visit = (order: string, tubes: StaffTube[], attempt = 1) =>
  ({ order_id: order, booking_ref: order, attempt, tubes }) as FieldVisit;

describe('Tube scan modal lifecycle', () => {
  const service = { generateTubes: vi.fn(), scanTubeCollection: vi.fn() };
  beforeEach(() => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({
      imports: [TubeScanModalComponent],
      providers: [{ provide: FieldService, useValue: service }],
    });
  });
  it('replaces the rendered bottle barcode on order and attempt change and clears it on close', async () => {
    const f = TestBed.createComponent(TubeScanModalComponent);
    f.componentRef.setInput('visible', true);
    f.componentRef.setInput(
      'visit',
      visit('a', [{ ...tube('FLT-AAAA-BBBB'), bottle_barcode: 'BOTTLE-AAA' }]),
    );
    await f.whenStable();
    f.detectChanges();
    expect(f.nativeElement.textContent).toContain('BOTTLE-AAA');
    f.componentRef.setInput(
      'visit',
      visit('b', [{ ...tube('FLT-CCCC-DDDD', 'b'), bottle_barcode: 'BOTTLE-CCC' }]),
    );
    await f.whenStable();
    f.detectChanges();
    expect(f.nativeElement.textContent).not.toContain('BOTTLE-AAA');
    expect(f.nativeElement.textContent).toContain('BOTTLE-CCC');
    f.componentRef.setInput('visit', visit('b', [], 2));
    await f.whenStable();
    f.detectChanges();
    f.nativeElement.querySelector('[aria-label="Close modal"]').click();
    f.detectChanges();
    expect(f.componentInstance.activeTubeForBarcode()).toBeNull();
    expect(f.nativeElement.querySelector('[role="dialog"]')).toBeNull();
  });
  it('ignores a generation result from a previously open visit', async () => {
    let resolve!: (value: any) => void;
    service.generateTubes.mockReturnValue(new Promise((r) => (resolve = r)));
    const f = TestBed.createComponent(TubeScanModalComponent);
    f.componentRef.setInput('visible', true);
    f.componentRef.setInput('visit', visit('a', []));
    await f.whenStable();
    f.detectChanges();
    Array.from(f.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>)
      .find((b) => b.textContent?.includes('Generate Sample'))!
      .click();
    expect(service.generateTubes).toHaveBeenCalledWith('a');
    f.componentRef.setInput('visit', visit('b', [], 2));
    f.detectChanges();
    resolve({ tubes: [tube('FLT-AAAA-BBBB')] });
    await f.whenStable();
    f.detectChanges();
    expect(f.componentInstance.tubes()).toEqual([]);
  });
  it.each(['close', 'destroy', 'visit change'])(
    'stops a late camera stream after %s',
    async (action) => {
      let resolve!: (stream: MediaStream) => void;
      const original = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
      const stop = vi.fn();
      Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: { getUserMedia: vi.fn(() => new Promise((r) => (resolve = r))) },
      });
      try {
        const f = TestBed.createComponent(TubeScanModalComponent);
        f.componentRef.setInput('visible', true);
        f.componentRef.setInput('visit', visit('a', [tube('FLT-AAAA-BBBB')]));
        await f.whenStable();
        f.detectChanges();
        const pending = f.componentInstance.startCamera();
        if (action === 'close') f.nativeElement.querySelector('[aria-label="Close modal"]').click();
        else if (action === 'destroy') f.destroy();
        else {
          f.componentRef.setInput('visit', visit('b', []));
          f.detectChanges();
        }
        resolve({ getTracks: () => [{ stop }] } as unknown as MediaStream);
        await pending;
        expect(stop).toHaveBeenCalledTimes(1);
        expect(f.componentInstance.cameraActive()).toBe(false);
        expect(service.scanTubeCollection).not.toHaveBeenCalled();
      } finally {
        if (original) Object.defineProperty(navigator, 'mediaDevices', original);
        else Reflect.deleteProperty(navigator, 'mediaDevices');
      }
    },
  );
});

// Independent fixed run-width fixture from ZXing 3.5.3 Code128Reader, Apache-2.0:
// https://github.com/zxing/zxing/blob/zxing-3.5.3/core/src/main/java/com/google/zxing/oned/Code128Reader.java
// Start B; F,L,T,-,1,2,3,4,-,5,6,7,Y; checksum 38; stop.
const label = 'FLT-1234-567Y'; // Valid Damm check character Y.
const runs = [
  '211214',
  '132311',
  '132131',
  '213311',
  '122132',
  '123221',
  '223211',
  '221132',
  '221231',
  '122132',
  '213212',
  '223112',
  '312131',
  '312113',
  '132311',
  '2331112',
];

describe('Tube labels and actual HTTP interactions', () => {
  beforeEach(() =>
    TestBed.configureTestingModule({
      imports: [TubeScanModalComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }),
  );
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const setup = async (tubes = [tube(label)]) => {
    const f = TestBed.createComponent(TubeScanModalComponent);
    f.componentRef.setInput('visible', true);
    f.componentRef.setInput('visit', visit('a', tubes));
    await f.whenStable();
    f.detectChanges();
    return f;
  };
  it('generates then scans through real controls, rejecting invalid, foreign and stale-attempt codes', async () => {
    const f = await setup([]),
      http = TestBed.inject(HttpTestingController);
    const click = (text: string) =>
      Array.from(f.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>)
        .find((b) => b.textContent?.includes(text))!
        .click();
    click('Generate Sample Tubes');
    const generated = http.expectOne(environment.apiUrl + '/staff/orders/a/tubes');
    generated.flush({ kind: 'tubes_generated', tubes: [tube(label)] });
    await f.whenStable();
    f.detectChanges();
    const input = async (value: string) => {
      const el = f.nativeElement.querySelector('#manual-tube-input');
      el.value = value;
      el.dispatchEvent(new Event('input'));
      await f.whenStable();
      f.detectChanges();
      click('Confirm');
      await f.whenStable();
      f.detectChanges();
    };
    await input('bad');
    expect(f.nativeElement.textContent).toContain('not a usable bottle barcode');
    await input('FLT-0000-0000');
    expect(f.nativeElement.textContent).toContain('does not belong');
    http.expectNone((r) => r.method === 'POST');
    await input('flt 1234 567y');
    const scan = http.expectOne(environment.apiUrl + '/staff/tubes/' + label + '/scan');
    scan.flush({ kind: 'tube_scanned', tube: { ...tube(label), status: 'scanned_at_collection' } });
    await f.whenStable();
    f.detectChanges();
    await vi.waitFor(() => {
      f.detectChanges();
      expect(f.nativeElement.textContent).toContain('scanned and confirmed');
    });
    f.componentRef.setInput('visit', visit('a', [tube('FLT-0000-0000', 'a', 2)], 2));
    await f.whenStable();
    f.detectChanges();
    await input(label);
    expect(f.nativeElement.textContent).toContain('does not belong');
    http.expectNone((r) => r.method === 'POST');
    http.verify();
  });
  const clickText = (f: { nativeElement: HTMLElement }, text: string) =>
    Array.from(f.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>)
      .find((b) => b.textContent?.includes(text))!
      .click();
  const typeAndConfirm = async (f: any, value: string) => {
    const el = f.nativeElement.querySelector('#manual-tube-input');
    el.value = value;
    el.dispatchEvent(new Event('input'));
    await f.whenStable();
    f.detectChanges();
    clickText(f, 'Confirm');
    await f.whenStable();
    f.detectChanges();
  };
  const tapRow = async (f: any, index: number) => {
    (f.nativeElement.querySelectorAll('[data-testid="tube-row"]')[index] as HTMLElement).click();
    await f.whenStable();
    f.detectChanges();
  };
  const settle = async (f: any) => {
    await f.whenStable();
    f.detectChanges();
  };

  it('links a bottle barcode only after the collector taps the tube and confirms its patient and test', async () => {
    const f = await setup([]),
      http = TestBed.inject(HttpTestingController);
    clickText(f, 'Generate Sample Tubes');
    http.expectOne(environment.apiUrl + '/staff/orders/a/tubes').flush({
      kind: 'tubes_generated',
      tubes: [{ ...tube(label), patient_label: 'Asha (FRM-1)', test_name: 'CBC' }],
    });
    await settle(f);
    expect(f.nativeElement.textContent).toContain('Waiting for bottle');
    expect(f.nativeElement.textContent).toContain('Asha (FRM-1) · CBC');
    // Nothing is preselected after generation.
    expect(f.componentInstance.activeTubeForBarcode()).toBeNull();
    const row = f.nativeElement.querySelector('[data-testid="tube-row"]') as HTMLElement;
    expect(row.className).not.toContain('border-primary-500');

    // A bottle scanned with no tube tapped is held, never linked.
    await typeAndConfirm(f, ' ab 123456 ');
    http.expectNone((r) => r.method === 'POST');
    expect(f.nativeElement.textContent).toContain(
      'Bottle AB123456 scanned. Now tap the patient and test it is for.',
    );

    // Tapping the tube asks to check the patient and test; still no request.
    await tapRow(f, 0);
    expect(f.nativeElement.textContent).toContain('Link bottle AB123456 to Asha (FRM-1) · CBC?');
    expect(f.nativeElement.textContent).toContain('Yes, link bottle');
    expect(f.nativeElement.textContent).toContain('Cancel');
    http.expectNone((r) => r.method === 'POST');

    clickText(f, 'Yes, link bottle');
    const scan = http.expectOne(environment.apiUrl + '/staff/tubes/' + label + '/scan');
    expect(scan.request.body).toEqual({ barcode: 'AB123456' });
    scan.flush({
      kind: 'tube_scanned',
      tube: {
        ...tube(label),
        bottle_barcode: 'AB123456',
        status: 'scanned_at_collection',
        patient_label: 'Asha (FRM-1)',
        test_name: 'CBC',
      },
    });
    await f.whenStable();
    await vi.waitFor(() => {
      f.detectChanges();
      expect(f.nativeElement.textContent).toContain(
        'Bottle AB123456 linked to Asha (FRM-1) · CBC.',
      );
    });
    expect(f.nativeElement.textContent).toContain('Bottle linked');
    expect(f.componentInstance.activeTubeForBarcode()).toBeNull();
    expect(f.componentInstance.pendingBottle()).toBeNull();
    http.verify();
  });

  it('two people in reverse order: each bottle goes to the tube tapped and confirmed, with no auto-advance', async () => {
    const a = { ...tube('FLT-AAAA-AAAA'), patient_label: 'Asha', test_name: 'CBC' };
    const b = {
      ...tube('FLT-BBBB-BBBB'),
      patient_row_id: 'q',
      patient_label: 'Ravi',
      test_name: 'LFT',
    };
    const f = await setup([a, b]),
      http = TestBed.inject(HttpTestingController);
    expect(f.componentInstance.activeTubeForBarcode()).toBeNull();

    await tapRow(f, 1);
    await typeAndConfirm(f, 'BOTTLE-0002');
    expect(f.nativeElement.textContent).toContain('Link bottle BOTTLE-0002 to Ravi · LFT?');
    http.expectNone((r) => r.method === 'POST');
    clickText(f, 'Yes, link bottle');
    const scanB = http.expectOne(environment.apiUrl + '/staff/tubes/FLT-BBBB-BBBB/scan');
    expect(scanB.request.body).toEqual({ barcode: 'BOTTLE-0002' });
    scanB.flush({
      kind: 'tube_scanned',
      tube: { ...b, bottle_barcode: 'BOTTLE-0002', status: 'scanned_at_collection' },
    });
    await vi.waitFor(() => {
      f.detectChanges();
      expect(f.nativeElement.textContent).toContain('Bottle BOTTLE-0002 linked to Ravi · LFT.');
    });
    // The selection is cleared, not moved on to Asha.
    expect(f.componentInstance.activeTubeForBarcode()).toBeNull();

    await typeAndConfirm(f, 'BOTTLE-0001');
    http.expectNone((r) => r.method === 'POST');
    expect(f.nativeElement.textContent).toContain(
      'Bottle BOTTLE-0001 scanned. Now tap the patient and test it is for.',
    );
    await tapRow(f, 0);
    expect(f.nativeElement.textContent).toContain('Link bottle BOTTLE-0001 to Asha · CBC?');

    // Cancel sends nothing and drops the pending bottle.
    clickText(f, 'Cancel');
    await settle(f);
    http.expectNone((r) => r.method === 'POST');
    expect(f.componentInstance.pendingBottle()).toBeNull();
    expect(f.nativeElement.textContent).not.toContain('Link bottle BOTTLE-0001');

    await typeAndConfirm(f, 'BOTTLE-0001');
    expect(f.nativeElement.textContent).toContain('Link bottle BOTTLE-0001 to Asha · CBC?');
    clickText(f, 'Yes, link bottle');
    const scanA = http.expectOne(environment.apiUrl + '/staff/tubes/FLT-AAAA-AAAA/scan');
    expect(scanA.request.body).toEqual({ barcode: 'BOTTLE-0001' });
    scanA.flush({
      kind: 'tube_scanned',
      tube: { ...a, bottle_barcode: 'BOTTLE-0001', status: 'scanned_at_collection' },
    });
    await vi.waitFor(() => {
      f.detectChanges();
      expect(f.nativeElement.textContent).toContain('Bottle BOTTLE-0001 linked to Asha · CBC.');
    });
    http.verify();
  });

  it('a tube that already has a bottle never becomes the target, and closing or changing the visit drops the pending bottle', async () => {
    const linked = {
      ...tube('FLT-AAAA-AAAA'),
      patient_label: 'Asha',
      test_name: 'CBC',
      bottle_barcode: 'BOTTLE-0009',
      status: 'scanned_at_collection' as const,
    };
    const waiting = { ...tube('FLT-BBBB-BBBB'), patient_label: 'Ravi', test_name: 'LFT' };
    const f = await setup([linked, waiting]),
      http = TestBed.inject(HttpTestingController);

    await typeAndConfirm(f, 'BOTTLE-0003');
    await tapRow(f, 0);
    expect(f.componentInstance.pendingBottle()).toEqual({ barcode: 'BOTTLE-0003', tube: null });
    expect(f.nativeElement.textContent).not.toContain('Link bottle BOTTLE-0003');
    expect(f.nativeElement.textContent).not.toContain('Yes, link bottle');

    f.componentRef.setInput('visit', visit('b', [waiting]));
    await settle(f);
    expect(f.componentInstance.pendingBottle()).toBeNull();

    await typeAndConfirm(f, 'BOTTLE-0004');
    expect(f.componentInstance.pendingBottle()).not.toBeNull();
    f.nativeElement.querySelector('[aria-label="Close modal"]').click();
    await settle(f);
    expect(f.componentInstance.pendingBottle()).toBeNull();
    http.expectNone((r) => r.method === 'POST');
    http.verify();
  });
  it('uses the native detector fixture and stops tracks after a successful scan', async () => {
    let frame: FrameRequestCallback | undefined;
    const stop = vi.fn();
    const original = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop }] }) },
    });
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frame = callback;
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    class Detector {
      static getSupportedFormats = async () => ['code_128'];
      detect = vi.fn().mockResolvedValue([{ rawValue: label }]);
    }
    vi.stubGlobal('BarcodeDetector', Detector);
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    try {
      const f = await setup();
      await Promise.resolve();
      f.detectChanges();
      Array.from(f.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>)
        .find((b) => b.textContent?.includes('Scan Barcode with Camera'))!
        .click();
      await f.whenStable();
      f.detectChanges();
      const video = f.nativeElement.querySelector('video');
      Object.defineProperty(video, 'readyState', { configurable: true, value: 2 });
      await new Promise((r) => setTimeout(r, 60));
      expect(frame).toBeDefined();
      frame!(0);
      await Promise.resolve();
      await Promise.resolve();
      const http = TestBed.inject(HttpTestingController);
      const scan = http.expectOne(environment.apiUrl + '/staff/tubes/' + label + '/scan');
      scan.flush({
        kind: 'tube_scanned',
        tube: { ...tube(label), status: 'scanned_at_collection' },
      });
      await f.whenStable();
      f.detectChanges();
      expect(stop).toHaveBeenCalledTimes(1);
      expect(f.componentInstance.cameraActive()).toBe(false);
      await vi.waitFor(() => {
        f.detectChanges();
        expect(f.nativeElement.textContent).toContain('scanned and confirmed');
      });
      http.verify();
    } finally {
      if (original) Object.defineProperty(navigator, 'mediaDevices', original);
      else Reflect.deleteProperty(navigator, 'mediaDevices');
    }
  });
  it('shows typing fallback on permission refusal', async () => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockRejectedValue(new DOMException('Denied', 'NotAllowedError')),
      },
    });
    vi.stubGlobal(
      'BarcodeDetector',
      class {
        static getSupportedFormats = async () => ['code_128'];
      },
    );
    try {
      const f = await setup();
      await Promise.resolve();
      f.detectChanges();
      Array.from(f.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>)
        .find((b) => b.textContent?.includes('Scan Barcode with Camera'))!
        .click();
      await vi.waitFor(() => {
        f.detectChanges();
        expect(f.nativeElement.textContent).toContain('Camera permission denied');
      });
      expect(f.nativeElement.querySelector('#manual-tube-input')).not.toBeNull();
      expect(f.componentInstance.cameraActive()).toBe(false);
    } finally {
      if (original) Object.defineProperty(navigator, 'mediaDevices', original);
      else Reflect.deleteProperty(navigator, 'mediaDevices');
    }
  });

  it('tells two people apart whose names start with the same word, also after a reload (audit STAFF-1)', async () => {
    const f = TestBed.createComponent(TubeScanModalComponent);
    f.componentRef.setInput('visible', true);
    // As a visit sends them: no name and no test on the tube itself.
    const of = (code: string, row: string, test_ordinal: number) => ({
      ...tube(code),
      patient_row_id: row,
      patient_label: undefined,
      test_name: undefined,
      test_ordinal,
    });
    f.componentRef.setInput('visit', {
      ...visit('a', [of('FLT-AAAA-AAAA', 'p1', 0), of('FLT-BBBB-BBBB', 'p2', 1)]),
      tests: [
        { position: 0, item_name: 'CBC', patient_row_id: 'p1' },
        { position: 1, item_name: 'CBC', patient_row_id: 'p2' },
      ],
      patients: [
        {
          patient_row_id: 'p1',
          patient_code: 'FRM-1',
          first_name: 'K.',
          name: 'K. Ramesh',
          relation: 'self',
          age_years: 45,
          gender: 'male',
        },
        {
          patient_row_id: 'p2',
          patient_code: 'FRM-2',
          first_name: 'K.',
          name: 'K. Suresh',
          relation: 'brother',
          age_years: 41,
          gender: 'male',
        },
      ],
    } as FieldVisit);
    await f.whenStable();
    f.detectChanges();
    const rows = [...f.nativeElement.querySelectorAll('[data-testid="tube-row"]')] as HTMLElement[];
    expect(rows[0]!.textContent).toContain('K. Ramesh (FRM-1, 45 y, male) · CBC');
    expect(rows[1]!.textContent).toContain('K. Suresh (FRM-2, 41 y, male) · CBC');

    rows[1]!.click();
    f.componentInstance.manualCodeInput.set('AB123456');
    await f.componentInstance.onManualSubmit();
    f.detectChanges();
    expect(f.nativeElement.textContent).toContain(
      'Link bottle AB123456 to K. Suresh (FRM-2, 41 y, male) · CBC?',
    );
  });
});
