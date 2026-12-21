import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PdfPagesComponent, PdfSource } from './pdf-pages.component';
import { PdfDisplayError, PdfRendererService } from './pdf-renderer.service';

type Draw = PdfRendererService['draw'];

describe('PdfPagesComponent', () => {
  let fixture: ComponentFixture<PdfPagesComponent>;
  /** Every running draw, finished by hand. */
  let runs: {
    url: string;
    signal: AbortSignal;
    page: (n: number, of: number) => void;
    finish: () => void;
    fail: (error: unknown) => void;
  }[];
  let shown: PdfSource[];
  let failed: { source: PdfSource; message: string }[];

  const el = () => fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const show = async (source: PdfSource) => {
    fixture.componentRef.setInput('source', source);
    fixture.detectChanges();
    await settle();
  };

  beforeEach(async () => {
    runs = [];
    shown = [];
    failed = [];
    const draw: Draw = (url, signal, onPage) =>
      new Promise<void>((finish, fail) => {
        runs.push({
          url,
          signal,
          page: (n, of) => onPage(document.createElement('canvas'), n, of),
          finish,
          fail,
        });
      });
    TestBed.configureTestingModule({
      imports: [PdfPagesComponent],
      providers: [{ provide: PdfRendererService, useValue: { draw } }],
    });
    fixture = TestBed.createComponent(PdfPagesComponent);
    fixture.componentRef.setInput('label', 'Report PDF');
    fixture.componentInstance.shown.subscribe((source) => shown.push(source));
    fixture.componentInstance.failed.subscribe((failure) => failed.push(failure));
  });

  it('says that the PDF is shown only after the last page', async () => {
    const a = { url: 'a.pdf' };
    await show(a);
    runs[0]!.page(1, 2);
    await settle();
    expect(shown).toEqual([]);
    expect(el().textContent).toContain('Loading the pages');

    runs[0]!.page(2, 2);
    runs[0]!.finish();
    await settle();
    expect(shown).toEqual([a]);
    expect(el().textContent).toContain('2 pages');
    expect(el().querySelector('canvas')?.getAttribute('aria-label')).toBe('Page 1 of 2');
  });

  it('a failure takes the half-drawn pages away and says why', async () => {
    const a = { url: 'a.pdf' };
    await show(a);
    runs[0]!.page(1, 2);
    runs[0]!.fail(new PdfDisplayError('link'));
    await settle();
    expect(shown).toEqual([]);
    expect(failed).toEqual([{ source: a, message: expect.stringContaining('does not work') }]);
    expect(el().querySelectorAll('canvas')).toHaveLength(0);
  });

  it('another PDF stops the first: its late pages and its late end count for nothing', async () => {
    const [a, b] = [{ url: 'a.pdf' }, { url: 'b.pdf' }];
    await show(a);
    await show(b);
    expect(runs[0]!.signal.aborted).toBe(true);
    runs[0]!.page(1, 1);
    runs[0]!.finish();
    await settle();
    expect(shown).toEqual([]);
    expect(el().querySelectorAll('canvas')).toHaveLength(0);

    runs[1]!.finish();
    await settle();
    expect(shown).toEqual([b]);
  });

  it('a new source with the same address is loaded again', async () => {
    await show({ url: 'a.pdf' });
    runs[0]!.finish();
    await settle();
    const again = { url: 'a.pdf' };
    await show(again);
    expect(runs).toHaveLength(2);
    runs[1]!.finish();
    await settle();
    expect(shown[1]).toBe(again);
  });

  it('closing the window stops the work and reports nothing', async () => {
    await show({ url: 'a.pdf' });
    fixture.destroy();
    expect(runs[0]!.signal.aborted).toBe(true);
    runs[0]!.fail(new Error('gone'));
    await Promise.resolve();
    expect(failed).toEqual([]);
  });

  it('can be made larger', async () => {
    await show({ url: 'a.pdf' });
    el().querySelector<HTMLButtonElement>('button[aria-label="Larger"]')!.click();
    await settle();
    expect(el().textContent).toContain('150%');
    expect(el().querySelector<HTMLElement>('[role="region"] > div')!.style.width).toBe('150%');
  });
});
