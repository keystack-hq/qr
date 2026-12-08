import type { BitBuffer } from '../core/bit-buffer.js';

/** Anything that exposes a sequence of bits. */
export interface BitSource {
  readonly length: number;
  get(index: number): number;
}

/** View bytes as an MSB-first bit sequence, optionally truncating the last byte. */
export function bytesAsBits(bytes: Uint8Array, bitLength = bytes.length * 8): BitSource {
  return {
    length: bitLength,
    get: (i) => (bytes[i >>> 3]! >>> (7 - (i & 7))) & 1,
  };
}

/** Mutable working grid used while building a matrix symbol. */
export class Grid {
  readonly modules: Uint8Array;
  readonly reserved: Uint8Array;

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.modules = new Uint8Array(width * height);
    this.reserved = new Uint8Array(width * height);
  }

  /** Set a function (non-data) module. */
  setFunction(x: number, y: number, dark: boolean | number): void {
    const i = y * this.width + x;
    this.modules[i] = dark ? 1 : 0;
    this.reserved[i] = 1;
  }

  get(x: number, y: number): number {
    return this.modules[y * this.width + x]!;
  }

  isReserved(x: number, y: number): boolean {
    return this.reserved[y * this.width + x] === 1;
  }

  clone(): Grid {
    const g = new Grid(this.width, this.height);
    g.modules.set(this.modules);
    g.reserved.set(this.reserved);
    return g;
  }
}

/** Draw a 7×7 finder pattern with its top-left corner at (x, y). */
export function drawFinder(grid: Grid, x: number, y: number): void {
  for (let dy = 0; dy < 7; dy++) {
    for (let dx = 0; dx < 7; dx++) {
      const d = Math.max(Math.abs(dx - 3), Math.abs(dy - 3));
      grid.setFunction(x + dx, y + dy, d !== 2 && d !== 4);
    }
  }
}

/** Draw a 5×5 alignment-style pattern centred at (cx, cy). */
export function drawAlignment(grid: Grid, cx: number, cy: number): void {
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      grid.setFunction(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  }
}

/**
 * Place codeword bits in the two-column zigzag used by every QR family symbol,
 * starting at the bottom-right going up. Columns from `rightColumn` down to
 * column 0 are visited in pairs; `skipColumn` (QR's vertical timing column)
 * is stepped over. Modules left over after the bits run out stay light.
 */
export function placeBits(grid: Grid, bits: BitSource, rightColumn: number, skipColumn = -1): void {
  let i = 0;
  let upward = true;
  for (let right = rightColumn; right >= 1; right -= 2) {
    if (right === skipColumn) right--;
    for (let v = 0; v < grid.height; v++) {
      const y = upward ? grid.height - 1 - v : v;
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        if (grid.isReserved(x, y)) continue;
        grid.modules[y * grid.width + x] = i < bits.length ? bits.get(i) : 0;
        i++;
      }
    }
    upward = !upward;
  }
  if (i < bits.length) throw new Error(`Placed ${i} of ${bits.length} bits`);
}

/** The eight QR Code data mask conditions (x = column, y = row). */
export const QR_MASKS: readonly ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** XOR a mask condition onto every non-reserved module. */
export function applyMask(grid: Grid, condition: (x: number, y: number) => boolean): void {
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      if (!grid.isReserved(x, y) && condition(x, y)) grid.modules[y * grid.width + x]! ^= 1;
    }
  }
}

/** Append a BCH remainder: returns `data << degree | remainder`. */
export function bchEncode(data: number, generator: number, degree: number): number {
  let rem = data;
  for (let i = 0; i < degree; i++) rem = (rem << 1) ^ (((rem >>> (degree - 1)) & 1) * generator);
  return (data << degree) | rem;
}

/** Pad a bit stream to `capacityBits` with terminator, byte alignment and 0xEC/0x11 pad codewords. */
export function padDataBits(bits: BitBuffer, capacityBits: number, terminatorBits: number): void {
  if (bits.length > capacityBits) throw new Error('Data exceeds capacity');
  bits.append(0, Math.min(terminatorBits, capacityBits - bits.length));
  if (bits.length % 8 !== 0) bits.append(0, 8 - (bits.length % 8));
  for (let pad = 0xec; bits.length < capacityBits; pad ^= 0xec ^ 0x11) bits.append(pad, 8);
}
