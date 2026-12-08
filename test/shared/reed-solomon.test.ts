import { describe, expect, it } from 'vitest';
import { BitBuffer } from '../../src/core/bit-buffer.js';
import { gfMultiply, interleaveBlocks, reedSolomonEncode } from '../../src/core/reed-solomon.js';

describe('Reed–Solomon', () => {
  it('matches the ISO/IEC 18004 Annex I worked example (1-M, "01234567")', () => {
    const data = [0x10, 0x20, 0x0c, 0x56, 0x61, 0x80, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11, 0xec, 0x11];
    expect(Array.from(reedSolomonEncode(data, 10))).toEqual([0xa5, 0x24, 0xd4, 0xc1, 0xed, 0x36, 0xc7, 0x87, 0x2c, 0x55]);
  });

  it('GF(256) multiplication is commutative with identity 1 and absorbing 0', () => {
    for (let a = 0; a < 256; a += 7) {
      expect(gfMultiply(a, 1)).toBe(a);
      expect(gfMultiply(a, 0)).toBe(0);
      for (let b = 0; b < 256; b += 13) expect(gfMultiply(a, b)).toBe(gfMultiply(b, a));
    }
  });

  it('produces codewords whose syndromes are all zero', () => {
    const data = Array.from({ length: 30 }, (_, i) => (i * 37 + 11) & 0xff);
    const ec = reedSolomonEncode(data, 16);
    const message = [...data, ...ec];
    // Evaluate the codeword polynomial at α^0..α^15: all must be zero.
    let alpha = 1;
    for (let i = 0; i < 16; i++) {
      let acc = 0;
      for (const c of message) acc = gfMultiply(acc, alpha) ^ c;
      expect(acc).toBe(0);
      alpha = gfMultiply(alpha, 2);
    }
  });

  it('interleaves short blocks before long blocks', () => {
    const data = Uint8Array.from({ length: 7 }, (_, i) => i + 1); // blocks: [1,2,3] [4,5,6,7]
    const out = interleaveBlocks(data, 2, 7 + 4);
    expect(Array.from(out.slice(0, 7))).toEqual([1, 4, 2, 5, 3, 6, 7]);
    const ecA = reedSolomonEncode([1, 2, 3], 2);
    const ecB = reedSolomonEncode([4, 5, 6, 7], 2);
    expect(Array.from(out.slice(7))).toEqual([ecA[0], ecB[0], ecA[1], ecB[1]]);
  });
});

describe('BitBuffer', () => {
  it('packs bits MSB first and rejects oversized values', () => {
    const b = new BitBuffer();
    b.append(0b101, 3);
    b.append(0xff, 8);
    expect(b.length).toBe(11);
    expect(Array.from(b.toBytes())).toEqual([0b10111111, 0b11100000]);
    expect(() => b.append(4, 2)).toThrow(RangeError);
  });
});
