/** Growable, append-only sequence of bits (MSB-first). */
export class BitBuffer {
  private bits: number[] = [];

  get length(): number {
    return this.bits.length;
  }

  /** Append the low `count` bits of `value`, most significant first. */
  append(value: number, count: number): void {
    if (count < 0 || count > 31 || value >>> count !== 0) {
      throw new RangeError(`Value ${value} does not fit in ${count} bits`);
    }
    for (let i = count - 1; i >= 0; i--) this.bits.push((value >>> i) & 1);
  }

  appendBuffer(other: BitBuffer): void {
    for (let i = 0; i < other.length; i++) this.bits.push(other.get(i));
  }

  get(index: number): number {
    return this.bits[index]!;
  }

  /** Pack into bytes, MSB first; a trailing partial byte is zero-padded. */
  toBytes(): Uint8Array {
    const out = new Uint8Array(Math.ceil(this.bits.length / 8));
    for (let i = 0; i < this.bits.length; i++) {
      out[i >>> 3]! |= this.bits[i]! << (7 - (i & 7));
    }
    return out;
  }
}
