import { BitBuffer } from '../core/bit-buffer.js';
import { EncodeError } from '../core/errors.js';
import { reedSolomonEncode } from '../core/reed-solomon.js';
import {
  createMatrixSymbol,
  type MicroQRErrorCorrectionLevel,
  type MicroQRSymbol,
  type MicroQRVersion,
} from '../core/symbol.js';
import { Grid, QR_MASKS, applyMask, bchEncode, drawFinder, placeBits } from './common.js';
import { type Mode, type SegmentSpec, optimalSegments, singleModeSegment, toUnits, writeSegments } from './segments.js';

export type { MicroQRErrorCorrectionLevel, MicroQRVersion };

export interface MicroQROptions {
  /** Error correction level. Default `'L'`. M1 is error-detection only; Q requires M4. */
  ecLevel?: MicroQRErrorCorrectionLevel;
  /** Force a version (`'M1'`–`'M4'` or 1–4). */
  version?: MicroQRVersion | 1 | 2 | 3 | 4;
  /** Force a mask pattern (0–3). Default: chosen by the Micro QR evaluation rule. */
  mask?: number;
  /** Raise the EC level if it fits in the same version. Default `true`. */
  boostEcLevel?: boolean;
  /** Encoding mode. `'auto'` (default) mixes modes for the shortest bit stream. */
  mode?: 'auto' | Mode;
}

const LEVELS: readonly MicroQRErrorCorrectionLevel[] = ['L', 'M', 'Q'];

/** [dataBits, dataCodewords, ecCodewords] indexed by version-1 then level; null = unavailable. */
const CAPACITY: readonly (readonly ([number, number, number] | null)[])[] = [
  [[20, 3, 2], null, null],
  [[40, 5, 5], [32, 4, 6], null],
  [[84, 11, 6], [68, 9, 8], null],
  [[128, 16, 8], [112, 14, 10], [80, 10, 14]],
];

/** Micro QR masks 0–3 correspond to QR masks 1, 4, 6 and 7. */
const MICRO_MASKS = [QR_MASKS[1]!, QR_MASKS[4]!, QR_MASKS[6]!, QR_MASKS[7]!];

function microSpec(version: number): SegmentSpec {
  const indicators: Record<Mode, number | undefined> = {
    numeric: 0,
    alphanumeric: version >= 2 ? 1 : undefined,
    byte: version >= 3 ? 2 : undefined,
  };
  const countBits: Record<Mode, number> = {
    numeric: version + 2,
    alphanumeric: version + 1,
    byte: version + 1,
  };
  return {
    modeBits: version - 1,
    modeIndicator: (mode) => indicators[mode],
    countBits: (mode) => countBits[mode],
  };
}

function parseVersion(v: MicroQROptions['version']): number | undefined {
  if (v === undefined) return undefined;
  const n = typeof v === 'string' ? Number(/^M([1-4])$/i.exec(v)?.[1]) : v;
  if (!Number.isInteger(n) || n < 1 || n > 4) throw new EncodeError(`Invalid Micro QR version "${v}" (use M1–M4)`);
  return n;
}

/** Encode text or bytes as a Micro QR Code (ISO/IEC 18004, M1–M4). */
export function encodeMicroQR(data: string | Uint8Array, options: MicroQROptions = {}): MicroQRSymbol {
  const ecLevel = options.ecLevel ?? 'L';
  if (!LEVELS.includes(ecLevel)) throw new EncodeError(`Invalid ecLevel "${ecLevel}" for Micro QR (use L, M or Q)`);
  const forced = parseVersion(options.version);
  if (options.mask !== undefined && (!Number.isInteger(options.mask) || options.mask < 0 || options.mask > 3)) {
    throw new EncodeError(`mask must be an integer from 0 to 3, got ${options.mask}`);
  }
  const mode = options.mode ?? 'auto';
  const units = toUnits(data, 35, 'Micro QR');
  const levelIndex = LEVELS.indexOf(ecLevel);

  let chosen: { version: number; bits: BitBuffer } | undefined;
  for (let version = forced ?? 1; version <= (forced ?? 4); version++) {
    const cap = CAPACITY[version - 1]![levelIndex];
    if (!cap) continue;
    const spec = microSpec(version);
    let segments;
    if (mode === 'auto') segments = optimalSegments(units, spec);
    else {
      const seg = singleModeSegment(mode, units);
      if (!seg) throw new EncodeError(`Input cannot be encoded in ${mode} mode`);
      segments = spec.modeIndicator(mode) !== undefined ? [seg] : null;
    }
    if (!segments) continue;
    const bits = new BitBuffer();
    if (!writeSegments(segments, spec, bits)) continue;
    if (bits.length <= cap[0]) {
      chosen = { version, bits };
      break;
    }
  }
  if (!chosen) {
    const where = forced ? `version M${forced}` : 'any version';
    throw new EncodeError(`Data cannot be encoded as Micro QR at EC level ${ecLevel} in ${where}`);
  }

  const { version, bits } = chosen;
  let level = levelIndex;
  if (options.boostEcLevel !== false) {
    for (let l = levelIndex + 1; l < LEVELS.length; l++) {
      const cap = CAPACITY[version - 1]![l];
      if (cap && bits.length <= cap[0]) level = l;
    }
  }
  const [dataBits, dataCodewords, ecCodewords] = CAPACITY[version - 1]![level]!;
  padMicro(bits, dataBits, dataCodewords, version);

  const dataBytes = bits.toBytes();
  const ec = reedSolomonEncode(dataBytes, ecCodewords);
  const stream = new BitBuffer();
  stream.appendBuffer(bits);
  for (const b of ec) stream.append(b, 8);

  const size = version * 2 + 9;
  const base = new Grid(size, size);
  for (let i = 0; i < size; i++) {
    base.setFunction(i, 0, i % 2 === 0);
    base.setFunction(0, i, i % 2 === 0);
  }
  drawFinder(base, 0, 0);
  for (let i = 0; i <= 7; i++) {
    base.setFunction(i, 7, 0);
    base.setFunction(7, i, 0);
  }
  for (let i = 1; i <= 8; i++) {
    base.setFunction(i, 8, 0);
    base.setFunction(8, i, 0);
  }
  placeBits(base, stream, size - 1);

  const symbolNumber = version === 1 ? 0 : (version - 1) * 2 + level - 1;
  const masks = options.mask !== undefined ? [options.mask] : [0, 1, 2, 3];
  let best: Grid | undefined;
  let bestMask = -1;
  let bestScore = -1;
  for (const m of masks) {
    const grid = base.clone();
    applyMask(grid, MICRO_MASKS[m]!);
    let sum1 = 0;
    let sum2 = 0;
    for (let i = 1; i < size; i++) {
      sum1 += grid.get(size - 1, i);
      sum2 += grid.get(i, size - 1);
    }
    const score = sum1 <= sum2 ? sum1 * 16 + sum2 : sum2 * 16 + sum1;
    if (score > bestScore) {
      bestScore = score;
      bestMask = m;
      best = grid;
    }
  }

  const format = microFormatBits(symbolNumber, bestMask);
  for (let i = 1; i <= 8; i++) best!.setFunction(i, 8, (format >>> (15 - i)) & 1);
  for (let i = 1; i <= 7; i++) best!.setFunction(8, i, (format >>> (i - 1)) & 1);

  return createMatrixSymbol<MicroQRSymbol>({
    format: 'microqr',
    width: size,
    height: size,
    modules: best!.modules,
    quietZone: 2,
    version: `M${version}` as MicroQRVersion,
    ecLevel: version === 1 ? 'L' : LEVELS[level]!,
    mask: bestMask,
    ...(typeof data === 'string' ? { text: data } : {}),
  });
}

export function microFormatBits(symbolNumber: number, mask: number): number {
  return bchEncode((symbolNumber << 2) | mask, 0x537, 10) ^ 0x4445;
}

/** Terminator and padding for Micro QR, where M1 and M3 end in a 4-bit codeword. */
function padMicro(bits: BitBuffer, capacity: number, dataCodewords: number, version: number): void {
  const terminator = version * 2 + 1;
  const shortLast = version === 1 || version === 3;
  let left = capacity - bits.length;
  const t = Math.min(terminator, left);
  bits.append(0, t);
  left -= t;
  if (shortLast && left > 0 && left <= 4) {
    bits.append(0, left);
    left = 0;
  }
  if (left > 0) {
    const align = (8 - (bits.length % 8)) % 8;
    bits.append(0, align);
    left -= align;
    if (shortLast) left -= 4;
    for (let i = 0; i < Math.floor(left / 8); i++) bits.append(i % 2 === 0 ? 0xec : 0x11, 8);
    if (shortLast) bits.append(0, 4);
  }
  if (bits.length !== capacity || Math.ceil(capacity / 8) !== dataCodewords) {
    throw new Error(`Micro QR padding error: ${bits.length}/${capacity}`);
  }
}
