import type { AnySymbol } from '../core/symbol.js';
import { parseColor } from './color.js';
import { zlibCompress } from './deflate.js';
import { computeLayout } from './layout.js';
import { type RenderOptions, resolveOptions } from './options.js';

export type PNGOptions = RenderOptions;

const CRC_TABLE = /* @__PURE__ */ (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes: Uint8Array, crc = 0xffffffff): number {
  for (const b of bytes) crc = CRC_TABLE[(crc ^ b) & 0xff]! ^ (crc >>> 8);
  return crc;
}

const ascii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(ascii(type), 4);
  out.set(data, 8);
  view.setUint32(8 + data.length, (crc32(out.subarray(4, 8 + data.length)) ^ 0xffffffff) >>> 0);
  return out;
}

/**
 * Render a symbol as a PNG (1-bit indexed colour). Synchronous and
 * dependency-free in every environment. Text labels of 1D barcodes are
 * not drawn in PNG output; use SVG or Canvas when text is required.
 */
export function toPNG(symbol: AnySymbol, options: PNGOptions = {}): Uint8Array {
  const o = resolveOptions(symbol, options);
  const scale = Math.max(1, Math.round(o.scale));
  const layout = computeLayout(symbol, o, false);
  const width = Math.round(layout.width * scale);
  const height = Math.round(layout.height * scale);
  if (width * height > 100_000_000) throw new RangeError('PNG would exceed 100 megapixels; reduce scale');

  const rowBytes = Math.ceil(width / 8) + 1; // filter byte + 1 bit per pixel
  const raw = new Uint8Array(rowBytes * height);
  for (const r of layout.rects) {
    const x0 = Math.round(r.x * scale);
    const x1 = Math.round((r.x + r.w) * scale);
    const y0 = Math.round(r.y * scale);
    const y1 = Math.min(height, Math.round((r.y + r.h) * scale));
    for (let y = y0; y < y1; y++) {
      const row = y * rowBytes + 1;
      for (let x = x0; x < x1; x++) raw[row + (x >>> 3)]! |= 0x80 >>> (x & 7);
    }
  }

  const fg = parseColor(o.foreground);
  const bg = parseColor(o.background);
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  ihdr.set([1, 3, 0, 0, 0], 8); // bit depth 1, indexed colour
  const plte = Uint8Array.of(bg.r, bg.g, bg.b, fg.r, fg.g, fg.b);
  const parts = [
    Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
    chunk('IHDR', ihdr),
    chunk('PLTE', plte),
  ];
  if (bg.a !== 255 || fg.a !== 255) parts.push(chunk('tRNS', Uint8Array.of(bg.a, fg.a)));
  parts.push(chunk('IDAT', zlibCompress(raw)), chunk('IEND', new Uint8Array(0)));

  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}
