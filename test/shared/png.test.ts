import { describe, expect, it } from 'vitest';
import {
  encodeBarcode,
  encodeMicroQR,
  encodeQR,
  encodeRMQR,
  toDataURL,
  toPNG,
  type AnySymbol,
} from '../../src/index.js';
import { base64 } from '../../src/render/data-url.js';
import { crc32 } from '../../src/render/png.js';
import { decode } from '../decode.js';

function chunks(png: Uint8Array) {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const out: { type: string; data: Uint8Array; crcOk: boolean }[] = [];
  for (let p = 8; p < png.length; ) {
    const len = view.getUint32(p);
    const type = String.fromCharCode(...png.subarray(p + 4, p + 8));
    const data = png.subarray(p + 8, p + 8 + len);
    const crc = view.getUint32(p + 8 + len);
    out.push({ type, data, crcOk: ((crc32(png.subarray(p + 4, p + 8 + len)) ^ 0xffffffff) >>> 0) === crc });
    p += 12 + len;
  }
  return out;
}

describe('toPNG', () => {
  it('writes a valid PNG structure with correct CRCs', () => {
    const png = toPNG(encodeQR('hello'), { scale: 4 });
    expect(Array.from(png.subarray(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const c = chunks(png);
    expect(c.map((x) => x.type)).toEqual(['IHDR', 'PLTE', 'IDAT', 'IEND']);
    expect(c.every((x) => x.crcOk)).toBe(true);
    const ihdr = new DataView(c[0]!.data.buffer, c[0]!.data.byteOffset);
    expect(ihdr.getUint32(0)).toBe((21 + 8) * 4);
    expect(ihdr.getUint32(4)).toBe((21 + 8) * 4);
  });

  it.each<[string, AnySymbol]>([
    ['qr', encodeQR('https://keystack.org/png')],
    ['qr v25', encodeQR('x'.repeat(800))],
    ['microqr', encodeMicroQR('HELLO')],
    ['rmqr', encodeRMQR('PNG RMQR TEST')],
    ['code128', encodeBarcode('PNG-128', 'code128')],
    ['ean13', encodeBarcode('590123412345', 'ean13')],
  ])('%s decodes from the PNG bytes', async (_n, symbol) => {
    const decoded = await decode(toPNG(symbol, { scale: symbol.kind === 'linear' ? 2 : 4 }), symbol.format);
    expect(decoded?.text).toBe(symbol.text);
  });

  it('decodes with custom colours', async () => {
    const symbol = encodeQR('colour');
    const png = toPNG(symbol, { foreground: '#1a237e', background: '#fff8e1' });
    expect((await decode(png, 'qr'))?.text).toBe('colour');
    const plte = chunks(png).find((c) => c.type === 'PLTE')!.data;
    expect(Array.from(plte)).toEqual([0xff, 0xf8, 0xe1, 0x1a, 0x23, 0x7e]);
  });

  it('adds a tRNS chunk for transparency', () => {
    const c = chunks(toPNG(encodeQR('t'), { background: 'transparent' }));
    expect(Array.from(c.find((x) => x.type === 'tRNS')!.data)).toEqual([0, 255]);
  });

  it('compresses repetitive symbol images well', () => {
    const png = toPNG(encodeQR('x'.repeat(1000)), { scale: 10 });
    const raw = (Math.ceil(((101 + 8) * 10) / 8) + 1) * (101 + 8) * 10;
    expect(png.length).toBeLessThan(raw / 8);
  });

  it('rounds fractional scales and rejects huge images', () => {
    const c = chunks(toPNG(encodeQR('A', { version: 1 }), { scale: 2.6 }));
    expect(new DataView(c[0]!.data.buffer, c[0]!.data.byteOffset).getUint32(0)).toBe(29 * 3);
    expect(() => toPNG(encodeQR('A', { version: 40 }), { scale: 100 })).toThrow(RangeError);
  });
});

describe('toDataURL', () => {
  it('produces PNG data URLs by default and SVG on request', () => {
    const symbol = encodeQR('data');
    expect(toDataURL(symbol)).toMatch(/^data:image\/png;base64,iVBORw0KGgo/);
    const svgUrl = toDataURL(symbol, { type: 'svg' });
    expect(svgUrl).toMatch(/^data:image\/svg\+xml;base64,/);
    expect(atob(svgUrl.split(',')[1]!)).toContain('<svg');
  });

  it('base64 matches the platform encoder for all padding lengths', () => {
    for (let n = 0; n < 10; n++) {
      const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 97 + 3) & 0xff);
      expect(base64(bytes)).toBe(btoa(String.fromCharCode(...bytes)));
    }
  });
});
