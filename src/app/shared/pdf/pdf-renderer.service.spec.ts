import { TestBed } from '@angular/core/testing';
import { PdfDisplayError, PdfRendererService } from './pdf-renderer.service';

/** A fake pdf.js: what each page does, and which pictures it could not read. */
interface FakePage {
  render?: () => Promise<void>;
  objs?: [string, unknown][];
  commonObjs?: [string, unknown][];
  size?: [number, number];
}

const named = (name: string) => Object.assign(new Error(name), { name });

describe('PdfRendererService', () => {
  let service: PdfRendererService;
  let fetchSpy: ReturnType<typeof vi.fn>;
  let open: () => Promise<unknown>;
  const getDocument = vi.fn();
  const destroy = vi.fn(async () => undefined);
  const worker = { workerSrc: '' };

  const pdf = (pages: FakePage[]) => ({
    numPages: pages.length,
    getPage: async (number: number) => {
      const page = pages[number - 1]!;
      const [width, height] = page.size ?? [595, 842];
      return {
        objs: page.objs ?? [],
        commonObjs: page.commonObjs ?? [],
        getViewport: ({ scale }: { scale: number }) => ({
          width: width * scale,
          height: height * scale,
        }),
        render: () => ({ promise: page.render?.() ?? Promise.resolve() }),
        cleanup: () => undefined,
      };
    },
  });
  const draw = (signal = new AbortController().signal) => {
    const canvases: HTMLCanvasElement[] = [];
    const done = service.draw('https://files.example/r.pdf?token=t', signal, (canvas) =>
      canvases.push(canvas),
    );
    return { canvases, done };
  };
  const problemOf = async (run: Promise<void>) => {
    const error = await run.then(
      () => null,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(PdfDisplayError);
    return (error as PdfDisplayError).problem;
  };

  beforeEach(() => {
    getDocument.mockReset();
    destroy.mockClear();
    open = async () => pdf([{}]);
    getDocument.mockImplementation(() => ({ promise: open(), destroy }));
    fetchSpy = vi.fn(async () => new Response(new Uint8Array([37, 80, 68, 70])));
    vi.stubGlobal('fetch', fetchSpy);
    service = TestBed.inject(PdfRendererService);
    vi.spyOn(
      service as unknown as { importLibrary: () => Promise<unknown> },
      'importLibrary',
    ).mockResolvedValue({ getDocument, GlobalWorkerOptions: worker, version: '9.9' });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('draws every page, in order, and then lets go of the file', async () => {
    open = async () => pdf([{}, {}, {}]);
    const { canvases, done } = draw();
    await done;
    expect(canvases).toHaveLength(3);
    expect(canvases[0]!.width).toBe(1600);
    expect(destroy).toHaveBeenCalled();
  });

  it('asks for the file afresh, without cookies, and never leaves out a damaged part', async () => {
    await draw().done;
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://files.example/r.pdf?token=t',
      expect.objectContaining({ cache: 'no-store', credentials: 'omit' }),
    );
    const options = getDocument.mock.calls[0]![0];
    expect(options).toMatchObject({ stopAtErrors: true });
    // Own copies of the viewer files, under the address of the admin: nothing comes from a CDN.
    for (const address of [options.wasmUrl, options.standardFontDataUrl, worker.workerSrc]) {
      expect(new URL(address).origin).toBe(new URL(document.baseURI).origin);
    }
  });

  it.each([400, 401, 403, 404])('an expired link (%i) is a dead link', async (status) => {
    fetchSpy.mockResolvedValue(new Response('{"error":"InvalidJWT"}', { status }));
    expect(await problemOf(draw().done)).toBe('link');
    expect(getDocument).not.toHaveBeenCalled();
  });

  it('a file store that is down, or no internet', async () => {
    fetchSpy.mockResolvedValue(new Response('', { status: 503 }));
    expect(await problemOf(draw().done)).toBe('network');
    fetchSpy.mockRejectedValue(new TypeError('Failed to fetch'));
    expect(await problemOf(draw().done)).toBe('network');
  });

  it('a file that is no PDF, and a PDF with a password', async () => {
    open = async () => Promise.reject(named('InvalidPDFException'));
    expect(await problemOf(draw().done)).toBe('file');
    open = async () => Promise.reject(named('PasswordException'));
    expect(await problemOf(draw().done)).toBe('file');
    open = async () => pdf([]);
    expect(await problemOf(draw().done)).toBe('file');
  });

  it('a viewer that cannot start is not the fault of the file', async () => {
    open = async () => Promise.reject(new Error('Setting up fake worker failed'));
    expect(await problemOf(draw().done)).toBe('viewer');
  });

  it('one page that fails means that the PDF is not shown', async () => {
    open = async () => pdf([{}, { render: () => Promise.reject(new Error('bad stream')) }, {}]);
    const { canvases, done } = draw();
    expect(await problemOf(done)).toBe('file');
    expect(canvases).toHaveLength(2);
    expect(destroy).toHaveBeenCalled();
  });

  it('a picture that could not be read means that the PDF is not shown (a scan would be blank)', async () => {
    open = async () => pdf([{ objs: [['img_p0_1', null]] }]);
    expect(await problemOf(draw().done)).toBe('file');
    open = async () => pdf([{ commonObjs: [['g_d0_img_p0_1', null]] }]);
    expect(await problemOf(draw().done)).toBe('file');
    open = async () => pdf([{ objs: [['img_p0_1', { width: 1 }]] }]);
    await draw().done;
  });

  it('a long report gets smaller pages, so that the computer keeps up', async () => {
    open = async () => pdf(Array.from({ length: 40 }, () => ({})));
    const { canvases, done } = draw();
    await done;
    const pixels = canvases.reduce((sum, c) => sum + c.width * c.height, 0);
    expect(pixels).toBeLessThanOrEqual(40_000_000);
    expect(canvases[0]!.width).toBeGreaterThan(800);
  });

  it('stops when the window is closed: no page after that, and no error text', async () => {
    const run = new AbortController();
    open = async () => pdf([{ render: async () => run.abort() }, {}]);
    const { canvases, done } = draw(run.signal);
    const error = await done.catch((e: unknown) => e);
    expect(error).not.toBeInstanceOf(PdfDisplayError);
    expect((error as Error).name).toBe('AbortError');
    expect(canvases).toHaveLength(1);
    expect(destroy).toHaveBeenCalled();
  });
});
