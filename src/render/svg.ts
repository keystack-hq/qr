import type { AnySymbol } from '../core/symbol.js';
import { computeLayout } from './layout.js';
import { type RenderOptions, resolveOptions } from './options.js';

export interface SVGOptions extends RenderOptions {
  /** Accessible name (`<title>`). Default describes the symbology, e.g. "QR code". */
  title?: string;
  /** Accessible description (`<desc>`). Default: the encoded text. `false` omits it. */
  description?: string | false;
  /** Prefix for element IDs used by ARIA attributes. Default derived from content. */
  idPrefix?: string;
  /** Prepend an `<?xml?>` declaration (for standalone .svg files). Default `false`. */
  xmlDeclaration?: boolean;
}

const NAMES: Record<AnySymbol['format'], string> = {
  qr: 'QR code',
  microqr: 'Micro QR code',
  rmqr: 'rMQR code',
  code128: 'Code 128 barcode',
  code39: 'Code 39 barcode',
  ean13: 'EAN-13 barcode',
  ean8: 'EAN-8 barcode',
  upca: 'UPC-A barcode',
  itf: 'ITF barcode',
  itf14: 'ITF-14 barcode',
};

export function defaultTitle(symbol: AnySymbol): string {
  return NAMES[symbol.format];
}

export function defaultDescription(symbol: AnySymbol): string | undefined {
  return symbol.text === undefined || symbol.text === '' ? undefined : symbol.text;
}

/** Characters XML 1.0 forbids: C0 controls (except tab/LF/CR), U+FFFE/U+FFFF and unpaired surrogates. */
const INVALID_XML = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;

export function escapeXml(s: string): string {
  return s.replace(INVALID_XML, '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** SVG paint attributes; alpha goes in a separate opacity attribute for SVG 1.1 renderers. */
function paint(attr: 'fill', hex: string): string {
  if (hex.length === 7) return `${attr}="${hex}"`;
  const alpha = parseInt(hex.slice(7), 16) / 255;
  return `${attr}="${hex.slice(0, 7)}" ${attr}-opacity="${Math.round(alpha * 1000) / 1000}"`;
}

const num = (n: number) => String(Math.round(n * 1000) / 1000);

function hash(symbol: AnySymbol, extra: string): string {
  let h = 0x811c9dc5;
  const feed = (v: number) => {
    h ^= v;
    h = Math.imul(h, 0x01000193);
  };
  for (const c of symbol.format) feed(c.charCodeAt(0));
  feed(symbol.width);
  for (const m of symbol.modules) feed(m);
  for (let i = 0; i < extra.length; i++) feed(extra.charCodeAt(i));
  return (h >>> 0).toString(36);
}

/** Render a symbol as an accessible SVG string. */
export function toSVG(symbol: AnySymbol, options: SVGOptions = {}): string {
  const o = resolveOptions(symbol, options);
  const layout = computeLayout(symbol, o);
  const title = options.title ?? defaultTitle(symbol);
  const desc = options.description === false ? undefined : (options.description ?? defaultDescription(symbol));
  const id = options.idPrefix ?? `kqr-${hash(symbol, `${title}\u0000${desc ?? ''}`)}`;
  if (!/^[A-Za-z][\w-]*$/.test(id)) throw new TypeError('idPrefix must start with a letter and contain only [A-Za-z0-9_-]');

  const w = layout.width;
  const h = layout.height;
  const parts: string[] = [];
  if (options.xmlDeclaration) parts.push('<?xml version="1.0" encoding="UTF-8"?>\n');
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${num(w)} ${num(h)}" width="${num(w * o.scale)}" height="${num(h * o.scale)}"`,
    ` role="img" aria-labelledby="${id}-title"${desc !== undefined ? ` aria-describedby="${id}-desc"` : ''}>`,
    `<title id="${id}-title">${escapeXml(title)}</title>`,
  );
  if (desc !== undefined) parts.push(`<desc id="${id}-desc">${escapeXml(desc)}</desc>`);
  if (o.background !== 'transparent') parts.push(`<rect width="100%" height="100%" ${paint('fill', o.background)}/>`);
  if (layout.rects.length > 0) {
    const d = layout.rects.map((r) => `M${num(r.x)} ${num(r.y)}h${num(r.w)}v${num(r.h)}h-${num(r.w)}z`).join('');
    parts.push(`<path ${paint('fill', o.foreground)} shape-rendering="crispEdges" d="${d}"/>`);
  }
  if (layout.texts.length > 0) {
    parts.push(
      `<g ${paint('fill', o.foreground)} font-family="${escapeXml(o.fontFamily)}" text-anchor="middle" aria-hidden="true">`,
    );
    for (const t of layout.texts) {
      parts.push(`<text x="${num(t.x)}" y="${num(t.y)}" font-size="${num(t.size)}">${escapeXml(t.text)}</text>`);
    }
    parts.push('</g>');
  }
  parts.push('</svg>');
  return parts.join('');
}
