import { DOCUMENT, Injectable, inject } from '@angular/core';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

type PdfLibrary = Pick<typeof import('pdfjs-dist'), 'getDocument' | 'GlobalWorkerOptions'> & {
  version: string;
};

export type PdfProblem = 'link' | 'network' | 'file' | 'viewer';

const PROBLEM_TEXT: Record<PdfProblem, string> = {
  link: 'The link to this PDF does not work any more. Load the preview again.',
  network:
    'The PDF could not be downloaded. Check the internet connection and load the preview again.',
  file: 'This PDF could not be shown completely. Load the preview again. If that does not help, the report must be uploaded again as a new PDF.',
  viewer: 'The PDF viewer could not start. Refresh this page and open the report again.',
};

/** The PDF is not on the screen, with a text for staff that says what to do. */
export class PdfDisplayError extends Error {
  constructor(readonly problem: PdfProblem) {
    super(PROBLEM_TEXT[problem]);
    this.name = 'PdfDisplayError';
  }
}

/** Wide enough to read small print on a sharp screen, also when zoomed in. */
const MAX_PAGE_WIDTH = 1600;
/** All pages of one PDF together (4 bytes per pixel): a long report gets smaller pages, not a full memory. */
const MAX_PIXELS = 40_000_000;

/** The answers of the file store for a link that expired, was signed for something else or has no file. */
const DEAD_LINK = new Set([400, 401, 403, 404, 410]);

/**
 * Draws a PDF page by page on canvases. The browser's own viewer in an iframe never tells the page
 * whether it could open the file, so a screen that must know (release of a report, audit R1) draws
 * the pages itself: `draw` only resolves when every page is complete.
 */
@Injectable({ providedIn: 'root' })
export class PdfRendererService {
  private readonly document = inject(DOCUMENT);

  /**
   * @param onPage gets the canvas of each page, in order, before it is filled.
   * @throws PdfDisplayError when the PDF, or any part of it, cannot be shown.
   */
  async draw(
    url: string,
    signal: AbortSignal,
    onPage: (canvas: HTMLCanvasElement, page: number, pages: number) => void,
  ): Promise<void> {
    const [data, library] = await Promise.all([this.download(url, signal), this.library()]);
    signal.throwIfAborted();

    const assets = new URL('pdfjs/', this.document.baseURI).href;
    library.GlobalWorkerOptions.workerSrc = `${assets}pdf.worker.min.mjs?v=${library.version}`;
    const task = library.getDocument({
      data,
      // A damaged part must fail here, not be left out of the picture.
      stopAtErrors: true,
      cMapUrl: `${assets}cmaps/`,
      standardFontDataUrl: `${assets}standard_fonts/`,
      wasmUrl: `${assets}wasm/`,
      iccUrl: `${assets}iccs/`,
    });
    const stop = () => void task.destroy();
    signal.addEventListener('abort', stop, { once: true });

    try {
      const pdf = await task.promise.catch((error: unknown) => {
        throw new PdfDisplayError(isFileError(error) ? 'file' : 'viewer');
      });
      await this.drawPages(pdf, signal, onPage);
    } finally {
      signal.removeEventListener('abort', stop);
      // The canvases keep their pictures; the worker and the file can go.
      await task.destroy().catch(() => undefined);
    }
  }

  private async drawPages(
    pdf: PDFDocumentProxy,
    signal: AbortSignal,
    onPage: (canvas: HTMLCanvasElement, page: number, pages: number) => void,
  ): Promise<void> {
    if (pdf.numPages < 1) throw new PdfDisplayError('file');
    for (let number = 1; number <= pdf.numPages; number++) {
      signal.throwIfAborted();
      try {
        const page = await pdf.getPage(number);
        signal.throwIfAborted();
        const canvas = this.document.createElement('canvas');
        const viewport = page.getViewport({ scale: pageScale(page, pdf.numPages) });
        canvas.width = Math.max(1, Math.floor(viewport.width));
        canvas.height = Math.max(1, Math.floor(viewport.height));
        onPage(canvas, number, pdf.numPages);
        await page.render({ canvas, viewport }).promise;
        if (hasMissingPicture(page)) throw new PdfDisplayError('file');
        page.cleanup();
      } catch (error: unknown) {
        signal.throwIfAborted();
        throw error instanceof PdfDisplayError ? error : new PdfDisplayError('file');
      }
    }
  }

  private async download(url: string, signal: AbortSignal): Promise<ArrayBuffer> {
    try {
      const response = await fetch(url, {
        signal,
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      });
      if (!response.ok) {
        throw new PdfDisplayError(DEAD_LINK.has(response.status) ? 'link' : 'network');
      }
      return await response.arrayBuffer();
    } catch (error: unknown) {
      signal.throwIfAborted();
      throw error instanceof PdfDisplayError ? error : new PdfDisplayError('network');
    }
  }

  private async library(): Promise<PdfLibrary> {
    try {
      return await this.importLibrary();
    } catch {
      throw new PdfDisplayError('viewer');
    }
  }

  /** The build for older browsers: staff computers are not always up to date. Loaded on first use. */
  protected importLibrary(): Promise<PdfLibrary> {
    return import('pdfjs-dist/legacy/build/pdf.mjs');
  }
}

/** The file is the problem, not the viewer. */
function isFileError(error: unknown): boolean {
  const name = error instanceof Error ? error.name : '';
  return name === 'InvalidPDFException' || name === 'PasswordException';
}

function pageScale(page: PDFPageProxy, pages: number): number {
  const { width, height } = page.getViewport({ scale: 1 });
  return Math.min(MAX_PAGE_WIDTH / width, Math.sqrt(MAX_PIXELS / pages / (width * height)));
}

/** pdf.js draws a page without the pictures it cannot read: on a scan that is a blank page. */
function hasMissingPicture(page: PDFPageProxy): boolean {
  for (const objects of [page.objs, page.commonObjs]) {
    for (const [id, data] of objects) {
      if (data === null && String(id).includes('img_')) return true;
    }
  }
  return false;
}
