import { deflateSync } from 'node:zlib';

/*
 * A minimal indexed-colour PNG writer (colour type 3, 8 bits): pngjs writes RGBA only, and a sheet of ≤ 50 colours is
 * a fifth of the size indexed. Index 0 is the fully transparent entry (tRNS), the others opaque.
 */

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'latin1');
  out.set(data, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

export interface IndexedImage {
  width: number;
  height: number;
  /** One palette index per pixel, row by row. */
  index: Uint8Array;
  /** RGB of the indices 1..n (index 0 is transparent and has no colour here): palette[i - 1]. */
  palette: Array<readonly [number, number, number]>;
}

/** Encodes an indexed image as a PNG file. */
export function encodeIndexed(img: IndexedImage): Buffer {
  const { width, height, index, palette } = img;
  if (index.length !== width * height) throw new Error('index length does not match the size');
  if (palette.length > 255) throw new Error(`${palette.length} colours do not fit an indexed PNG with a transparent entry`);
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 3, 0, 0, 0], 8); // 8 bits, indexed, deflate, filter method 0, no interlace
  const plte = Buffer.alloc(3 * (palette.length + 1));
  palette.forEach((c, i) => plte.set(c, 3 * (i + 1)));
  const raw = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y++) raw.set(index.subarray(y * width, (y + 1) * width), y * (width + 1) + 1); // filter 0
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', head),
    chunk('PLTE', plte),
    chunk('tRNS', Buffer.from([0])),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', new Uint8Array(0)),
  ]);
}

/**
 * RGBA pixels (alpha 0 or 255 only) to an indexed image: the colours in order of first appearance, so the same pixels
 * always give the same file.
 */
export function quantize(rgba: Uint8Array, width: number, height: number): IndexedImage {
  const ids = new Map<number, number>();
  const palette: Array<[number, number, number]> = [];
  const index = new Uint8Array(width * height);
  for (let p = 0; p < index.length; p++) {
    const i = p * 4;
    if (!rgba[i + 3]) continue;
    const key = (rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2];
    let id = ids.get(key);
    if (id === undefined) {
      palette.push([rgba[i], rgba[i + 1], rgba[i + 2]]);
      id = palette.length;
      ids.set(key, id);
    }
    index[p] = id;
  }
  return { width, height, index, palette };
}
