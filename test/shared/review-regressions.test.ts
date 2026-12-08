import { describe, expect, it, vi } from 'vitest';
import { EncodeError, RMQR_SIZES, drawToContext, encodeEAN13, encodeMicroQR, encodeQR, encodeRMQR, encodeUPCA, toCanvas, toSVG, toTerminal } from '../../src/index.js';
import { email, event, geo, vcard } from '../../src/payload/index.js';

describe('input handling', () => {
  it('rejects unpaired surrogates instead of silently replacing them', () => {
    expect(() => encodeQR('a\ud800b')).toThrow(/unpaired surrogate \(U\+D800\) at index 1/);
    expect(() => encodeQR('\udc00')).toThrow(EncodeError);
    expect(encodeQR('emoji 🎉').text).toBe('emoji 🎉'); // valid pairs still fine
  });

  it('rejects oversized input quickly', () => {
    const t0 = performance.now();
    expect(() => encodeQR('x'.repeat(2_000_000))).toThrow(/too long/);
    expect(() => encodeQR(new Uint8Array(2_000_000))).toThrow(/too long/);
    expect(() => encodeMicroQR('1'.repeat(1000))).toThrow(/too long/);
    expect(() => encodeRMQR('x'.repeat(10_000))).toThrow(/too long/);
    // Just over the real limit still goes through the normal (fast) path.
    expect(() => encodeQR('a'.repeat(2954), { ecLevel: 'L' })).toThrow(EncodeError);
    expect(performance.now() - t0).toBeLessThan(1500);
  });

  it('validates rMQR version type and maxWidth', () => {
    expect(() => encodeRMQR('x', { version: 13 as never })).toThrow(EncodeError);
    expect(() => encodeRMQR('x', { maxWidth: Number.NaN })).toThrow(/maxWidth/);
    expect(() => encodeRMQR('x', { maxWidth: 10 })).toThrow(/maxWidth/);
  });

  it('validates terminal options', () => {
    const qr = encodeQR('x');
    expect(() => toTerminal(qr, { margin: Number.NaN })).toThrow(TypeError);
    expect(() => toTerminal(qr, { margin: -3 })).toThrow(TypeError);
    expect(() => toTerminal(qr, { barHeight: 1.5 })).toThrow(TypeError);
  });
});

describe('SVG output', () => {
  it('strips characters that XML 1.0 forbids', () => {
    const svg = toSVG(encodeQR('hi￾there￿'), { title: 'a\u0001b' });
    expect(svg).toContain('<desc id="');
    expect(svg).toContain('>hithere</desc>');
    expect(svg).toContain('>ab</title>');
    expect(new DOMParserLike(svg).ok).toBe(true);
  });

  it('gives different default ids to different titles of the same data', () => {
    const qr = encodeQR('same');
    const id = (svg: string) => /aria-labelledby="([^"]+)"/.exec(svg)![1];
    expect(id(toSVG(qr, { title: 'One' }))).not.toBe(id(toSVG(qr, { title: 'Two' })));
    expect(id(toSVG(qr, { title: 'One' }))).toBe(id(toSVG(qr, { title: 'One' })));
  });

  it('logs each distinct default warning only once', () => {
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (let i = 0; i < 3; i++) toSVG(encodeQR('x'), { foreground: '#dddddd' });
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });
});

/** Minimal well-formedness check usable in Node and browsers: no forbidden characters remain. */
class DOMParserLike {
  ok: boolean;
  constructor(xml: string) {
    this.ok = !/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/.test(xml);
  }
}

describe('symbol types', () => {
  it('report precise version, level and mask per format', () => {
    const r = encodeRMQR('x');
    expect(r.mask).toBeNull();
    expect(r.version).toMatch(/^R\d+x\d+$/);
    expect(Object.isFrozen(RMQR_SIZES) && Object.isFrozen(RMQR_SIZES[0])).toBe(true);
    expect(RMQR_SIZES[0]).toEqual({ name: 'R7x43', width: 43, height: 7 });
  });
});

describe('payload fixes', () => {
  it('all-day events use the local calendar date', () => {
    const local = new Date(2026, 11, 8); // midnight local time, any zone
    expect(event({ title: 'x', start: local, allDay: true })).toContain('DTSTART;VALUE=DATE:20261208');
  });

  it('geo never uses exponent notation and rejects non-finite altitude', () => {
    expect(geo(1e-7, 2)).toBe('geo:0.0000001,2');
    expect(geo(-0, 0)).toBe('geo:0,0');
    expect(geo(55.95330001, -3.18829999)).toBe('geo:55.9533,-3.1883');
    expect(() => geo(0, 0, Number.NaN)).toThrow(RangeError);
    expect(() => geo(0, 0, Infinity)).toThrow(RangeError);
  });

  it('escapes a lone carriage return', () => {
    expect(vcard({ name: 'A', note: 'x\ry' })).toContain(String.raw`NOTE:x\ny`);
    expect(event({ title: 'a\rb', start: new Date(0) })).toContain(String.raw`SUMMARY:a\nb`);
  });
});

describe('second review fixes', () => {
  const recorder = () => {
    const fills: number[][] = [];
    const ctx = {
      fillStyle: '' as unknown,
      font: '',
      textAlign: '',
      fillRect: (x: number, y: number, w: number, h: number) => void fills.push([x, y, w, h]),
      clearRect: () => {},
      fillText: () => {},
    };
    return { ctx, fills };
  };

  it('fills the whole canvas at fractional scales', () => {
    for (const scale of [1.01, 1.3, 1.5, 2.49]) {
      const { ctx, fills } = recorder();
      const canvas = toCanvas(encodeQR('hi'), { width: 0, height: 0, getContext: () => ctx }, { scale, onWarning: false });
      expect(fills[0]).toEqual([0, 0, canvas.width, canvas.height]);
      const size = drawToContext(encodeQR('hi'), recorder().ctx, { scale, onWarning: false });
      expect(size).toEqual({ width: canvas.width, height: canvas.height });
    }
  });

  it('keeps EAN-13 / UPC-A outer labels inside the image when margin is 0', () => {
    for (const symbol of [encodeEAN13('590123412345'), encodeUPCA('03600029145')]) {
      const svg = toSVG(symbol, { margin: 0 });
      const width = Number(/viewBox="0 0 ([\d.]+)/.exec(svg)![1]);
      for (const [, x] of svg.matchAll(/<text x="([-\d.]+)"/g)) {
        expect(Number(x) - 3).toBeGreaterThanOrEqual(0);
        expect(Number(x) + 3).toBeLessThanOrEqual(width);
      }
    }
    // Default margins are already wide enough and are unchanged.
    expect(toSVG(encodeEAN13('590123412345'))).toMatch(/viewBox="0 0 113 /);
  });

  it('gives specific errors for a bad Micro QR mode and a conflicting rMQR height', () => {
    expect(() => encodeMicroQR('abc', { mode: 'numeric' })).toThrow(/cannot be encoded in numeric mode/);
    expect(() => encodeRMQR('abc', { version: 'R7x43', height: 9 })).toThrow(/"R7x43" does not have height 9/);
    expect(() => encodeRMQR('abc', { height: 8 })).toThrow(/Invalid rMQR height 8/);
  });

  it('leaves the @ of mailto addresses unencoded', () => {
    expect(email({ to: 'a+b@c.co', cc: ['"x@y"@d.co'] })).toBe('mailto:a%2Bb@c.co?cc=%22x%40y%22@d.co');
  });
});
