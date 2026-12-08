import { describe, expect, it } from 'vitest';
import { EncodeError, encodeMicroQR, type MicroQRErrorCorrectionLevel } from '../../src/index.js';
import { decodeSymbol } from '../decode.js';

/** [version, level, numeric capacity, alphanumeric capacity, byte capacity] from ISO/IEC 18004 Table 7. */
const CAPACITY: [1 | 2 | 3 | 4, MicroQRErrorCorrectionLevel, number, number, number][] = [
  [1, 'L', 5, 0, 0],
  [2, 'L', 10, 6, 0],
  [2, 'M', 8, 5, 0],
  [3, 'L', 23, 14, 9],
  [3, 'M', 18, 11, 7],
  [4, 'L', 35, 21, 15],
  [4, 'M', 30, 18, 13],
  [4, 'Q', 21, 13, 9],
];

describe('Micro QR round trips through ZXing', () => {
  it.each(CAPACITY)('M%i-%s at full capacity in every available mode', async (version, ecLevel, num, alnum, bytes) => {
    const cases = [
      '1234567890'.repeat(4).slice(0, num),
      'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.slice(0, alnum),
      'abcdefghijklmnopqrstuvwxyz'.slice(0, bytes),
    ].filter((s) => s.length > 0);
    for (const text of cases) {
      const symbol = encodeMicroQR(text, { version, ecLevel, boostEcLevel: false });
      expect(symbol.version).toBe(`M${version}`);
      expect(symbol.width).toBe(version * 2 + 9);
      expect((await decodeSymbol(symbol, 6))?.text, `M${version}-${ecLevel} ${text}`).toBe(text);
    }
  });

  it.each(CAPACITY)('M%i-%s rejects one character over numeric capacity', (version, ecLevel, num) => {
    expect(() => encodeMicroQR('1'.repeat(num + 1), { version, ecLevel, boostEcLevel: false })).toThrow(EncodeError);
  });

  it.each([0, 1, 2, 3])('mask %i in every version', async (mask) => {
    for (const version of [1, 2, 3, 4] as const) {
      const symbol = encodeMicroQR('12345', { version, mask });
      expect(symbol.mask).toBe(mask);
      expect((await decodeSymbol(symbol, 6))?.text).toBe('12345');
    }
  });

  it('decodes mixed-mode and UTF-8 content', async () => {
    for (const text of ['AB12345678cd', 'héllo', 'Ab1']) {
      expect((await decodeSymbol(encodeMicroQR(text), 6))?.text).toBe(text);
    }
  });

  it('picks the smallest version and boosts EC when free', () => {
    expect(encodeMicroQR('12345').version).toBe('M1');
    expect(encodeMicroQR('123456').version).toBe('M2');
    expect(encodeMicroQR('HELLO').version).toBe('M2');
    expect(encodeMicroQR('hello').version).toBe('M3');
    expect(encodeMicroQR('12345678', { ecLevel: 'L' }).ecLevel).toBe('M');
  });

  it('supports forced modes and rejects modes the version lacks', async () => {
    expect((await decodeSymbol(encodeMicroQR('ABC', { mode: 'alphanumeric' }), 6))?.text).toBe('ABC');
    expect(encodeMicroQR('123', { mode: 'byte' }).version).toBe('M3');
    expect(() => encodeMicroQR('ABC', { mode: 'byte', version: 'M2' })).toThrow(EncodeError);
  });

  it('accepts version as a string or number', () => {
    expect(encodeMicroQR('1', { version: 'M3' }).version).toBe('M3');
    expect(encodeMicroQR('1', { version: 3 }).version).toBe('M3');
  });

  it('validates options and content', () => {
    expect(() => encodeMicroQR('A', { version: 'M1' })).toThrow(EncodeError); // M1 is numeric-only
    expect(() => encodeMicroQR('1', { version: 'M3', ecLevel: 'Q' })).toThrow(EncodeError);
    expect(() => encodeMicroQR('1', { ecLevel: 'H' as never })).toThrow(EncodeError);
    expect(() => encodeMicroQR('1', { version: 'M5' as never })).toThrow(EncodeError);
    expect(() => encodeMicroQR('1', { mask: 4 })).toThrow(EncodeError);
    expect(() => encodeMicroQR('a'.repeat(16))).toThrow(EncodeError);
  });
});
