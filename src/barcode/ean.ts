import { EncodeError } from '../core/errors.js';
import { createLinearSymbol, type LinearLabel, type LinearSymbol } from '../core/symbol.js';
import { appendBits, gs1CheckDigit } from './widths.js';

const L_CODES = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
const R_CODES = /* @__PURE__ */ L_CODES.map((c) => [...c].map((b) => (b === '1' ? '0' : '1')).join(''));
const G_CODES = /* @__PURE__ */ R_CODES.map((c) => [...c].reverse().join(''));
/** L/G parity of the left half, selected by the first EAN-13 digit. */
const PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];

/** Validate digits and append (or verify) the GS1 check digit. */
export function withCheckDigit(input: string, payloadLength: number, name: string): string {
  if (!/^\d+$/.test(input)) throw new EncodeError(`${name} accepts digits only`);
  if (input.length === payloadLength) return input + gs1CheckDigit(input);
  if (input.length === payloadLength + 1) {
    const expected = gs1CheckDigit(input.slice(0, payloadLength));
    if (Number(input[payloadLength]) !== expected) {
      throw new EncodeError(`Invalid ${name} check digit: expected ${expected}, got ${input[payloadLength]}`);
    }
    return input;
  }
  throw new EncodeError(`${name} requires ${payloadLength} digits (or ${payloadLength + 1} with check digit)`);
}

function build(
  format: 'ean13' | 'ean8' | 'upca',
  left: string[],
  right: string[],
  text: string,
  labels: LinearLabel[],
  quietZone: { left: number; right: number },
  extraGuards: [number, number][] = [],
): LinearSymbol {
  const bits: number[] = [];
  const guardRanges: [number, number][] = [];
  const guard = (pattern: string) => {
    guardRanges.push([bits.length, bits.length + pattern.length]);
    appendBits(pattern, bits);
  };
  guard('101');
  for (const c of left) appendBits(c, bits);
  guard('01010');
  for (const c of right) appendBits(c, bits);
  guard('101');
  const guards = new Uint8Array(bits.length);
  for (const [a, b] of [...guardRanges, ...extraGuards]) guards.fill(1, a, b);
  return createLinearSymbol({ format, modules: Uint8Array.from(bits), guards, quietZone, text, labels });
}

const digitLabels = (digits: string, start: number): LinearLabel[] =>
  [...digits].map((d, k) => ({ text: d, x: start + 7 * k + 3.5 }));

/** EAN-13 from 12 digits (check digit added) or 13 digits (check digit verified). */
export function encodeEAN13(data: string): LinearSymbol {
  const d = withCheckDigit(data, 12, 'EAN-13');
  const parity = PARITY[Number(d[0])]!;
  const left = [...d.slice(1, 7)].map((c, i) => (parity[i] === 'L' ? L_CODES : G_CODES)[Number(c)]!);
  const right = [...d.slice(7)].map((c) => R_CODES[Number(c)]!);
  const labels = [{ text: d[0]!, x: -5 }, ...digitLabels(d.slice(1, 7), 3), ...digitLabels(d.slice(7), 50)];
  return build('ean13', left, right, d, labels, { left: 11, right: 7 });
}

/** EAN-8 from 7 digits (check digit added) or 8 digits (check digit verified). */
export function encodeEAN8(data: string): LinearSymbol {
  const d = withCheckDigit(data, 7, 'EAN-8');
  const left = [...d.slice(0, 4)].map((c) => L_CODES[Number(c)]!);
  const right = [...d.slice(4)].map((c) => R_CODES[Number(c)]!);
  const labels = [...digitLabels(d.slice(0, 4), 3), ...digitLabels(d.slice(4), 36)];
  return build('ean8', left, right, d, labels, { left: 7, right: 7 });
}

/** UPC-A from 11 digits (check digit added) or 12 digits (check digit verified). */
export function encodeUPCA(data: string): LinearSymbol {
  const d = withCheckDigit(data, 11, 'UPC-A');
  const left = [...d.slice(0, 6)].map((c) => L_CODES[Number(c)]!);
  const right = [...d.slice(6)].map((c) => R_CODES[Number(c)]!);
  const labels = [
    { text: d[0]!, x: -5 },
    ...digitLabels(d.slice(1, 6), 10),
    ...digitLabels(d.slice(6, 11), 50),
    { text: d[11]!, x: 95 + 5 },
  ];
  // The first and last digits' bars extend like guard bars.
  return build('upca', left, right, d, labels, { left: 9, right: 9 }, [[3, 10], [85, 92]]);
}
