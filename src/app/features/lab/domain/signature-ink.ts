// The API accepts only the fixed-size monochrome stencil that appears in the preview.
const WIDTH = 480;
const HEIGHT = 160;

function surface(width: number, height: number): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  return ctx;
}

export function packInk(rgba: Uint8ClampedArray): string | null {
  if (rgba.length !== WIDTH * HEIGHT * 4) return null;
  const bytes = new Uint8Array((WIDTH * HEIGHT) / 8);
  let count = 0;
  for (let i = 0; i < WIDTH * HEIGHT; i++) {
    if (rgba[4 * i + 3] < 64) continue;
    bytes[i >> 3] |= 128 >> (i & 7);
    count++;
  }
  return count >= 80 && count <= (WIDTH * HEIGHT) / 2 ? btoa(String.fromCharCode(...bytes)) : null;
}

export function previewInk(canvas: HTMLCanvasElement, ink: string | null): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, WIDTH, HEIGHT);
  if (!ink) return;
  const bytes = atob(ink);
  const image = ctx.createImageData(WIDTH, HEIGHT);
  for (let i = 0; i < WIDTH * HEIGHT; i++) {
    if (bytes.charCodeAt(i >> 3) & (128 >> (i & 7))) image.data[4 * i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
}

/**
 * The table or a shadow at the edge of a photo would print as a black bar. It is thick, or it runs into a corner
 * of the photo. A stroke along the edge is thin and ends before the corner. Clears only the former (1 is ink).
 */
export function clearDarkEdges(ink: Uint8Array, width: number, height: number): void {
  const thick = 0.04 * Math.max(width, height);
  // Every side is measured on the whole photo: where two dark sides meet, clearing one would hide the other.
  const photo = ink.slice();
  const sides: [number, number, (along: number, inwards: number) => number][] = [
    [width, height, (a, d) => d * width + a],
    [width, height, (a, d) => (height - 1 - d) * width + a],
    [height, width, (a, d) => a * width + d],
    [height, width, (a, d) => a * width + width - 1 - d],
  ];
  for (const [length, depth, at] of sides) {
    const runs = Array.from({ length }, (_, a) => {
      let d = 0;
      while (d < depth && photo[at(a, d)]) d++;
      return d;
    });
    if (runs.filter(Boolean).length < length * 0.1) continue;
    // The usual depth near each position: a stroke that crosses the edge does not count, a slope does.
    const half = Math.ceil(length * 0.05);
    const level = runs.map((_, a) => {
      const near = runs.slice(Math.max(0, a - half), a + half + 1).sort((x, y) => x - y);
      return near[near.length >> 1];
    });
    for (let start = 0; start < length; start++) {
      let end = start;
      while (end < length && level[end]) end++;
      const dark = level.slice(start, end);
      const corner = start === 0 || end === length;
      if (dark.length >= length * 0.1 && (corner || Math.max(...dark) >= thick)) {
        // Half as deep again, because the inner side of a shadow is ragged, and the thin bits next to its ends.
        for (let a = Math.max(0, start - half); a < Math.min(length, end + half); a++) {
          const cut = Math.max(level[a] * 1.5, runs[a] < thick ? runs[a] : 0);
          for (let d = 0; d < Math.min(depth, cut); d++) ink[at(a, d)] = 0;
        }
      }
      start = end;
    }
  }
}

// Preserve proportions and leave a small clear margin around the darkest strokes.
// Only the browser decodes the original. Transparent backgrounds are treated as white.
export function cropInk(source: HTMLCanvasElement, threshold = 160): string | null {
  const { width, height } = source;
  const ctx = surface(width, height);
  ctx.drawImage(source, 0, 0);
  const image = ctx.getImageData(0, 0, width, height);
  const pixels = image.data;
  const ink = new Uint8Array(width * height);
  for (let i = 0; i < ink.length; i++) {
    const p = 4 * i;
    const grey = (pixels[p] * 3 + pixels[p + 1] * 6 + pixels[p + 2]) / 10;
    ink[i] = 255 - ((255 - grey) * pixels[p + 3]) / 255 < threshold ? 1 : 0;
  }
  clearDarkEdges(ink, width, height);
  let darkPixels = 0;
  let left = width,
    right = -1,
    top = height,
    bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      pixels[4 * i + 3] = ink[i] ? 255 : 0;
      if (!ink[i]) continue;
      darkPixels++;
      left = Math.min(x, left);
      right = Math.max(x, right);
      top = Math.min(y, top);
      bottom = Math.max(y, bottom);
    }
  }
  const w = right - left + 1;
  const h = bottom - top + 1;
  if (w < 16 || h < 6 || darkPixels > w * h * 0.7) return null;
  ctx.putImageData(image, 0, 0);
  const output = surface(WIDTH, HEIGHT);
  const scale = Math.min((WIDTH - 12) / w, (HEIGHT - 12) / h);
  output.imageSmoothingQuality = 'high';
  output.drawImage(
    ctx.canvas,
    left,
    top,
    w,
    h,
    (WIDTH - w * scale) / 2,
    (HEIGHT - h * scale) / 2,
    w * scale,
    h * scale,
  );
  return packInk(output.getImageData(0, 0, WIDTH, HEIGHT).data);
}

export async function readSignaturePhoto(file: File): Promise<HTMLCanvasElement> {
  if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 8 * 1024 * 1024)
    throw new Error('Invalid file');
  const header = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const jpeg = header[0] === 255 && header[1] === 216 && header[2] === 255;
  const png = header.join(',') === '137,80,78,71,13,10,26,10';
  if (!png && !jpeg) throw new Error('Invalid image format');
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const ctx = surface(Math.round(bitmap.width * scale), Math.round(bitmap.height * scale));
    ctx.drawImage(bitmap, 0, 0, ctx.canvas.width, ctx.canvas.height);
    return ctx.canvas;
  } finally {
    bitmap.close();
  }
}
