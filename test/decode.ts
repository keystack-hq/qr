import { readBarcodes, type ReadInputBarcodeFormat } from 'zxing-wasm/reader';
import type { AnySymbol } from '../src/core/symbol.js';

/** Rasterise a symbol to an RGBA pixmap (black on white) with a quiet zone. */
export function rasterize(symbol: AnySymbol, scale = 4, margin?: number, barHeight = 40) {
  if (symbol.kind === 'matrix') {
    const qz = margin ?? symbol.quietZone;
    const w = (symbol.width + 2 * qz) * scale;
    const h = (symbol.height + 2 * qz) * scale;
    const data = new Uint8ClampedArray(w * h * 4).fill(255);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (symbol.isDark(Math.floor(x / scale) - qz, Math.floor(y / scale) - qz)) {
          const i = (y * w + x) * 4;
          data[i] = data[i + 1] = data[i + 2] = 0;
        }
      }
    }
    return { width: w, height: h, data };
  }
  const left = margin ?? symbol.quietZone.left;
  const right = margin ?? symbol.quietZone.right;
  const w = (symbol.width + left + right) * scale;
  const h = barHeight * scale;
  const data = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (symbol.isDark(Math.floor(x / scale) - left)) {
        const i = (y * w + x) * 4;
        data[i] = data[i + 1] = data[i + 2] = 0;
      }
    }
  }
  return { width: w, height: h, data };
}

const FORMAT_NAMES: Record<string, ReadInputBarcodeFormat> = {
  qr: 'QRCode',
  microqr: 'MicroQRCode',
  rmqr: 'rMQRCode',
  code128: 'Code128',
  ean13: 'EAN-13',
  ean8: 'EAN-8',
  upca: 'UPC-A',
  code39: 'Code39',
  itf: 'ITF',
  itf14: 'ITF',
};

export interface Decoded {
  text: string;
  bytes: Uint8Array;
  format: string;
  symbologyIdentifier: string;
  hasECI: boolean;
}

/** Decode a pixmap or encoded image (PNG/SVG bytes) with ZXing-C++. */
export async function decode(
  input: { width: number; height: number; data: Uint8ClampedArray } | Uint8Array,
  format?: string,
): Promise<Decoded | undefined> {
  const results = await readBarcodes(input as never, {
    tryHarder: true,
    textMode: 'Plain',
    ...(format ? { formats: [FORMAT_NAMES[format]!] } : {}),
    maxNumberOfSymbols: 1,
  });
  const r = results.find((x) => x.isValid);
  return r && { text: r.text, bytes: r.bytes, format: r.format, symbologyIdentifier: r.symbologyIdentifier, hasECI: r.hasECI };
}

export async function decodeSymbol(symbol: AnySymbol, scale = 4): Promise<Decoded | undefined> {
  return decode(rasterize(symbol, scale), symbol.format);
}
