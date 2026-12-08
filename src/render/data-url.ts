import type { AnySymbol } from '../core/symbol.js';
import { type PNGOptions, toPNG } from './png.js';
import { type SVGOptions, toSVG } from './svg.js';

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function base64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    out += B64[(n >>> 18) & 63]! + B64[(n >>> 12) & 63]!;
    out += i + 1 < bytes.length ? B64[(n >>> 6) & 63]! : '=';
    out += i + 2 < bytes.length ? B64[n & 63]! : '=';
  }
  return out;
}

export type DataURLOptions = (SVGOptions & { type: 'svg' }) | (PNGOptions & { type?: 'png' });

/** Render as a `data:` URL (PNG by default, or SVG with `{ type: 'svg' }`). */
export function toDataURL(symbol: AnySymbol, options: DataURLOptions = {}): string {
  if (options.type === 'svg') {
    return `data:image/svg+xml;base64,${base64(new TextEncoder().encode(toSVG(symbol, options)))}`;
  }
  return `data:image/png;base64,${base64(toPNG(symbol, options))}`;
}
