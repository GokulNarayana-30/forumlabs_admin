/** The server takes no more: Firebase shows no larger picture in a notification, and customers load banners over mobile data. */
export const PICTURE_MAX_BYTES = 1024 * 1024;
/** Larger than any camera makes; it only stops a wrong file from filling the memory. */
const SOURCE_MAX_BYTES = 30 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];
/** One after the other until the picture is small enough. */
const SCALES = [1, 0.8, 0.64, 0.5];
const JPEG_QUALITIES = [0.85, 0.75, 0.65];

export interface PreparedPicture {
  blob: Blob;
  width: number;
  height: number;
}

/** Its message is written for the person who chose the file. */
export class PictureError extends Error {}

export function fitWithin(
  width: number,
  height: number,
  maxEdge: number,
): { width: number; height: number } {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function encode(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new PictureError('This picture could not be prepared.')),
      type,
      quality,
    ),
  );
}

function isSeeThrough(ctx: CanvasRenderingContext2D, width: number, height: number): boolean {
  const { data } = ctx.getImageData(0, 0, width, height);
  for (let i = 3; i < data.length; i += 4) if (data[i] !== 255) return true;
  return false;
}

/**
 * Turns the chosen file into what the server, the app, the website and a notification all take: the right way up, no
 * side longer than maxEdge, at most 1 MB, without the camera's data (where and when a photo was taken). A photo becomes
 * a JPG. A see-through picture stays a PNG, and so does a drawing that is smaller as one.
 */
export async function preparePicture(file: File, maxEdge: number): Promise<PreparedPicture> {
  if (!TYPES.includes(file.type)) {
    throw new PictureError('Choose a JPG, PNG or WebP picture.');
  }
  if (file.size > SOURCE_MAX_BYTES) throw new PictureError('Choose a picture below 30 MB.');

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new PictureError('This file could not be read as a picture.');
  }
  try {
    const canvas = document.createElement('canvas');
    const full = fitWithin(bitmap.width, bitmap.height, maxEdge);
    for (const scale of SCALES) {
      canvas.width = Math.max(1, Math.round(full.width * scale));
      canvas.height = Math.max(1, Math.round(full.height * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new PictureError('This picture could not be prepared.');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

      const seeThrough =
        file.type !== 'image/jpeg' && isSeeThrough(ctx, canvas.width, canvas.height);
      const made: Blob[] = [];
      if (file.type !== 'image/jpeg') made.push(await encode(canvas, 'image/png'));
      if (!seeThrough) {
        for (const quality of JPEG_QUALITIES) {
          const jpeg = await encode(canvas, 'image/jpeg', quality);
          made.push(jpeg);
          if (jpeg.size <= PICTURE_MAX_BYTES) break;
        }
      }
      const blob = made
        .filter(({ size }) => size <= PICTURE_MAX_BYTES)
        .sort((a, b) => a.size - b.size)[0];
      if (blob) return { blob, width: canvas.width, height: canvas.height };
    }
  } finally {
    bitmap.close();
  }
  throw new PictureError(
    'This see-through picture stays above 1 MB. Save it smaller, or as a JPG with a background.',
  );
}
