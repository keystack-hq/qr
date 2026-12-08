import { describe, expect, it } from 'vitest';
import { EncodeError, RMQR_SIZES, encodeRMQR } from '../../src/index.js';
import { RMQR_TABLE as RMQR_VERSIONS } from '../../src/qr/rmqr.js';
import { decodeSymbol } from '../decode.js';

/** Byte-mode text that exactly fills a version's data capacity. */
function fillBytes(index: number, level: 'M' | 'H'): string {
  const v = RMQR_VERSIONS[index]!;
  const n = Math.floor((v.data[level] * 8 - 3 - v.countBits.byte) / 8);
  return Array.from({ length: Math.min(n, 2 ** v.countBits.byte - 1) }, (_, i) => 'abcdefghijklmnopqrstuvwxyz'[i % 26]).join('');
}

describe('rMQR round trips through ZXing', () => {
  it.each(RMQR_VERSIONS.map((v, i) => [v.name, i] as const))('%s at M and H, filled to capacity', async (name, index) => {
    for (const ecLevel of ['M', 'H'] as const) {
      const text = fillBytes(index, ecLevel);
      const symbol = encodeRMQR(text, { version: name, ecLevel, boostEcLevel: false });
      expect(symbol.version).toBe(name);
      expect(symbol.ecLevel).toBe(ecLevel);
      expect(`R${symbol.height}x${symbol.width}`).toBe(name);
      expect((await decodeSymbol(symbol, 4))?.text, `${name}-${ecLevel}`).toBe(text);
    }
  });

  it('rejects data over the forced version capacity', () => {
    const text = `${fillBytes(0, 'M')}x`;
    expect(() => encodeRMQR(text, { version: 'R7x43', boostEcLevel: false })).toThrow(EncodeError);
  });

  it('decodes numeric, alphanumeric and mixed content', async () => {
    for (const text of ['0123456789'.repeat(5), 'HTTPS://KEYSTACK.ORG/ABC', 'Batch 2026-12-08 / Lot 4471']) {
      expect((await decodeSymbol(encodeRMQR(text)))?.text).toBe(text);
    }
  });

  it('chooses the smallest-area version that fits', () => {
    expect(encodeRMQR('123').version).toBe('R11x27');
    const big = encodeRMQR('x'.repeat(100));
    const fits = RMQR_VERSIONS.filter((v) => v.data.M * 8 >= 3 + v.countBits.byte + 800 && 100 < 2 ** v.countBits.byte);
    expect(big.width * big.height).toBe(Math.min(...fits.map((v) => v.width * v.height)));
  });

  it('constrains height and width', async () => {
    const s = encodeRMQR('https://keystack.org', { height: 7 });
    expect(s.height).toBe(7);
    expect((await decodeSymbol(s))?.text).toBe('https://keystack.org');
    const narrow = encodeRMQR('12345678901234567890', { maxWidth: 43 });
    expect(narrow.width).toBeLessThanOrEqual(43);
    expect(() => encodeRMQR('x'.repeat(100), { height: 7 })).toThrow(EncodeError);
  });

  it('supports forced modes', async () => {
    expect((await decodeSymbol(encodeRMQR('12345', { mode: 'byte' })))?.text).toBe('12345');
    expect(() => encodeRMQR('abc', { mode: 'numeric' })).toThrow(/numeric mode/);
  });

  it('validates options', () => {
    expect(() => encodeRMQR('1', { ecLevel: 'L' as never })).toThrow(EncodeError);
    expect(() => encodeRMQR('1', { version: 'R8x43' })).toThrow(EncodeError);
    expect(() => encodeRMQR('1', { height: 8 })).toThrow(EncodeError);
    expect(encodeRMQR('1', { version: 'r7x43' }).version).toBe('R7x43');
  });
});
