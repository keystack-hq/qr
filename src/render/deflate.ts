/**
 * Minimal, synchronous zlib (RFC 1950) compressor using LZ77 with hash
 * chains and the fixed Huffman code (RFC 1951). Symbols are highly
 * repetitive (rows repeat `scale` times), so this compresses well without
 * dynamic Huffman tables and runs identically in Node.js and browsers.
 */

class BitWriter {
  private buf: Uint8Array;
  private pos = 0;
  private bit = 0;
  private cur = 0;

  constructor(capacity: number) {
    this.buf = new Uint8Array(Math.max(64, capacity));
  }

  /** Write `count` bits of `value`, least significant first. */
  write(value: number, count: number): void {
    for (let i = 0; i < count; i++) {
      this.cur |= ((value >>> i) & 1) << this.bit;
      if (++this.bit === 8) this.flushByte();
    }
  }

  /** Write a Huffman code (stored MSB-first). */
  writeCode(code: number, length: number): void {
    for (let i = length - 1; i >= 0; i--) {
      this.cur |= ((code >>> i) & 1) << this.bit;
      if (++this.bit === 8) this.flushByte();
    }
  }

  writeByte(b: number): void {
    this.ensure(1);
    this.buf[this.pos++] = b;
  }

  private ensure(n: number): void {
    if (this.pos + n <= this.buf.length) return;
    const next = new Uint8Array(Math.max(this.buf.length * 2, this.pos + n));
    next.set(this.buf);
    this.buf = next;
  }

  private flushByte(): void {
    this.ensure(1);
    this.buf[this.pos++] = this.cur;
    this.cur = 0;
    this.bit = 0;
  }

  /** Pad to a byte boundary. */
  align(): void {
    if (this.bit > 0) this.flushByte();
  }

  finish(): Uint8Array {
    this.align();
    return this.buf.slice(0, this.pos);
  }
}

const LENGTH_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LENGTH_EXTRA = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
const DIST_EXTRA = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];

function writeLiteralLength(out: BitWriter, sym: number): void {
  if (sym < 144) out.writeCode(0x30 + sym, 8);
  else if (sym < 256) out.writeCode(0x190 + sym - 144, 9);
  else if (sym < 280) out.writeCode(sym - 256, 7);
  else out.writeCode(0xc0 + sym - 280, 8);
}

function findIndex(base: readonly number[], value: number): number {
  let i = base.length - 1;
  while (base[i]! > value) i--;
  return i;
}

const WINDOW = 32768;
const MIN_MATCH = 3;
const MAX_MATCH = 258;
const HASH_SIZE = 1 << 15;
const MAX_CHAIN = 48;

export function adler32(data: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (let i = 0; i < data.length; ) {
    const end = Math.min(i + 5552, data.length);
    for (; i < end; i++) {
      a += data[i]!;
      b += a;
    }
    a %= 65521;
    b %= 65521;
  }
  return ((b << 16) | a) >>> 0;
}

/** Compress into a zlib stream. */
export function zlibCompress(data: Uint8Array): Uint8Array {
  const out = new BitWriter(data.length / 4 + 16);
  out.writeByte(0x78);
  out.writeByte(0x01);
  out.write(1, 1); // BFINAL
  out.write(1, 2); // BTYPE = fixed Huffman

  const head = new Int32Array(HASH_SIZE).fill(-1);
  const prev = new Int32Array(WINDOW).fill(-1);
  const hashAt = (i: number) => ((data[i]! << 10) ^ (data[i + 1]! << 5) ^ data[i + 2]!) & (HASH_SIZE - 1);
  const insert = (i: number) => {
    if (i + MIN_MATCH > data.length) return;
    const h = hashAt(i);
    prev[i & (WINDOW - 1)] = head[h]!;
    head[h] = i;
  };

  let i = 0;
  while (i < data.length) {
    let bestLen = 0;
    let bestDist = 0;
    if (i + MIN_MATCH <= data.length) {
      let candidate = head[hashAt(i)]!;
      const maxLen = Math.min(MAX_MATCH, data.length - i);
      for (let chain = 0; candidate >= 0 && i - candidate <= WINDOW && chain < MAX_CHAIN; chain++) {
        if (data[candidate + bestLen] === data[i + bestLen]) {
          let len = 0;
          while (len < maxLen && data[candidate + len] === data[i + len]) len++;
          if (len > bestLen) {
            bestLen = len;
            bestDist = i - candidate;
            if (len === maxLen) break;
          }
        }
        const next = prev[candidate & (WINDOW - 1)]!;
        if (next >= candidate) break;
        candidate = next;
      }
    }

    if (bestLen >= MIN_MATCH) {
      const li = findIndex(LENGTH_BASE, bestLen);
      writeLiteralLength(out, 257 + li);
      out.write(bestLen - LENGTH_BASE[li]!, LENGTH_EXTRA[li]!);
      const di = findIndex(DIST_BASE, bestDist);
      out.writeCode(di, 5);
      out.write(bestDist - DIST_BASE[di]!, DIST_EXTRA[di]!);
      for (let k = 0; k < bestLen; k++) insert(i + k);
      i += bestLen;
    } else {
      writeLiteralLength(out, data[i]!);
      insert(i);
      i++;
    }
  }
  writeLiteralLength(out, 256); // end of block
  out.align();
  const checksum = adler32(data);
  out.writeByte(checksum >>> 24);
  out.writeByte((checksum >>> 16) & 0xff);
  out.writeByte((checksum >>> 8) & 0xff);
  out.writeByte(checksum & 0xff);
  return out.finish();
}
