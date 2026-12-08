import { BitBuffer } from '../core/bit-buffer.js';
import { EncodeError } from '../core/errors.js';
import { interleaveBlocks } from '../core/reed-solomon.js';
import {
  createMatrixSymbol,
  type RMQRErrorCorrectionLevel,
  type RMQRSymbol,
  type RMQRVersionName,
} from '../core/symbol.js';
import { Grid, QR_MASKS, applyMask, bchEncode, bytesAsBits, drawAlignment, drawFinder, padDataBits, placeBits } from './common.js';
import { type Mode, type SegmentSpec, optimalSegments, singleModeSegment, toUnits, writeSegments } from './segments.js';

export type { RMQRErrorCorrectionLevel, RMQRVersionName };

export interface RMQROptions {
  /** Error correction level. Default `'M'`. rMQR supports only M and H. */
  ecLevel?: RMQRErrorCorrectionLevel;
  /** Force a version, e.g. `'R13x77'` (case-insensitive). */
  version?: RMQRVersionName | (string & {});
  /** Restrict to a symbol height in modules (7, 9, 11, 13, 15 or 17). */
  height?: number;
  /** Restrict to a maximum symbol width in modules (27–139). */
  maxWidth?: number;
  /** Raise the EC level to H if it fits in the same version. Default `true`. */
  boostEcLevel?: boolean;
  /** Encoding mode. `'auto'` (default) mixes modes for the shortest bit stream. */
  mode?: 'auto' | Mode;
}

interface RMQRVersion {
  readonly name: RMQRVersionName;
  readonly height: number;
  readonly width: number;
  readonly total: number;
  readonly data: Record<RMQRErrorCorrectionLevel, number>;
  readonly blocks: Record<RMQRErrorCorrectionLevel, number>;
  readonly countBits: Record<Mode, number>;
}

// Tables from ISO/IEC 23941:2022 (Tables 1, 3, 6 and 8).
// prettier-ignore
const HEIGHTS = [7,7,7,7,7, 9,9,9,9,9, 11,11,11,11,11,11, 13,13,13,13,13,13, 15,15,15,15,15, 17,17,17,17,17];
// prettier-ignore
const WIDTHS = [43,59,77,99,139, 43,59,77,99,139, 27,43,59,77,99,139, 27,43,59,77,99,139, 43,59,77,99,139, 43,59,77,99,139];
// prettier-ignore
const TOTAL = [13,21,32,44,68, 21,33,49,66,99, 15,31,47,67,89,132, 21,41,60,85,113,166, 51,74,103,136,199, 61,88,122,160,232];
// prettier-ignore
const DATA_M = [6,12,20,28,44, 12,21,31,42,63, 7,19,31,43,57,84, 12,27,38,53,73,106, 33,48,67,88,127, 39,56,78,100,152];
// prettier-ignore
const DATA_H = [3,7,10,14,24, 7,11,17,22,33, 5,11,15,23,29,42, 7,13,20,29,35,54, 15,26,31,48,69, 21,28,38,56,76];
// prettier-ignore
const BLOCKS_M = [1,1,1,1,1, 1,1,1,1,2, 1,1,1,1,2,2, 1,1,1,2,2,3, 1,1,2,2,3, 1,2,2,3,4];
// prettier-ignore
const BLOCKS_H = [1,1,1,1,2, 1,1,2,2,3, 1,1,2,2,2,3, 1,1,2,2,3,4, 2,2,3,4,5, 2,2,3,4,6];
// prettier-ignore
const CCI_NUMERIC = [4,5,6,7,7, 5,6,7,7,8, 4,6,7,7,8,8, 5,6,7,7,8,8, 7,7,8,8,9, 7,8,8,8,9];
// prettier-ignore
const CCI_ALNUM = [3,5,5,6,6, 5,5,6,6,7, 4,5,6,6,7,7, 5,6,6,7,7,8, 6,7,7,7,8, 6,7,7,8,8];
// prettier-ignore
const CCI_BYTE = [3,4,5,5,6, 4,5,5,6,6, 3,5,5,6,6,7, 4,5,6,6,7,7, 6,6,7,7,7, 6,6,7,7,8];

/** Alignment pattern centre columns by symbol width (Table D.1). */
const ALIGNMENT_COLUMNS: Record<number, readonly number[]> = {
  27: [],
  43: [21],
  59: [19, 39],
  77: [25, 51],
  99: [23, 49, 75],
  139: [27, 55, 83, 111],
};

/** Internal per-version tables. */
export const RMQR_TABLE: readonly RMQRVersion[] = /* @__PURE__ */ HEIGHTS.map((height, i) => ({
  name: `R${height}x${WIDTHS[i]}` as RMQRVersionName,
  height,
  width: WIDTHS[i]!,
  total: TOTAL[i]!,
  data: { M: DATA_M[i]!, H: DATA_H[i]! },
  blocks: { M: BLOCKS_M[i]!, H: BLOCKS_H[i]! },
  countBits: { numeric: CCI_NUMERIC[i]!, alphanumeric: CCI_ALNUM[i]!, byte: CCI_BYTE[i]! },
}));

/** Public list of rMQR sizes, in version order. */
export interface RMQRSize {
  readonly name: RMQRVersionName;
  readonly width: number;
  readonly height: number;
}

export const RMQR_SIZES: readonly RMQRSize[] = /* @__PURE__ */ Object.freeze(
  RMQR_TABLE.map(({ name, width, height }) => Object.freeze({ name, width, height })),
);

function rmqrSpec(v: RMQRVersion): SegmentSpec {
  const indicators: Record<Mode, number> = { numeric: 1, alphanumeric: 2, byte: 3 };
  return { modeBits: 3, modeIndicator: (m) => indicators[m], countBits: (m) => v.countBits[m] };
}

/** Encode text or bytes as a Rectangular Micro QR Code (ISO/IEC 23941). */
export function encodeRMQR(data: string | Uint8Array, options: RMQROptions = {}): RMQRSymbol {
  const ecLevel = options.ecLevel ?? 'M';
  if (ecLevel !== 'M' && ecLevel !== 'H') throw new EncodeError(`Invalid ecLevel "${ecLevel}" for rMQR (use M or H)`);
  const mode = options.mode ?? 'auto';
  let candidates = RMQR_TABLE.map((v, index) => ({ v, index }));
  if (options.version !== undefined) {
    if (typeof options.version !== 'string') throw new EncodeError(`rMQR version must be a string such as "R13x77"`);
    const name = options.version.toUpperCase();
    candidates = candidates.filter(({ v }) => v.name.toUpperCase() === name);
    if (candidates.length === 0) throw new EncodeError(`Unknown rMQR version "${options.version}"`);
  }
  if (options.height !== undefined) {
    const height = options.height;
    if (!RMQR_TABLE.some((v) => v.height === height)) {
      throw new EncodeError(`Invalid rMQR height ${height} (use 7, 9, 11, 13, 15 or 17)`);
    }
    candidates = candidates.filter(({ v }) => v.height === height);
    if (candidates.length === 0) {
      throw new EncodeError(`rMQR version "${options.version}" does not have height ${height}`);
    }
  }
  if (options.maxWidth !== undefined) {
    const max = options.maxWidth;
    if (!(max >= 27)) throw new EncodeError(`maxWidth must be at least 27 (the narrowest rMQR), got ${max}`);
    candidates = candidates.filter(({ v }) => v.width <= max);
  }

  const units = toUnits(data, 361, 'rMQR');
  let chosen: { v: RMQRVersion; index: number; bits: BitBuffer } | undefined;
  // Smallest area first; ties broken by smaller height.
  candidates.sort((a, b) => a.v.width * a.v.height - b.v.width * b.v.height || a.v.height - b.v.height);
  for (const { v, index } of candidates) {
    const spec = rmqrSpec(v);
    let segments;
    if (mode === 'auto') segments = optimalSegments(units, spec);
    else {
      const seg = singleModeSegment(mode, units);
      if (!seg) throw new EncodeError(`Input cannot be encoded in ${mode} mode`);
      segments = [seg];
    }
    if (!segments) continue;
    const bits = new BitBuffer();
    if (!writeSegments(segments, spec, bits)) continue;
    if (bits.length <= v.data[ecLevel] * 8) {
      chosen = { v, index, bits };
      break;
    }
  }
  if (!chosen) throw new EncodeError(`Data too long for rMQR at EC level ${ecLevel} with the given constraints`);

  const { v, index, bits } = chosen;
  const level: RMQRErrorCorrectionLevel =
    ecLevel === 'M' && options.boostEcLevel !== false && bits.length <= v.data.H * 8 ? 'H' : ecLevel;
  padDataBits(bits, v.data[level] * 8, 3);
  const codewords = interleaveBlocks(bits.toBytes(), v.blocks[level], v.total);

  const grid = new Grid(v.width, v.height);
  drawRMQRFunctionPatterns(grid);
  placeBits(grid, bytesAsBits(codewords), v.width - 2);
  applyMask(grid, QR_MASKS[4]!);

  const [left, right] = rmqrFormatBits(level, index);
  const { width: w, height: h } = v;
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 3; j++) {
      grid.setFunction(8 + j, 1 + i, (left >>> (j * 5 + i)) & 1);
      grid.setFunction(w - 8 + j, h - 6 + i, (right >>> (j * 5 + i)) & 1);
    }
  }
  for (let k = 0; k < 3; k++) {
    grid.setFunction(11, 1 + k, (left >>> (15 + k)) & 1);
    grid.setFunction(w - 5 + k, h - 6, (right >>> (15 + k)) & 1);
  }

  return createMatrixSymbol<RMQRSymbol>({
    format: 'rmqr',
    width: w,
    height: h,
    modules: grid.modules,
    quietZone: 2,
    version: v.name,
    ecLevel: level,
    mask: null,
    ...(typeof data === 'string' ? { text: data } : {}),
  });
}

export function rmqrFormatBits(level: RMQRErrorCorrectionLevel, versionIndex: number): [number, number] {
  const bits = bchEncode(((level === 'H' ? 1 : 0) << 5) | versionIndex, 0x1f25, 12);
  return [bits ^ 0x1fab2, bits ^ 0x20a7b];
}

function drawRMQRFunctionPatterns(grid: Grid): void {
  const { width: w, height: h } = grid;
  for (let x = 0; x < w; x++) {
    grid.setFunction(x, 0, x % 2 === 0);
    grid.setFunction(x, h - 1, x % 2 === 0);
  }
  for (let y = 0; y < h; y++) {
    grid.setFunction(0, y, y % 2 === 0);
    grid.setFunction(w - 1, y, y % 2 === 0);
  }
  drawFinder(grid, 0, 0);
  drawAlignment(grid, w - 3, h - 3); // finder sub-pattern
  // Corner finder sub-patterns
  grid.setFunction(0, h - 2, 1);
  grid.setFunction(1, h - 2, 0);
  grid.setFunction(1, h - 1, 1);
  grid.setFunction(w - 2, 0, 1);
  grid.setFunction(w - 2, 1, 0);
  grid.setFunction(w - 1, 1, 1);
  // Separator
  for (let y = 0; y < 7; y++) grid.setFunction(7, y, 0);
  if (h > 7) for (let x = 0; x < 8; x++) grid.setFunction(x, 7, 0);
  // Alignment patterns joined by vertical timing patterns
  for (const p of ALIGNMENT_COLUMNS[w]!) {
    for (let y = 0; y < h; y++) grid.setFunction(p, y, y % 2 === 0);
    for (const y of [1, 2, h - 3, h - 2]) {
      grid.setFunction(p - 1, y, 1);
      grid.setFunction(p + 1, y, 1);
    }
  }
  // Reserve format information areas
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 3; j++) {
      grid.setFunction(8 + j, 1 + i, 0);
      grid.setFunction(w - 8 + j, h - 6 + i, 0);
    }
  }
  for (let k = 0; k < 3; k++) {
    grid.setFunction(11, 1 + k, 0);
    grid.setFunction(w - 5 + k, h - 6, 0);
  }
}
