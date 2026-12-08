import { EncodeError } from '../core/errors.js';
import { createLinearSymbol, type LinearSymbol } from '../core/symbol.js';
import { withCheckDigit } from './ean.js';

// Wide (1) / narrow (0) elements for digits 0–9.
const PATTERNS = ['00110', '10001', '01001', '11000', '00101', '10100', '01100', '00011', '10010', '01010'];
const WIDE = 3;

function build(format: 'itf' | 'itf14', digits: string): LinearSymbol {
  const modules: number[] = [1, 0, 1, 0]; // start: narrow bar, space, bar, space
  for (let i = 0; i < digits.length; i += 2) {
    const bars = PATTERNS[Number(digits[i])]!;
    const spaces = PATTERNS[Number(digits[i + 1])]!;
    for (let k = 0; k < 5; k++) {
      for (let w = 0; w < (bars[k] === '1' ? WIDE : 1); w++) modules.push(1);
      for (let w = 0; w < (spaces[k] === '1' ? WIDE : 1); w++) modules.push(0);
    }
  }
  for (let w = 0; w < WIDE; w++) modules.push(1); // stop: wide bar, narrow space, narrow bar
  modules.push(0, 1);
  return createLinearSymbol({
    format,
    modules: Uint8Array.from(modules),
    guards: null,
    quietZone: { left: 10, right: 10 },
    text: digits,
    labels: [{ text: digits, x: modules.length / 2 }],
  });
}

/** Interleaved 2 of 5. Input must be an even number of digits. */
export function encodeITF(data: string): LinearSymbol {
  if (!/^\d+$/.test(data)) throw new EncodeError('ITF accepts digits only');
  if (data.length % 2 !== 0) throw new EncodeError('ITF requires an even number of digits (prefix a 0)');
  return build('itf', data);
}

/** ITF-14 (GTIN-14) from 13 digits (check digit added) or 14 digits (verified). */
export function encodeITF14(data: string): LinearSymbol {
  return build('itf14', withCheckDigit(data, 13, 'ITF-14'));
}
