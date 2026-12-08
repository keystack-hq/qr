import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { encodeQR, toPNG } from '../../src/index.js';
import { adler32, zlibCompress } from '../../src/render/deflate.js';

function lcg(seed: number) {
  return () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 24;
}

describe('zlibCompress (verified with Node zlib)', () => {
  const rand = lcg(7);
  const cases: [string, Uint8Array][] = [
    ['empty', new Uint8Array(0)],
    ['1 byte', Uint8Array.of(42)],
    ['2 bytes', Uint8Array.of(1, 2)],
    ['3 bytes', Uint8Array.of(1, 2, 3)],
    ['all byte values', Uint8Array.from({ length: 256 }, (_, i) => i)],
    ['random 100 KB', Uint8Array.from({ length: 100_000 }, rand)],
    ['zeros 200 KB', new Uint8Array(200_000)],
    ['long runs', Uint8Array.from({ length: 70_000 }, (_, i) => (i >> 9) & 1 ? 0xff : 0)],
    ['periodic > window', Uint8Array.from({ length: 120_000 }, (_, i) => (i % 40_000) & 0xff)],
    ['max-length matches', Uint8Array.from({ length: 5000 }, (_, i) => (i % 258 === 0 ? 1 : 0))],
  ];
  it.each(cases)('%s round trips', (_name, data) => {
    expect(Buffer.from(inflateSync(zlibCompress(data)))).toEqual(Buffer.from(data));
  });

  it('adler32 matches known values', () => {
    expect(adler32(new TextEncoder().encode('Wikipedia'))).toBe(0x11e60398);
    expect(adler32(new Uint8Array(0))).toBe(1);
  });
});

describe('PNG pixel data', () => {
  it('IDAT inflates to exactly the expected 1-bit raster', () => {
    const symbol = encodeQR('raster check', { version: 2 });
    const scale = 3;
    const png = toPNG(symbol, { scale });
    // Extract and inflate IDAT.
    const view = new DataView(png.buffer, png.byteOffset);
    let p = 8;
    let idat: Uint8Array | undefined;
    while (p < png.length) {
      const len = view.getUint32(p);
      if (String.fromCharCode(...png.subarray(p + 4, p + 8)) === 'IDAT') idat = png.subarray(p + 8, p + 8 + len);
      p += 12 + len;
    }
    const raw = inflateSync(idat!);
    const size = (symbol.width + 8) * scale;
    const rowBytes = Math.ceil(size / 8) + 1;
    expect(raw.length).toBe(rowBytes * size);
    for (let y = 0; y < size; y++) {
      expect(raw[y * rowBytes]).toBe(0); // filter: none
      for (let x = 0; x < size; x++) {
        const bit = (raw[y * rowBytes + 1 + (x >> 3)]! >> (7 - (x & 7))) & 1;
        expect(bit).toBe(symbol.isDark(Math.floor(x / scale) - 4, Math.floor(y / scale) - 4) ? 1 : 0);
      }
    }
  });
});
