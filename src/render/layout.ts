import type { AnySymbol } from '../core/symbol.js';
import type { ResolvedOptions } from './options.js';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TextItem {
  text: string;
  /** Horizontal centre. */
  x: number;
  /** Baseline. */
  y: number;
  size: number;
}

/** Geometry of a rendered symbol in module units, including quiet zones. */
export interface Layout {
  width: number;
  height: number;
  rects: Rect[];
  texts: TextItem[];
}

const LINEAR_VERTICAL_MARGIN = 4;
/** Approximate advance width of a monospace glyph, in ems. */
const MONOSPACE_ADVANCE = 0.6;

export function computeLayout(symbol: AnySymbol, o: ResolvedOptions, withText = o.showText): Layout {
  if (symbol.kind === 'matrix') {
    const m = o.margin;
    const rects: Rect[] = [];
    for (let y = 0; y < symbol.height; y++) {
      let x = 0;
      while (x < symbol.width) {
        if (!symbol.isDark(x, y)) {
          x++;
          continue;
        }
        const start = x;
        while (x < symbol.width && symbol.isDark(x, y)) x++;
        rects.push({ x: start + m, y: y + m, w: x - start, h: 1 });
      }
    }
    return { width: symbol.width + 2 * m, height: symbol.height + 2 * m, rects, texts: [] };
  }

  const top = LINEAR_VERTICAL_MARGIN;
  const showText = withText && symbol.labels.length > 0;
  // Widen the margins if needed so labels outside the bars (EAN-13, UPC-A) are never clipped.
  let left = o.margin;
  let right = o.marginRight;
  if (showText) {
    for (const label of symbol.labels) {
      const half = label.text.length * o.fontSize * MONOSPACE_ADVANCE * 0.5;
      left = Math.max(left, half - label.x);
      right = Math.max(right, label.x + half - symbol.width);
    }
  }
  const guardExtra = showText && symbol.guards ? o.fontSize * 0.5 : 0;
  const rects: Rect[] = [];
  let x = 0;
  while (x < symbol.width) {
    if (!symbol.isDark(x)) {
      x++;
      continue;
    }
    const start = x;
    const guard = symbol.guards?.[x] === 1;
    while (x < symbol.width && symbol.isDark(x) && (symbol.guards?.[x] === 1) === guard) x++;
    rects.push({ x: start + left, y: top, w: x - start, h: o.barHeight + (guard ? guardExtra : 0) });
  }
  const texts: TextItem[] = [];
  let height = top + o.barHeight + LINEAR_VERTICAL_MARGIN;
  if (showText) {
    const gap = symbol.guards ? 0 : o.fontSize * 0.2;
    const baseline = top + o.barHeight + gap + o.fontSize * 0.85;
    for (const label of symbol.labels) texts.push({ text: label.text, x: label.x + left, y: baseline, size: o.fontSize });
    height = baseline + o.fontSize * 0.25 + LINEAR_VERTICAL_MARGIN;
  }
  return { width: left + symbol.width + right, height, rects, texts };
}
