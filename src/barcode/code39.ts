import { EncodeError } from '../core/errors.js';
import { createLinearSymbol, type LinearSymbol } from '../core/symbol.js';

const CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%';
// Wide (1) / narrow (0) for bar, space, bar, space, bar, space, bar, space, bar.
// prettier-ignore
const PATTERNS = [
  '000110100','100100001','001100001','101100000','000110001','100110000','001110000','000100101','100100100','001100100',
  '100001001','001001001','101001000','000011001','100011000','001011000','000001101','100001100','001001100','000011100',
  '100000011','001000011','101000010','000010011','100010010','001010010','000000111','100000110','001000110','000010110',
  '110000001','011000001','111000000','010010001','110010000','011010000','010000101','110000100','011000100','010101000',
  '010100010','010001010','000101010',
];
const START_STOP = '010010100';
const WIDE = 3;

export interface Code39Options {
  /** Append a modulo-43 check character. Default `false`. */
  checkDigit?: boolean;
}

function appendChar(pattern: string, out: number[]): void {
  for (let i = 0; i < 9; i++) {
    const w = pattern[i] === '1' ? WIDE : 1;
    for (let k = 0; k < w; k++) out.push(i % 2 === 0 ? 1 : 0);
  }
  out.push(0); // inter-character gap
}

/** Encode Code 39 (digits, upper-case letters and `- . $ / + %` and space). */
export function encodeCode39(data: string, options: Code39Options = {}): LinearSymbol {
  if (data.length === 0) throw new EncodeError('Code 39 input must not be empty');
  const values = [...data].map((c, i) => {
    const v = CHARSET.indexOf(c);
    if (v < 0) {
      const hint = c !== c.toUpperCase() ? ' (Code 39 has no lower case; upper-case the input)' : '';
      throw new EncodeError(`Character "${c}" at position ${i} cannot be encoded in Code 39${hint}`);
    }
    return v;
  });
  let text = data;
  if (options.checkDigit) {
    const check = values.reduce((a, b) => a + b, 0) % 43;
    values.push(check);
    text += CHARSET[check];
  }
  const modules: number[] = [];
  appendChar(START_STOP, modules);
  for (const v of values) appendChar(PATTERNS[v]!, modules);
  appendChar(START_STOP, modules);
  modules.pop(); // no gap after the stop character
  return createLinearSymbol({
    format: 'code39',
    modules: Uint8Array.from(modules),
    guards: null,
    quietZone: { left: 10, right: 10 },
    text,
    labels: [{ text: `*${text}*`, x: modules.length / 2 }],
  });
}
