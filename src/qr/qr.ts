import { BitBuffer } from '../core/bit-buffer.js';
import { EncodeError } from '../core/errors.js';
import { interleaveBlocks } from '../core/reed-solomon.js';
import { createMatrixSymbol, type QRErrorCorrectionLevel, type QRSymbol } from '../core/symbol.js';
import { Grid, QR_MASKS, applyMask, bchEncode, bytesAsBits, drawAlignment, padDataBits, placeBits } from './common.js';
import { penaltyScore } from './penalty.js';
import { type Mode, type SegmentSpec, optimalSegments, singleModeSegment, toUnits, writeSegments } from './segments.js';

export type { QRErrorCorrectionLevel };

export interface QROptions {
  /** Error correction level. Default `'M'` (~15% recovery). */
  ecLevel?: QRErrorCorrectionLevel;
  /** Force a specific version (1–40). Overrides `minVersion`/`maxVersion`. */
  version?: number;
  /** Smallest version to consider. Default 1. */
  minVersion?: number;
  /** Largest version to consider. Default 40. */
  maxVersion?: number;
  /** Force a mask pattern (0–7). Default: chosen by penalty score. */
  mask?: number;
  /** Raise the EC level if it fits in the same version. Default `true`. */
  boostEcLevel?: boolean;
  /** Encoding mode. `'auto'` (default) mixes modes for the shortest bit stream. */
  mode?: 'auto' | Mode;
  /** Prefix an ECI designator declaring UTF-8 (ECI 26). Default `false`. Ignored for `Uint8Array` input. */
  eci?: boolean;
}

const EC_LEVELS: readonly QRErrorCorrectionLevel[] = ['L', 'M', 'Q', 'H'];
/** Format-information bits for each level. */
const EC_FORMAT_BITS: Record<QRErrorCorrectionLevel, number> = { L: 1, M: 0, Q: 3, H: 2 };

// prettier-ignore
const EC_CODEWORDS_PER_BLOCK: Record<QRErrorCorrectionLevel, readonly number[]> = {
  L: [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  M: [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
  Q: [13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  H: [17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
};

// prettier-ignore
const EC_BLOCKS: Record<QRErrorCorrectionLevel, readonly number[]> = {
  L: [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  M: [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  Q: [1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
  H: [1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
};

export function qrSize(version: number): number {
  return version * 4 + 17;
}

/** Number of modules available for data and EC codewords (including remainder bits). */
export function qrRawDataModules(version: number): number {
  let result = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const numAlign = Math.floor(version / 7) + 2;
    result -= (25 * numAlign - 10) * numAlign - 55;
    if (version >= 7) result -= 36;
  }
  return result;
}

export function qrTotalCodewords(version: number): number {
  return Math.floor(qrRawDataModules(version) / 8);
}

export function qrDataCodewords(version: number, ecLevel: QRErrorCorrectionLevel): number {
  return (
    qrTotalCodewords(version) -
    EC_CODEWORDS_PER_BLOCK[ecLevel][version - 1]! * EC_BLOCKS[ecLevel][version - 1]!
  );
}

export function qrBlockCount(version: number, ecLevel: QRErrorCorrectionLevel): number {
  return EC_BLOCKS[ecLevel][version - 1]!;
}

/** Centre coordinates of alignment patterns along one axis. */
export function qrAlignmentPositions(version: number): number[] {
  if (version === 1) return [];
  const numAlign = Math.floor(version / 7) + 2;
  const step = Math.floor((version * 8 + numAlign * 3 + 5) / (numAlign * 4 - 4)) * 2;
  const result = [6];
  for (let pos = qrSize(version) - 7; result.length < numAlign; pos -= step) result.splice(1, 0, pos);
  return result;
}

/** Character-count-indicator size class: versions 1–9, 10–26 and 27–40. */
function versionGroup(version: number): number {
  return version <= 9 ? 0 : version <= 26 ? 1 : 2;
}

function qrSpec(version: number): SegmentSpec {
  const group = versionGroup(version);
  const countBits: Record<Mode, readonly number[]> = {
    numeric: [10, 12, 14],
    alphanumeric: [9, 11, 13],
    byte: [8, 16, 16],
  };
  const indicators: Record<Mode, number> = { numeric: 1, alphanumeric: 2, byte: 4 };
  return {
    modeBits: 4,
    modeIndicator: (mode) => indicators[mode],
    countBits: (mode) => countBits[mode][group]!,
  };
}

function checkInt(name: string, value: number | undefined, min: number, max: number): void {
  if (value !== undefined && (!Number.isInteger(value) || value < min || value > max)) {
    throw new EncodeError(`${name} must be an integer from ${min} to ${max}, got ${value}`);
  }
}

/** Encode text or bytes as a QR Code (ISO/IEC 18004, versions 1–40). */
export function encodeQR(data: string | Uint8Array, options: QROptions = {}): QRSymbol {
  const ecLevel = options.ecLevel ?? 'M';
  if (!EC_LEVELS.includes(ecLevel)) throw new EncodeError(`Invalid ecLevel "${ecLevel}" (use L, M, Q or H)`);
  checkInt('version', options.version, 1, 40);
  checkInt('minVersion', options.minVersion, 1, 40);
  checkInt('maxVersion', options.maxVersion, 1, 40);
  checkInt('mask', options.mask, 0, 7);
  const minVersion = options.version ?? options.minVersion ?? 1;
  const maxVersion = options.version ?? options.maxVersion ?? 40;
  if (minVersion > maxVersion) throw new EncodeError('minVersion must not exceed maxVersion');
  const mode = options.mode ?? 'auto';

  const units = toUnits(data, 7089, 'QR Code');
  const useEci = options.eci === true && typeof data === 'string';

  let chosen: { version: number; bits: BitBuffer } | undefined;
  let lastGroupKey = -1;
  let segments: ReturnType<typeof optimalSegments> = null;
  for (let version = minVersion; version <= maxVersion; version++) {
    const spec = qrSpec(version);
    const groupKey = versionGroup(version);
    if (groupKey !== lastGroupKey) {
      lastGroupKey = groupKey;
      if (mode === 'auto') segments = optimalSegments(units, spec);
      else {
        const seg = singleModeSegment(mode, units);
        if (!seg) throw new EncodeError(`Input cannot be encoded in ${mode} mode`);
        segments = [seg];
      }
    }
    if (!segments) continue;
    const bits = new BitBuffer();
    if (useEci) {
      bits.append(0b0111, 4);
      bits.append(26, 8);
    }
    if (!writeSegments(segments, spec, bits)) continue;
    if (bits.length <= qrDataCodewords(version, ecLevel) * 8) {
      chosen = { version, bits };
      break;
    }
  }
  if (!chosen) {
    throw new EncodeError(
      `Data too long for QR Code at EC level ${ecLevel} within versions ${minVersion}–${maxVersion}`,
    );
  }

  const { version, bits } = chosen;
  let level = ecLevel;
  if (options.boostEcLevel !== false) {
    for (const candidate of EC_LEVELS.slice(EC_LEVELS.indexOf(ecLevel) + 1)) {
      if (bits.length <= qrDataCodewords(version, candidate) * 8) level = candidate;
    }
  }

  padDataBits(bits, qrDataCodewords(version, level) * 8, 4);
  const codewords = interleaveBlocks(bits.toBytes(), qrBlockCount(version, level), qrTotalCodewords(version));

  const base = new Grid(qrSize(version), qrSize(version));
  drawFunctionPatterns(base, version);
  placeBits(base, bytesAsBits(codewords), base.width - 1, 6);

  let bestMask = options.mask ?? -1;
  let best: Grid | undefined;
  if (bestMask >= 0) {
    best = finalize(base, level, bestMask);
  } else {
    let bestScore = Infinity;
    for (let m = 0; m < 8; m++) {
      const candidate = finalize(base, level, m);
      const score = penaltyScore(candidate.modules, candidate.width);
      if (score < bestScore) {
        bestScore = score;
        bestMask = m;
        best = candidate;
      }
    }
  }

  return createMatrixSymbol<QRSymbol>({
    format: 'qr',
    width: best!.width,
    height: best!.height,
    modules: best!.modules,
    quietZone: 4,
    version,
    ecLevel: level,
    mask: bestMask,
    ...(typeof data === 'string' ? { text: data } : {}),
  });
}

function finalize(base: Grid, level: QRErrorCorrectionLevel, mask: number): Grid {
  const grid = base.clone();
  applyMask(grid, QR_MASKS[mask]!);
  drawFormatBits(grid, level, mask);
  return grid;
}

function drawFunctionPatterns(grid: Grid, version: number): void {
  const size = grid.width;
  for (let i = 0; i < size; i++) {
    grid.setFunction(6, i, i % 2 === 0);
    grid.setFunction(i, 6, i % 2 === 0);
  }
  drawFinderWithSeparator(grid, 3, 3);
  drawFinderWithSeparator(grid, size - 4, 3);
  drawFinderWithSeparator(grid, 3, size - 4);

  const positions = qrAlignmentPositions(version);
  const n = positions.length;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) continue;
      drawAlignment(grid, positions[i]!, positions[j]!);
    }
  }

  drawFormatBits(grid, 'M', 0); // reserve; overwritten after masking
  if (version >= 7) {
    const bits = bchEncode(version, 0x1f25, 12);
    for (let i = 0; i < 18; i++) {
      const bit = (bits >>> i) & 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      grid.setFunction(a, b, bit);
      grid.setFunction(b, a, bit);
    }
  }
}

function drawFinderWithSeparator(grid: Grid, cx: number, cy: number): void {
  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx;
      const y = cy + dy;
      if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) continue;
      const d = Math.max(Math.abs(dx), Math.abs(dy));
      grid.setFunction(x, y, d !== 2 && d !== 4);
    }
  }
}

export function qrFormatBits(level: QRErrorCorrectionLevel, mask: number): number {
  return bchEncode((EC_FORMAT_BITS[level] << 3) | mask, 0x537, 10) ^ 0x5412;
}

function drawFormatBits(grid: Grid, level: QRErrorCorrectionLevel, mask: number): void {
  const size = grid.width;
  const bits = qrFormatBits(level, mask);
  const bit = (i: number) => (bits >>> i) & 1;
  for (let i = 0; i <= 5; i++) grid.setFunction(8, i, bit(i));
  grid.setFunction(8, 7, bit(6));
  grid.setFunction(8, 8, bit(7));
  grid.setFunction(7, 8, bit(8));
  for (let i = 9; i < 15; i++) grid.setFunction(14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) grid.setFunction(size - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) grid.setFunction(8, size - 15 + i, bit(i));
  grid.setFunction(8, size - 8, 1); // dark module
}
