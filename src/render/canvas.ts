import type { AnySymbol } from '../core/symbol.js';
import { computeLayout } from './layout.js';
import { type RenderOptions, resolveOptions } from './options.js';
import { defaultDescription, defaultTitle } from './svg.js';

/** The subset of the Canvas 2D API used for drawing. */
export interface Canvas2DContext {
  fillStyle: unknown;
  font: string;
  textAlign: string;
  fillRect(x: number, y: number, w: number, h: number): void;
  clearRect(x: number, y: number, w: number, h: number): void;
  fillText(text: string, x: number, y: number): void;
}

/** An HTMLCanvasElement, OffscreenCanvas or compatible Node.js canvas. */
export interface CanvasLike {
  width: number;
  height: number;
  getContext(type: '2d'): unknown;
}

export interface CanvasOptions extends RenderOptions {
  /** Accessible name set as `aria-label` on HTML canvas elements. Default e.g. "QR code: <text>". */
  label?: string;
}

/**
 * Draw a symbol onto a canvas, resizing it to fit. Returns the canvas.
 * On an `HTMLCanvasElement`, sets `role="img"` and an `aria-label`.
 */
export function toCanvas<T extends CanvasLike>(symbol: AnySymbol, canvas: T, options: CanvasOptions = {}): T {
  const o = resolveOptions(symbol, options);
  const layout = computeLayout(symbol, o);
  // Same rounding as drawLayout, so the drawn area exactly fills the canvas.
  canvas.width = Math.max(1, Math.round(layout.width * o.scale));
  canvas.height = Math.max(1, Math.round(layout.height * o.scale));
  const ctx = canvas.getContext('2d') as Canvas2DContext | null;
  if (!ctx) throw new Error('Could not get a 2D context from the canvas');
  drawLayout(ctx, layout, o.scale, o.foreground, o.background, o.fontFamily);

  const el = canvas as unknown as { setAttribute?: (k: string, v: string) => void };
  if (typeof el.setAttribute === 'function') {
    const desc = defaultDescription(symbol);
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', options.label ?? (desc ? `${defaultTitle(symbol)}: ${desc}` : defaultTitle(symbol)));
  }
  return canvas;
}

/** Draw onto an existing 2D context at (x, y) without resizing anything. */
export function drawToContext(
  symbol: AnySymbol,
  ctx: Canvas2DContext,
  options: RenderOptions & { x?: number; y?: number } = {},
): { width: number; height: number } {
  const o = resolveOptions(symbol, options);
  const layout = computeLayout(symbol, o);
  drawLayout(ctx, layout, o.scale, o.foreground, o.background, o.fontFamily, options.x ?? 0, options.y ?? 0);
  return { width: Math.round(layout.width * o.scale), height: Math.round(layout.height * o.scale) };
}

function drawLayout(
  ctx: Canvas2DContext,
  layout: ReturnType<typeof computeLayout>,
  scale: number,
  fg: string,
  bg: string,
  fontFamily: string,
  ox = 0,
  oy = 0,
): void {
  const px = (v: number) => Math.round(v * scale);
  const w = px(layout.width);
  const h = px(layout.height);
  if (bg === 'transparent') ctx.clearRect(ox, oy, w, h);
  else {
    ctx.fillStyle = bg;
    ctx.fillRect(ox, oy, w, h);
  }
  ctx.fillStyle = fg;
  // Snap to whole pixels so adjacent modules never leave hairline gaps.
  for (const r of layout.rects) {
    const x0 = px(r.x);
    const y0 = px(r.y);
    ctx.fillRect(ox + x0, oy + y0, px(r.x + r.w) - x0, px(r.y + r.h) - y0);
  }
  if (layout.texts.length > 0) {
    ctx.textAlign = 'center';
    for (const t of layout.texts) {
      ctx.font = `${t.size * scale}px ${fontFamily}`;
      ctx.fillText(t.text, ox + t.x * scale, oy + t.y * scale);
    }
  }
}
