import { describe, expect, it } from 'vitest';
import { checkColors, contrastRatio, relativeLuminance } from '../../src/index.js';
import { parseColor, toHex } from '../../src/render/color.js';

describe('colour utilities', () => {
  it('parses every hex form and transparent', () => {
    expect(parseColor('#abc')).toEqual({ r: 0xaa, g: 0xbb, b: 0xcc, a: 255 });
    expect(parseColor('#abcd')).toEqual({ r: 0xaa, g: 0xbb, b: 0xcc, a: 0xdd });
    expect(parseColor('#A1B2C3')).toEqual({ r: 0xa1, g: 0xb2, b: 0xc3, a: 255 });
    expect(parseColor('#a1b2c380')).toEqual({ r: 0xa1, g: 0xb2, b: 0xc3, a: 0x80 });
    expect(parseColor(' transparent ').a).toBe(0);
    for (const bad of ['red', '#12', '#12345', 'rgb(0,0,0)', '']) expect(() => parseColor(bad)).toThrow(TypeError);
    expect(toHex(parseColor('#ABC'))).toBe('#aabbcc');
  });

  it('computes WCAG luminance and contrast', () => {
    expect(relativeLuminance('#000000')).toBe(0);
    expect(relativeLuminance('#ffffff')).toBeCloseTo(1, 10);
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 5);
    expect(contrastRatio('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
    // Transparent background is treated as white.
    expect(contrastRatio('#000000', 'transparent')).toBeCloseTo(21, 5);
  });

  it('flags low contrast and inversion only when present', () => {
    expect(checkColors('#000000', '#ffffff')).toEqual([]);
    expect(checkColors('#1a237e', '#fff8e1')).toEqual([]);
    expect(checkColors('#777777', '#ffffff').map((w) => w.code)).toEqual(['low-contrast']);
    expect(checkColors('#ffffff', '#000000').map((w) => w.code)).toEqual(['inverted-colors']);
    expect(checkColors('#00000020', '#ffffff').map((w) => w.code)).toEqual(['low-contrast']);
  });
});
