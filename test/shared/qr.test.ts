import { describe, expect, it } from 'vitest';
import { EncodeError, encodeQR, toTerminal, type QRErrorCorrectionLevel } from '../../src/index.js';
import { qrDataCodewords } from '../../src/qr/qr.js';
import { decodeSymbol } from '../decode.js';

const LEVELS: QRErrorCorrectionLevel[] = ['L', 'M', 'Q', 'H'];

/** Alphanumeric payload that exactly fills a version/level. */
function fill(version: number, level: QRErrorCorrectionLevel): string {
  const bits = qrDataCodewords(version, level) * 8;
  const header = 4 + (version <= 9 ? 9 : version <= 26 ? 11 : 13);
  const pairs = Math.floor((bits - header) / 11);
  const extra = bits - header - pairs * 11 >= 6 ? 1 : 0;
  const n = pairs * 2 + extra;
  const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
  // Avoid long digit runs so the optimiser keeps a single alphanumeric segment.
  return Array.from({ length: n }, (_, i) => alphabet[10 + ((i * 7) % 35)]).join('');
}

describe('QR Code round trips through ZXing', () => {
  it.each(Array.from({ length: 40 }, (_, i) => i + 1))('version %i at every EC level, filled to capacity', async (version) => {
    for (const ecLevel of LEVELS) {
      const text = fill(version, ecLevel);
      const symbol = encodeQR(text, { ecLevel, version, boostEcLevel: false });
      expect(symbol.version).toBe(version);
      expect(symbol.ecLevel).toBe(ecLevel);
      expect(symbol.width).toBe(version * 4 + 17);
      const decoded = await decodeSymbol(symbol, version > 20 ? 2 : 3);
      expect(decoded?.text, `v${version}-${ecLevel}`).toBe(text);
    }
  });

  it.each([0, 1, 2, 3, 4, 5, 6, 7])('mask %i', async (mask) => {
    const symbol = encodeQR('https://keystack.org/mask-test', { mask, version: 3 });
    expect(symbol.mask).toBe(mask);
    expect((await decodeSymbol(symbol))?.text).toBe('https://keystack.org/mask-test');
  });

  it.each([
    ['numeric', '31415926535897932384626433832795028841971'],
    ['alphanumeric', 'HELLO WORLD $%*+-./:'],
    ['byte', 'lower case & symbols {}[]'],
    ['mixed', 'ORDER 0123456789012345678901234567 for keystack'],
    ['UTF-8', 'Grüße aus Edinburgh — 日本語 ✓ 🎉'],
    ['newlines', 'line 1\nline 2\r\nline 3'],
    ['single character', 'a'],
  ])('%s content', async (_name, text) => {
    const symbol = encodeQR(text);
    expect((await decodeSymbol(symbol))?.text).toBe(text);
  });

  it('encodes binary input in byte mode', async () => {
    const bytes = Uint8Array.from({ length: 64 }, (_, i) => (i * 53) & 0xff);
    const decoded = await decodeSymbol(encodeQR(bytes));
    expect(Array.from(decoded!.bytes)).toEqual(Array.from(bytes));
    expect(encodeQR(bytes).text).toBeUndefined();
  });

  it('declares UTF-8 with an ECI designator when requested', async () => {
    const text = 'Ελληνικά';
    const decoded = await decodeSymbol(encodeQR(text, { eci: true }));
    expect(decoded?.text).toBe(text);
    expect(decoded?.hasECI).toBe(true);
    expect((await decodeSymbol(encodeQR(text)))?.hasECI).toBe(false);
  });

  it('encodes empty input as a valid version 1 symbol', () => {
    // ZXing does not report empty-content symbols, so check structure only.
    const symbol = encodeQR('');
    expect(symbol.version).toBe(1);
    expect(symbol.ecLevel).toBe('H');
  });

  it.each([
    ['numeric', '0123456789'],
    ['alphanumeric', 'ABC123'],
    ['byte', 'abc'],
  ] as const)('forced %s mode', async (mode, text) => {
    expect((await decodeSymbol(encodeQR(text, { mode })))?.text).toBe(text);
  });
});

describe('QR Code version and EC selection', () => {
  it('chooses the smallest version that fits (capacity boundaries)', () => {
    // Version 1-L capacities: 41 numeric, 25 alphanumeric, 17 bytes.
    expect(encodeQR('1'.repeat(41), { ecLevel: 'L', boostEcLevel: false }).version).toBe(1);
    expect(encodeQR('1'.repeat(42), { ecLevel: 'L', boostEcLevel: false }).version).toBe(2);
    expect(encodeQR('A'.repeat(25), { ecLevel: 'L', boostEcLevel: false }).version).toBe(1);
    expect(encodeQR('A'.repeat(26), { ecLevel: 'L', boostEcLevel: false }).version).toBe(2);
    expect(encodeQR('a'.repeat(17), { ecLevel: 'L', boostEcLevel: false }).version).toBe(1);
    expect(encodeQR('a'.repeat(18), { ecLevel: 'L', boostEcLevel: false }).version).toBe(2);
  });

  it('reaches the maximum capacity of version 40 and rejects one more character', () => {
    expect(encodeQR('9'.repeat(7089), { ecLevel: 'L' }).version).toBe(40);
    expect(encodeQR('a'.repeat(2953), { ecLevel: 'L' }).version).toBe(40);
    expect(() => encodeQR('9'.repeat(7090), { ecLevel: 'L' })).toThrow(EncodeError);
    expect(() => encodeQR('a'.repeat(2954), { ecLevel: 'L' })).toThrow(EncodeError);
  });

  it('boosts the EC level when it costs nothing', () => {
    expect(encodeQR('HI', { ecLevel: 'L' }).ecLevel).toBe('H');
    expect(encodeQR('HI', { ecLevel: 'L', boostEcLevel: false }).ecLevel).toBe('L');
  });

  it('mixed-mode segmentation beats any single mode', () => {
    const text = `abc${'1'.repeat(60)}xyz`;
    const mixed = encodeQR(text, { ecLevel: 'L', boostEcLevel: false });
    const byteOnly = encodeQR(text, { ecLevel: 'L', boostEcLevel: false, mode: 'byte' });
    expect(mixed.version).toBeLessThan(byteOnly.version as number);
  });

  it('respects minVersion and maxVersion', () => {
    expect(encodeQR('A', { minVersion: 5 }).version).toBe(5);
    expect(() => encodeQR('a'.repeat(100), { maxVersion: 2 })).toThrow(/versions 1–2/);
  });

  it('validates options', () => {
    expect(() => encodeQR('x', { ecLevel: 'X' as never })).toThrow(EncodeError);
    expect(() => encodeQR('x', { version: 41 })).toThrow(EncodeError);
    expect(() => encodeQR('x', { version: 1.5 })).toThrow(EncodeError);
    expect(() => encodeQR('x', { mask: 8 })).toThrow(EncodeError);
    expect(() => encodeQR('x', { minVersion: 5, maxVersion: 2 })).toThrow(EncodeError);
    expect(() => encodeQR('abc', { mode: 'numeric' })).toThrow(/numeric mode/);
  });
});

describe('QR Code output is stable', () => {
  it('matches the snapshot for a fixed input', () => {
    const symbol = encodeQR('https://keystack.org', { ecLevel: 'M' });
    expect({ version: symbol.version, ecLevel: symbol.ecLevel, mask: symbol.mask }).toMatchInlineSnapshot(`
      {
        "ecLevel": "Q",
        "mask": 7,
        "version": 2,
      }
    `);
    expect(toTerminal(symbol, { margin: 0 })).toMatchSnapshot();
  });

  it('is deterministic', () => {
    expect(encodeQR('same input').modules).toEqual(encodeQR('same input').modules);
  });

  it('exposes an immutable symbol with isDark bounds checking', () => {
    const symbol = encodeQR('A');
    expect(Object.isFrozen(symbol)).toBe(true);
    expect(symbol.isDark(0, 0)).toBe(true); // finder corner
    expect(symbol.isDark(-1, 0)).toBe(false);
    expect(symbol.isDark(symbol.width, 0)).toBe(false);
  });
});
