/**
 * Reed–Solomon error correction over GF(2^8) with the QR primitive polynomial
 * x^8 + x^4 + x^3 + x^2 + 1 (0x11D). Generator roots are α^0 … α^(n-1),
 * as used by QR Code, Micro QR and rMQR.
 */

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]!;
}

export function gfMultiply(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return EXP[LOG[a]! + LOG[b]!]!;
}

const generatorCache = new Map<number, Uint8Array>();

/** Coefficients of ∏(x - α^i), i = 0..degree-1, highest power first, leading 1 omitted. */
export function generatorPolynomial(degree: number): Uint8Array {
  const cached = generatorCache.get(degree);
  if (cached) return cached;
  if (degree < 1 || degree > 254) throw new RangeError(`Invalid RS degree ${degree}`);
  const poly = new Uint8Array(degree);
  poly[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      poly[j] = gfMultiply(poly[j]!, root) ^ (j + 1 < degree ? poly[j + 1]! : 0);
    }
    root = gfMultiply(root, 2);
  }
  generatorCache.set(degree, poly);
  return poly;
}

/** Compute `ecCount` error correction codewords for `data`. */
export function reedSolomonEncode(data: ArrayLike<number>, ecCount: number): Uint8Array {
  const gen = generatorPolynomial(ecCount);
  const result = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i]! ^ result[0]!;
    result.copyWithin(0, 1);
    result[ecCount - 1] = 0;
    for (let j = 0; j < ecCount; j++) result[j]! ^= gfMultiply(gen[j]!, factor);
  }
  return result;
}

/**
 * Split data codewords into `blocks` blocks (short blocks first), append
 * per-block EC codewords, and interleave as specified by ISO/IEC 18004.
 */
export function interleaveBlocks(data: Uint8Array, blocks: number, totalCodewords: number): Uint8Array {
  const ecTotal = totalCodewords - data.length;
  if (ecTotal % blocks !== 0) throw new Error('EC codewords not divisible by block count');
  const ecPerBlock = ecTotal / blocks;
  const shortLen = Math.floor(data.length / blocks);
  const numShort = blocks - (data.length % blocks);

  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (let b = 0; b < blocks; b++) {
    const len = shortLen + (b < numShort ? 0 : 1);
    const block = data.subarray(offset, offset + len);
    offset += len;
    dataBlocks.push(block);
    ecBlocks.push(reedSolomonEncode(block, ecPerBlock));
  }

  const out = new Uint8Array(totalCodewords);
  let k = 0;
  for (let i = 0; i <= shortLen; i++) {
    for (const block of dataBlocks) if (i < block.length) out[k++] = block[i]!;
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (const block of ecBlocks) out[k++] = block[i]!;
  }
  return out;
}
