import { describe, expect, it } from 'vitest';
import { bchEncode } from '../../src/qr/common.js';
import { microFormatBits } from '../../src/qr/micro.js';
import {
  qrAlignmentPositions,
  qrBlockCount,
  qrDataCodewords,
  qrFormatBits,
  qrTotalCodewords,
  type QRErrorCorrectionLevel,
} from '../../src/qr/qr.js';
import { RMQR_TABLE as RMQR_VERSIONS, rmqrFormatBits } from '../../src/qr/rmqr.js';
import tables from '../fixtures/iso-tables.json';

const LEVELS: QRErrorCorrectionLevel[] = ['L', 'M', 'Q', 'H'];
const versions = Array.from({ length: 40 }, (_, i) => i + 1);

describe('QR Code tables match ISO/IEC 18004 reference values', () => {
  it('total codewords per version', () => {
    expect(versions.map(qrTotalCodewords)).toEqual(tables.qrTotalCodewords);
  });

  it.each(LEVELS)('data codewords and block counts at level %s', (level) => {
    expect(versions.map((v) => qrDataCodewords(v, level))).toEqual(tables.qrDataCodewords[level]);
    expect(versions.map((v) => qrBlockCount(v, level))).toEqual(tables.qrBlocks[level]);
  });

  it('format information for every level and mask (Annex C)', () => {
    const bits: Record<QRErrorCorrectionLevel, number> = { M: 0, L: 1, H: 2, Q: 3 };
    for (const level of LEVELS) {
      for (let mask = 0; mask < 8; mask++) {
        expect(qrFormatBits(level, mask)).toBe(tables.qrFormatInfo[(bits[level] << 3) | mask]);
      }
    }
  });

  it('version information for versions 7–40 (Annex D)', () => {
    for (let v = 7; v <= 40; v++) expect(bchEncode(v, 0x1f25, 12)).toBe(tables.qrVersionInfo[v - 7]);
  });

  it('alignment pattern positions (Annex E samples)', () => {
    expect(qrAlignmentPositions(1)).toEqual([]);
    expect(qrAlignmentPositions(2)).toEqual([6, 18]);
    expect(qrAlignmentPositions(7)).toEqual([6, 22, 38]);
    expect(qrAlignmentPositions(32)).toEqual([6, 34, 60, 86, 112, 138]);
    expect(qrAlignmentPositions(36)).toEqual([6, 24, 50, 76, 102, 128, 154]);
    expect(qrAlignmentPositions(40)).toEqual([6, 30, 58, 86, 114, 142, 170]);
  });
});

describe('Micro QR tables', () => {
  it('format information for every symbol number and mask (Annex C.1)', () => {
    for (let symbol = 0; symbol < 8; symbol++) {
      for (let mask = 0; mask < 4; mask++) {
        expect(microFormatBits(symbol, mask)).toBe(tables.microFormatInfo[(symbol << 2) | mask]);
      }
    }
  });
});

describe('rMQR tables', () => {
  it('has 32 versions with consistent block structure', () => {
    expect(RMQR_VERSIONS).toHaveLength(32);
    for (const v of RMQR_VERSIONS) {
      for (const level of ['M', 'H'] as const) {
        const ec = v.total - v.data[level];
        expect(ec % v.blocks[level], `${v.name}-${level}`).toBe(0);
        expect(v.data[level]).toBeLessThan(v.total);
      }
    }
  });

  it('format information on both sides for every version and level', () => {
    RMQR_VERSIONS.forEach((_, index) => {
      expect(rmqrFormatBits('M', index)).toEqual([tables.rmqrFormatLeft[index], tables.rmqrFormatRight[index]]);
      expect(rmqrFormatBits('H', index)).toEqual([tables.rmqrFormatLeft[index + 32], tables.rmqrFormatRight[index + 32]]);
    });
  });
});
