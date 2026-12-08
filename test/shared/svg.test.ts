import { describe, expect, it, vi } from 'vitest';
import { encodeEAN13, encodeMicroQR, encodeQR, encodeRMQR, toSVG, type AnySymbol } from '../../src/index.js';

/** Rebuild the module grid from the SVG path so output can be compared with the symbol. */
function modulesFromSVG(svg: string, symbol: AnySymbol, margin: number): number[] {
  const d = /<path[^>]* d="([^"]*)"/.exec(svg)![1]!;
  const grid = new Array(symbol.width * symbol.height).fill(0);
  for (const m of d.matchAll(/M([\d.]+) ([\d.]+)h([\d.]+)v([\d.]+)h-[\d.]+z/g)) {
    const [x, y, w] = [Number(m[1]), Number(m[2]), Number(m[3])];
    for (let i = 0; i < w; i++) grid[(y - margin) * symbol.width + (x - margin + i)] = 1;
  }
  return grid;
}

describe('toSVG', () => {
  it.each([
    ['QR', encodeQR('https://keystack.org')],
    ['Micro QR', encodeMicroQR('12345')],
    ['rMQR', encodeRMQR('HELLO RMQR')],
  ])('%s path reproduces every module', (_n, symbol) => {
    const svg = toSVG(symbol);
    expect(modulesFromSVG(svg, symbol, symbol.quietZone as number)).toEqual(Array.from(symbol.modules));
  });

  it('sizes the viewBox with the quiet zone and scales width/height', () => {
    const symbol = encodeQR('A', { version: 1 });
    const svg = toSVG(symbol, { scale: 10 });
    expect(svg).toContain('viewBox="0 0 29 29" width="290" height="290"');
    expect(toSVG(symbol, { margin: 0 })).toContain('viewBox="0 0 21 21"');
  });

  it('is accessible: role, title, description and ARIA references', () => {
    const svg = toSVG(encodeQR('https://keystack.org'));
    expect(svg).toMatch(/role="img"/);
    const id = /aria-labelledby="([^"]+)-title"/.exec(svg)![1];
    expect(svg).toContain(`aria-describedby="${id}-desc"`);
    expect(svg).toContain(`<title id="${id}-title">QR code</title>`);
    expect(svg).toContain(`<desc id="${id}-desc">https://keystack.org</desc>`);
  });

  it('accepts a custom title/description, or omits the description', () => {
    const symbol = encodeQR('x');
    const svg = toSVG(symbol, { title: 'Menu', description: 'Opens our menu', idPrefix: 'menu' });
    expect(svg).toContain('<title id="menu-title">Menu</title>');
    expect(svg).toContain('<desc id="menu-desc">Opens our menu</desc>');
    const bare = toSVG(symbol, { description: false });
    expect(bare).not.toContain('<desc');
    expect(bare).not.toContain('aria-describedby');
  });

  it('escapes markup in all text', () => {
    const svg = toSVG(encodeQR('<script>alert("x")</script>&'), { title: '<b>"t"</b>' });
    expect(svg).not.toContain('<script>');
    expect(svg).not.toContain('<b>');
    expect(svg).toContain('&#60;script&#62;');
    expect(() => toSVG(encodeQR('x'), { idPrefix: '"><svg' })).toThrow(TypeError);
    expect(() => toSVG(encodeQR('x'), { fontFamily: '"><x' })).not.toThrow();
    expect(toSVG(encodeEAN13('590123412345'), { fontFamily: '"><x' })).not.toContain('"><x');
  });

  it('applies colours, transparency and alpha', () => {
    const svg = toSVG(encodeQR('x'), { foreground: '#123', background: '#FFFFFF' });
    expect(svg).toContain('fill="#112233"');
    expect(svg).toContain('fill="#ffffff"');
    const transparent = toSVG(encodeQR('x'), { background: 'transparent' });
    expect(transparent).not.toContain('<rect');
    const alpha = toSVG(encodeQR('x'), { foreground: '#00000080', onWarning: false });
    expect(alpha).toContain('fill="#000000" fill-opacity="0.502"');
  });

  it('rejects invalid colours (prevents attribute injection)', () => {
    expect(() => toSVG(encodeQR('x'), { foreground: 'red" onload="x' })).toThrow(TypeError);
    expect(() => toSVG(encodeQR('x'), { background: 'rgb(0,0,0)' })).toThrow(TypeError);
  });

  it('adds an XML declaration on request', () => {
    expect(toSVG(encodeQR('x'), { xmlDeclaration: true })).toMatch(/^<\?xml version="1.0" encoding="UTF-8"\?>\n<svg/);
    expect(toSVG(encodeQR('x'))).toMatch(/^<svg/);
  });

  it('draws 1D bars, extended guards and hidden text labels', () => {
    const svg = toSVG(encodeEAN13('590123412345'));
    expect(svg).toContain('<title id="');
    expect(svg).toContain('EAN-13 barcode');
    expect(svg).toContain('aria-hidden="true"');
    expect([...svg.matchAll(/<text /g)]).toHaveLength(13);
    const noText = toSVG(encodeEAN13('590123412345'), { showText: false });
    expect(noText).not.toContain('<text');
    // Guard bars are taller than data bars when text is shown.
    const heights = new Set([...svg.matchAll(/v([\d.]+)h-/g)].map((m) => m[1]));
    expect(heights.size).toBe(2);
  });

  it('warns about low contrast and inverted colours', () => {
    const onWarning = vi.fn();
    toSVG(encodeQR('x'), { foreground: '#999999', background: '#aaaaaa', onWarning });
    expect(onWarning).toHaveBeenCalledWith(expect.objectContaining({ code: 'low-contrast' }));
    onWarning.mockClear();
    toSVG(encodeQR('x'), { foreground: '#ffffff', background: '#000000', onWarning });
    expect(onWarning).toHaveBeenCalledWith(expect.objectContaining({ code: 'inverted-colors' }));
  });

  it('logs warnings to console by default and can be silenced', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    toSVG(encodeQR('x'), { foreground: '#eeeeee' });
    expect(spy).toHaveBeenCalledWith(expect.stringContaining('[@keystackhq/qr]'));
    spy.mockClear();
    toSVG(encodeQR('x'), { foreground: '#eeeeee', onWarning: false });
    toSVG(encodeQR('x'));
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('validates numeric options', () => {
    expect(() => toSVG(encodeQR('x'), { scale: 0 })).toThrow(TypeError);
    expect(() => toSVG(encodeQR('x'), { margin: -1 })).toThrow(TypeError);
    expect(() => toSVG(encodeQR('x'), { scale: Number.NaN })).toThrow(TypeError);
  });
});
