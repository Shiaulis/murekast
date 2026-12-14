/**
 * Tiny made-up image files for tests: the right first bytes and nothing
 * else of a real picture. Never real photos.
 *
 *   await requester.post('/request', { ...validRequestForm, image: png() });
 *   await requester.post('/request', { ...validRequestForm, image: jpeg('photo.jpeg', { size: 10 * mb }) });
 */

export const mb = 1024 * 1024;

interface FileOptions {
  /** The type the browser declares. Defaults to the usual one for the name. */
  type?: string;
  /** Pads the file with zeros to this many bytes. */
  size?: number;
}

const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52];
const jpegSignature = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00];

export function png(name = 'screenshot.png', options: FileOptions = {}): File {
  return file(name, pngSignature, options.type ?? 'image/png', options.size);
}

export function jpeg(name = 'photo.jpg', options: FileOptions = {}): File {
  return file(name, jpegSignature, options.type ?? 'image/jpeg', options.size);
}

/** An ISO BMFF file starting with an `ftyp` box: a HEIC as phones save it, unless other brands are given. */
export function heic(
  name = 'IMG_0001.HEIC',
  options: FileOptions & { majorBrand?: string; compatibleBrands?: string[] } = {},
): File {
  const brands = [options.majorBrand ?? 'heic', ...(options.compatibleBrands ?? ['mif1', 'heic'])];
  const boxSize = 8 + 4 + 4 + (brands.length - 1) * 4;
  const box = [
    ...uint32(boxSize),
    ...ascii('ftyp'),
    ...ascii(brands[0]!),
    ...uint32(0),
    ...brands.slice(1).flatMap(ascii),
  ];
  return file(name, box, options.type ?? 'image/heic', options.size);
}

/** Any other file, as text. */
export function textFile(name: string, content: string, type = 'text/plain'): File {
  return new File([content], name, { type });
}

function file(name: string, start: number[], type: string, size = start.length + 16): File {
  const bytes = new Uint8Array(Math.max(size, start.length));
  bytes.set(start);
  bytes.fill(0x2a, start.length);
  return new File([bytes], name, { type });
}

function uint32(value: number): number[] {
  return [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
}

function ascii(text: string): number[] {
  return [...text].map((char) => char.charCodeAt(0));
}
