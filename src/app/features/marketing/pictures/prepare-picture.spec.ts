import { PICTURE_MAX_BYTES, fitWithin, preparePicture } from './prepare-picture';

/** jsdom has no canvas: this one records what is drawn and answers with a size per type, quality and area. */
describe('preparePicture', () => {
  const MB = 1024 * 1024;
  let size: (type: string, quality: number | undefined, area: number) => number;
  let alpha: number;
  let encoded: string[];
  const close = vi.fn();

  const file = (type: string, bytes = 5) => {
    const made = new File(['x'], 'picture', { type });
    Object.defineProperty(made, 'size', { value: bytes });
    return made;
  };
  const photo = (width: number, height: number) =>
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => ({ width, height, close })),
    );

  beforeEach(() => {
    alpha = 255;
    encoded = [];
    size = () => 1000;
    close.mockClear();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      () =>
        ({
          drawImage: vi.fn(),
          getImageData: () => ({ data: new Uint8ClampedArray([1, 1, 1, 255, 1, 1, 1, alpha]) }),
        }) as never,
    );
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
      this: HTMLCanvasElement,
      done,
      type,
      quality,
    ) {
      encoded.push(`${type} ${quality ?? ''} ${this.width}x${this.height}`.replace('  ', ' '));
      const blob = new Blob(['x'], { type });
      Object.defineProperty(blob, 'size', {
        value: size(type!, quality, this.width * this.height),
      });
      done(blob);
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('keeps the shape, makes large pictures smaller and never small ones larger', () => {
    expect(fitWithin(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000, 1000)).toEqual({ width: 750, height: 1000 });
    expect(fitWithin(600, 300, 1600)).toEqual({ width: 600, height: 300 });
    expect(fitWithin(5000, 1, 1000)).toEqual({ width: 1000, height: 1 });
  });

  it('turns a phone photo into a smaller JPG', async () => {
    photo(4000, 3000);
    const made = await preparePicture(file('image/jpeg', 6 * MB), 1600);
    expect([made.width, made.height, made.blob.type]).toEqual([1600, 1200, 'image/jpeg']);
    expect(encoded).toEqual(['image/jpeg 0.85 1600x1200']);
    expect(close).toHaveBeenCalledOnce();
  });

  it('keeps a see-through picture see-through', async () => {
    photo(800, 1000);
    alpha = 10;
    const made = await preparePicture(file('image/webp'), 1000);
    expect(made.blob.type).toBe('image/png');
    expect(encoded).toEqual(['image/png 800x1000']);
  });

  it('takes the smaller one of PNG and JPG for a picture without see-through parts', async () => {
    photo(800, 400);
    size = (type) => (type === 'image/png' ? 900 : 1000);
    expect((await preparePicture(file('image/png'), 1600)).blob.type).toBe('image/png');
    size = (type) => (type === 'image/png' ? 9000 : 1000);
    expect((await preparePicture(file('image/png'), 1600)).blob.type).toBe('image/jpeg');
  });

  it('goes down in quality first and in size after that until the picture is below 1 MB', async () => {
    photo(1600, 1600);
    size = (_type, quality, area) => area * quality!;
    const made = await preparePicture(file('image/jpeg'), 1600);
    expect(made.blob.size).toBeLessThanOrEqual(PICTURE_MAX_BYTES);
    expect([made.width, made.height]).toEqual([1024, 1024]);
    expect(encoded).toEqual([
      'image/jpeg 0.85 1600x1600',
      'image/jpeg 0.75 1600x1600',
      'image/jpeg 0.65 1600x1600',
      'image/jpeg 0.85 1280x1280',
      'image/jpeg 0.75 1280x1280',
      'image/jpeg 0.65 1280x1280',
      'image/jpeg 0.85 1024x1024',
    ]);
  });

  it('says so when a see-through picture cannot be made small enough', async () => {
    photo(1600, 1600);
    alpha = 0;
    size = () => 2 * MB;
    await expect(preparePicture(file('image/png'), 1600)).rejects.toThrow('stays above 1 MB');
    expect(close).toHaveBeenCalledOnce();
  });

  it.each([
    ['a PDF', 'application/pdf', 5, 'JPG, PNG or WebP'],
    ['an iPhone HEIC photo', 'image/heic', 5, 'JPG, PNG or WebP'],
    ['an SVG', 'image/svg+xml', 5, 'JPG, PNG or WebP'],
    ['a giant file', 'image/png', 31 * MB, 'below 30 MB'],
  ])('refuses %s without opening it', async (_what, type, bytes, message) => {
    photo(10, 10);
    await expect(preparePicture(file(type, bytes), 1600)).rejects.toThrow(message);
    expect(createImageBitmap).not.toHaveBeenCalled();
  });

  it('refuses a file that only pretends to be a picture', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn().mockRejectedValue(new DOMException('x')));
    await expect(preparePicture(file('image/png'), 1600)).rejects.toThrow('could not be read');
  });
});
