/**
 * Which kind of image a file is: PNG, JPG or HEIC, decided by hand from its
 * first bytes, its name and the type the browser declared. All three must
 * agree, so a web page or a program renamed to `.png` is refused.
 */

export const imageKinds = ['png', 'jpeg', 'heic'] as const;
export type ImageKind = (typeof imageKinds)[number];

/** The type each kind is stored and served with. */
export const imageContentTypes = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  heic: 'image/heic',
} as const satisfies Record<ImageKind, string>;
export type ImageContentType = (typeof imageContentTypes)[ImageKind];

const extensions: Record<ImageKind, string[]> = {
  png: ['png'],
  jpeg: ['jpg', 'jpeg'],
  heic: ['heic', 'heif'],
};

const declaredTypes: Record<ImageKind, string[]> = {
  png: ['image/png'],
  jpeg: ['image/jpeg', 'image/pjpeg'],
  heic: ['image/heic', 'image/heif', 'image/heic-sequence', 'image/heif-sequence'],
};

/**
 * Types a browser sends when it doesn't know the file's type. Browsers
 * outside Apple's often don't know HEIC, so these count as agreeing with
 * any kind; the name and the content still have to.
 */
const undeclared = ['', 'application/octet-stream'];

/** How many first bytes are looked at. Enough for an `ftyp` box with many brands. */
const headerLength = 256;

/** For the file input's `accept`: what the file picker offers. */
export const acceptedFiles = [...Object.values(declaredTypes).flat(), ...Object.values(extensions).flat().map((ext) => `.${ext}`)].join(',');

export async function imageKindOf(file: File): Promise<ImageKind | undefined> {
  const kind = kindOfContent(new Uint8Array(await file.slice(0, headerLength).arrayBuffer()));
  if (!kind) return undefined;
  const extension = file.name.includes('.') ? file.name.slice(file.name.lastIndexOf('.') + 1).toLowerCase() : '';
  if (!extensions[kind].includes(extension)) return undefined;
  const declared = file.type.split(';')[0]!.trim().toLowerCase();
  if (!undeclared.includes(declared) && !declaredTypes[kind].includes(declared)) return undefined;
  return kind;
}

const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const jpegSignature = [0xff, 0xd8, 0xff];

/**
 * Brands of HEIF files whose images are HEVC coded, which is what phones
 * save as HEIC (ISO/IEC 23008-12 and the HEVC brands registered with it).
 */
const hevcBrands = ['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs'];

/**
 * Generic HEIF brands. AVIF files carry them too, so they count only
 * together with an HEVC brand.
 */
const genericHeifBrands = ['mif1', 'msf1'];

function kindOfContent(bytes: Uint8Array): ImageKind | undefined {
  if (startsWith(bytes, pngSignature)) return 'png';
  if (startsWith(bytes, jpegSignature)) return 'jpeg';
  if (isHeic(bytes)) return 'heic';
  return undefined;
}

/**
 * A HEIC starts with an ISO BMFF `ftyp` box: its size, `ftyp`, the major
 * brand, a minor version, then the compatible brands up to the box's end.
 */
function isHeic(bytes: Uint8Array): boolean {
  if (bytes.length < 16 || ascii(bytes, 4) !== 'ftyp') return false;
  const boxSize = ((bytes[0]! << 24) | (bytes[1]! << 16) | (bytes[2]! << 8) | bytes[3]!) >>> 0;
  if (boxSize < 16 || boxSize > bytes.length || boxSize % 4 !== 0) return false;
  const major = ascii(bytes, 8);
  const compatible: string[] = [];
  for (let offset = 16; offset < boxSize; offset += 4) compatible.push(ascii(bytes, offset));

  if (hevcBrands.includes(major)) return true;
  return genericHeifBrands.includes(major) && compatible.some((brand) => hevcBrands.includes(brand));
}

function startsWith(bytes: Uint8Array, signature: number[]): boolean {
  return signature.every((byte, index) => bytes[index] === byte);
}

function ascii(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(...bytes.subarray(offset, offset + 4));
}
