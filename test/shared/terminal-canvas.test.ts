import { describe, expect, it } from 'vitest';
import { drawToContext, encodeBarcode, encodeQR, toCanvas, toTerminal, type Canvas2DContext } from '../../src/index.js';

describe('toTerminal', () => {
  it('uses half blocks: two module rows per line', () => {
    const symbol = encodeQR('A', { version: 1 });
    const lines = toTerminal(symbol).split('\n');
    expect(lines).toHaveLength(Math.ceil((21 + 8) / 2));
    expect(lines.every((l) => [...l].length === 29)).toBe(true);
    expect(lines[0]).toBe('█'.repeat(29)); // quiet zone printed light
  });

  it('maps modules correctly in both polarities', () => {
    const symbol = encodeQR('A', { version: 1 });
    const normal = toTerminal(symbol, { margin: 0 }).split('\n');
    const inverted = toTerminal(symbol, { margin: 0, invert: true }).split('\n');
    // Top-left finder: dark rows 0 and 1 → nothing lit normally, full block when inverted.
    expect(normal[0]![0]).toBe(' ');
    expect(inverted[0]![0]).toBe('█');
    for (let y = 0; y < 20; y += 2) {
      for (let x = 0; x < 21; x++) {
        const top = symbol.isDark(x, y);
        const bottom = symbol.isDark(x, y + 1);
        const expected = top ? (bottom ? '█' : '▀') : bottom ? '▄' : ' ';
        expect([...inverted[y / 2]!][x]).toBe(expected);
      }
    }
  });

  it('renders 1D barcodes as columns', () => {
    const out = toTerminal(encodeBarcode('123456', 'code128'), { barHeight: 2 });
    expect(out.split('\n')).toHaveLength(2);
  });
});

/** Records Canvas 2D calls. */
function mockCanvas() {
  const calls: string[] = [];
  const ctx: Canvas2DContext = {
    fillStyle: '',
    font: '',
    textAlign: '',
    fillRect: (x, y, w, h) => void calls.push(`rect ${x},${y},${w},${h}`),
    clearRect: (x, y, w, h) => void calls.push(`clear ${x},${y},${w},${h}`),
    fillText: (t, x, y) => void calls.push(`text ${t} ${x},${y}`),
  };
  const attrs: Record<string, string> = {};
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ctx,
    setAttribute: (k: string, v: string) => void (attrs[k] = v),
  };
  return { canvas, ctx, calls, attrs };
}

describe('toCanvas (mock context)', () => {
  it('sizes the canvas, fills background then modules, and labels it', () => {
    const { canvas, calls, attrs } = mockCanvas();
    toCanvas(encodeQR('A', { version: 1 }), canvas, { scale: 5 });
    expect(canvas.width).toBe(29 * 5);
    expect(canvas.height).toBe(29 * 5);
    expect(calls[0]).toBe('rect 0,0,145,145');
    expect(calls[1]).toBe('rect 20,20,35,5'); // first finder row: 7 modules at the quiet-zone offset
    expect(attrs).toEqual({ role: 'img', 'aria-label': 'QR code: A' });
  });

  it('clears instead of filling for a transparent background', () => {
    const { canvas, calls } = mockCanvas();
    toCanvas(encodeQR('A'), canvas, { background: 'transparent' });
    expect(calls[0]).toMatch(/^clear /);
  });

  it('draws text for 1D barcodes', () => {
    const { canvas, calls } = mockCanvas();
    toCanvas(encodeBarcode('590123412345', 'ean13'), canvas);
    expect(calls.filter((c) => c.startsWith('text '))).toHaveLength(13);
  });

  it('drawToContext draws at an offset without resizing', () => {
    const { ctx, calls } = mockCanvas();
    const size = drawToContext(encodeQR('A', { version: 1 }), ctx, { x: 100, y: 50, scale: 2 });
    expect(size).toEqual({ width: 58, height: 58 });
    expect(calls[0]).toBe('rect 100,50,58,58');
  });

  it('throws when no 2D context is available', () => {
    expect(() => toCanvas(encodeQR('A'), { width: 0, height: 0, getContext: () => null })).toThrow(/2D context/);
  });
});
