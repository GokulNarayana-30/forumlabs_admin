import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { ApiClientError } from '../../../core/api/api-client.service';
import { MarketingPicturesService } from './marketing-pictures.service';
import { PictureUploadComponent } from './picture-upload.component';
import { PictureError } from './prepare-picture';

const LINK = `https://unit.supabase.co/storage/v1/object/public/marketing-pictures/${'a'.repeat(64)}.jpg`;

describe('PictureUploadComponent', () => {
  let fixture: ComponentFixture<PictureUploadComponent>;
  let links: string[];
  const upload = vi.fn();
  const prepare = vi.fn();
  const el = () => fixture.nativeElement as HTMLElement;
  const text = (id: string) => el().querySelector(`[data-testid="web-${id}"]`)?.textContent?.trim();

  const choose = async (file: File | null = new File(['x'], 'my banner.png')) => {
    const input = el().querySelector<HTMLInputElement>('input[type=file]')!;
    Object.defineProperty(input, 'files', { value: file ? [file] : [], configurable: true });
    input.dispatchEvent(new Event('change'));
    await new Promise((done) => setTimeout(done));
    fixture.detectChanges();
  };

  beforeEach(() => {
    upload.mockReset().mockReturnValue(of(LINK));
    prepare.mockReset().mockResolvedValue({ blob: new Blob(['12345']), width: 1600, height: 800 });
    TestBed.configureTestingModule({
      imports: [PictureUploadComponent],
      providers: [{ provide: MarketingPicturesService, useValue: { prepare, upload } }],
    });
    fixture = TestBed.createComponent(PictureUploadComponent);
    fixture.componentRef.setInput('name', 'web');
    fixture.componentRef.setInput('label', 'Upload the website picture');
    fixture.componentRef.setInput('available', true);
    fixture.componentRef.setInput('best', { width: 1600, height: 800 });
    links = [];
    fixture.componentInstance.uploaded.subscribe((link) => links.push(link));
    fixture.detectChanges();
  });

  it('is not there when the server cannot store pictures', () => {
    fixture.componentRef.setInput('available', false);
    fixture.detectChanges();
    expect(el().textContent?.trim()).toBe('');
  });

  it('prepares the picture for its place, uploads it and gives out the link', async () => {
    await choose();
    expect(prepare).toHaveBeenCalledWith(expect.any(File), 1600);
    expect(upload).toHaveBeenCalledOnce();
    expect(links).toEqual([LINK]);
    expect(text('done')).toBe('Uploaded: 1600 × 800 px, 1 KB. Save to use it.');
    expect(text('shape')).toBeUndefined();
    expect(text('error')).toBeUndefined();
  });

  it('says when the shape does not fit the place', async () => {
    prepare.mockResolvedValue({ blob: new Blob(['x']), width: 900, height: 900 });
    await choose();
    expect(links).toEqual([LINK]);
    expect(text('shape')).toContain('about 1600 × 800 px');
  });

  it('is busy until the link is there, and takes no second picture meanwhile', async () => {
    const answer = new Subject<string>();
    upload.mockReturnValue(answer);
    await choose();
    expect(fixture.componentInstance.busy()).toBe(true);
    expect(el().querySelector('button')!.disabled).toBe(true);
    await choose();
    expect(upload).toHaveBeenCalledOnce();
    answer.next(LINK);
    answer.complete();
    await new Promise((done) => setTimeout(done));
    expect(fixture.componentInstance.busy()).toBe(false);
    expect(links).toEqual([LINK]);
  });

  it.each([
    [
      'the picture',
      new PictureError('Choose a JPG, PNG or WebP picture.'),
      'Choose a JPG, PNG or WebP picture.',
    ],
    [
      'a server without the folder',
      new ApiClientError(
        503,
        'picture_upload_not_ready',
        'Uploading pictures is not set up yet. Paste a link instead.',
      ),
      'Uploading pictures is not set up yet. Paste a link instead.',
    ],
    [
      'a server that is down',
      new ApiClientError(503, 'service_unavailable', 'x'),
      'Try again shortly.',
    ],
    ['a refused file', new ApiClientError(422, 'validation_failed', 'x'), 'Save it again as a JPG'],
    ['anything else', new Error('secret detail'), 'The picture could not be uploaded. Try again.'],
  ])(
    'explains a failure because of %s, changes nothing and can be tried again',
    async (_why, error, message) => {
      if (error instanceof PictureError) prepare.mockRejectedValueOnce(error);
      else upload.mockReturnValueOnce(throwError(() => error));
      await choose();
      expect(text('error')).toContain(message);
      expect(links).toEqual([]);
      await choose();
      expect(text('error')).toBeUndefined();
      expect(links).toEqual([LINK]);
    },
  );

  it('does nothing when no file is chosen or the page was left', async () => {
    await choose(null);
    expect(prepare).not.toHaveBeenCalled();
    const answer = new Subject<string>();
    upload.mockReturnValue(answer);
    await choose();
    fixture.destroy();
    answer.next(LINK);
    answer.complete();
    await new Promise((done) => setTimeout(done));
    expect(links).toEqual([]);
  });
});

describe('MarketingPicturesService', () => {
  it('sends one file, under a neutral name', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const http = TestBed.inject(HttpTestingController);
    let link = '';
    TestBed.inject(MarketingPicturesService)
      .upload(new Blob(['x'], { type: 'image/png' }))
      .subscribe((url) => (link = url));
    const sent = http.expectOne((r) => r.url.endsWith('/staff/marketing/pictures'));
    const form = sent.request.body as FormData;
    expect([...form.keys()]).toEqual(['file']);
    expect((form.get('file') as File).name).toBe('picture.png');
    sent.flush({ url: LINK });
    expect(link).toBe(LINK);
    http.verify();
  });
});
