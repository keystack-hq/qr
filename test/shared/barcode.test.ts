import { describe, expect, it } from 'vitest';
import {
  EncodeError,
  encodeBarcode,
  encodeCode128,
  encodeCode39,
  encodeEAN13,
  encodeEAN8,
  encodeITF,
  encodeITF14,
  encodeUPCA,
  type LinearFormat,
} from '../../src/index.js';
import { decodeSymbol } from '../decode.js';

async function decodeText(symbol: ReturnType<typeof encodeBarcode>) {
  const d = await decodeSymbol(symbol, 2);
  // ZXing reports UPC-A in its 13-digit GTIN form.
  return symbol.format === 'upca' && d?.text.length === 13 ? d.text.slice(1) : d?.text;
}

describe('Code 128', () => {
  it.each([
    'Hello, World!',
    '1234567890',
    '0',
    'ABC123456789xyz',
    'tab\there',
    '\x00\x01control\x1f',
    'MiXeD 1234 case 56 789',
    'https://keystack.org/p/12345',
  ])('round trips %j', async (text) => {
    expect(await decodeText(encodeCode128(text))).toBe(text);
  });

  it('round trips 200 random ASCII strings', async () => {
    let seed = 42;
    const rand = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let i = 0; i < 200; i++) {
      const len = 1 + Math.floor(rand() * 30);
      // Bias towards digits so code set C switching is exercised.
      const text = Array.from({ length: len }, () =>
        rand() < 0.4 ? String(Math.floor(rand() * 10)) : String.fromCharCode(Math.floor(rand() * 128)),
      ).join('');
      expect(await decodeText(encodeCode128(text)), JSON.stringify(text)).toBe(text);
    }
  });

  it('uses code set C for digit pairs (optimal length)', () => {
    // Start C + 2 data + checksum = 4 symbols × 11 modules, plus 13-module stop.
    expect(encodeCode128('1234').width).toBe(4 * 11 + 13);
    // Odd digit run: start B '1' switch-C '23' '45' → 5 symbols + checksum.
    expect(encodeCode128('12345').width).toBe(6 * 11 + 13);
  });

  it('encodes GS1-128 with FNC1', async () => {
    const symbol = encodeCode128('0109501101530003\x1d10ABC', { gs1: true });
    const decoded = await decodeSymbol(symbol, 2);
    expect(decoded?.symbologyIdentifier).toBe(']C1');
    expect(decoded?.text).toBe('0109501101530003\x1d10ABC');
  });

  it('rejects non-ASCII and empty input', () => {
    expect(() => encodeCode128('é')).toThrow(/ASCII/);
    expect(() => encodeCode128('')).toThrow(EncodeError);
  });
});

describe('EAN / UPC', () => {
  it.each([
    ['ean13', '590123412345', '5901234123457'],
    ['ean13', '4006381333931', '4006381333931'],
    ['ean13', '000000000000', '0000000000000'],
    ['ean8', '9638507', '96385074'],
    ['ean8', '55123457', '55123457'],
    ['upca', '03600029145', '036000291452'],
    ['upca', '725272730706', '725272730706'],
  ] as const)('%s %s → %s', async (format, input, expected) => {
    const symbol = encodeBarcode(input, format);
    expect(symbol.text).toBe(expected);
    expect(await decodeText(symbol)).toBe(expected);
  });

  it('covers every EAN-13 parity pattern', async () => {
    for (let first = 0; first <= 9; first++) {
      const symbol = encodeEAN13(`${first}12345678901`);
      expect(symbol.width).toBe(95);
      expect(await decodeText(symbol)).toBe(symbol.text);
    }
  });

  it('marks guard bars and positions labels', () => {
    const ean = encodeEAN13('5901234123457');
    expect(Array.from(ean.guards!.slice(0, 4))).toEqual([1, 1, 1, 0]); // start guard region
    expect(Array.from(ean.guards!.slice(45, 50))).toEqual([1, 1, 1, 1, 1]); // centre guard
    expect(ean.labels.map((l) => l.text).join('')).toBe('5901234123457');
    expect(encodeEAN8('96385074').width).toBe(67);
    const upc = encodeUPCA('036000291452');
    expect(upc.labels[0]!.text).toBe('0');
    expect(upc.labels.at(-1)!.text).toBe('2');
  });

  it('rejects bad check digits, lengths and characters', () => {
    expect(() => encodeEAN13('5901234123458')).toThrow(/check digit: expected 7/);
    expect(() => encodeEAN13('59012341234')).toThrow(/12 digits/);
    expect(() => encodeEAN8('12A4567')).toThrow(/digits only/);
    expect(() => encodeUPCA('036000291453')).toThrow(EncodeError);
  });
});

describe('Code 39', () => {
  it.each(['CODE39', 'HELLO WORLD', '1234-5678.90', '$/+%', 'A'])('round trips %j', async (text) => {
    expect(await decodeText(encodeCode39(text))).toBe(text);
  });

  it('appends a mod-43 check character', () => {
    expect(encodeCode39('CODE39', { checkDigit: true }).text).toBe('CODE39W');
  });

  it('rejects unsupported characters with a hint for lower case', () => {
    expect(() => encodeCode39('abc')).toThrow(/upper-case/);
    expect(() => encodeCode39('A_B')).toThrow(EncodeError);
  });
});

describe('ITF', () => {
  it.each(['12345678', '00', '0123456789', '9876543210123456'])('ITF round trips %s', async (text) => {
    const symbol = encodeITF(text);
    const decoded = await decodeText(symbol);
    // ZXing only accepts ITF of 6+ digits by default.
    if (text.length >= 6) expect(decoded).toBe(text);
    expect(symbol.text).toBe(text);
  });

  it('ITF-14 adds and verifies the check digit', async () => {
    const symbol = encodeITF14('1540014128876');
    expect(symbol.text).toBe('15400141288763');
    expect(await decodeText(symbol)).toBe('15400141288763');
    expect(() => encodeITF14('15400141288764')).toThrow(/check digit/);
  });

  it('rejects odd lengths and non-digits', () => {
    expect(() => encodeITF('123')).toThrow(/even/);
    expect(() => encodeITF('12a4')).toThrow(/digits/);
  });
});

describe('encodeBarcode dispatch', () => {
  it.each(['code128', 'code39', 'ean13', 'ean8', 'upca', 'itf', 'itf14'] as LinearFormat[])('%s', (format) => {
    const input = { code128: 'ABC', code39: 'ABC', ean13: '590123412345', ean8: '9638507', upca: '03600029145', itf: '1234', itf14: '1540014128876' }[format];
    const symbol = encodeBarcode(input, format);
    expect(symbol.kind).toBe('linear');
    expect(symbol.format).toBe(format);
  });

  it('rejects unknown formats', () => {
    expect(() => encodeBarcode('1', 'pdf417' as never)).toThrow(/Unknown barcode format/);
  });
});
