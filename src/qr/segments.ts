import { BitBuffer } from '../core/bit-buffer.js';
import { EncodeError } from '../core/errors.js';

export type Mode = 'numeric' | 'alphanumeric' | 'byte';
export const MODES: readonly Mode[] = ['numeric', 'alphanumeric', 'byte'];

export const ALPHANUMERIC_CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
const ALNUM_INDEX = /* @__PURE__ */ new Map([...ALPHANUMERIC_CHARSET].map((c, i) => [c.charCodeAt(0), i]));

/** Describes how a symbol family (and version) encodes segment headers. */
export interface SegmentSpec {
  /** Width of the mode indicator in bits (0 for Micro QR M1). */
  readonly modeBits: number;
  /** Mode indicator value, or `undefined` if the mode is not available. */
  modeIndicator(mode: Mode): number | undefined;
  /** Width of the character count indicator in bits. */
  countBits(mode: Mode): number;
}

/** One unit of input: a code point (string input) or a byte (binary input). */
interface Unit {
  /** Value used for numeric/alphanumeric classification. */
  readonly code: number;
  /** Bytes emitted in byte mode. */
  readonly bytes: readonly number[];
}

export interface Segment {
  readonly mode: Mode;
  readonly numChars: number;
  readonly data: BitBuffer;
}

const encoder = new TextEncoder();

const LONE_SURROGATE = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

/**
 * Split input into encodable units. `maxUnits` is an upper bound on what any
 * symbol of the family can hold, so oversized input is rejected before any
 * per-character work is done.
 */
export function toUnits(input: string | Uint8Array, maxUnits: number, family: string): Unit[] {
  // A string of n UTF-16 code units has at least n/2 code points.
  const minUnits = typeof input === 'string' ? Math.ceil(input.length / 2) : input.length;
  if (minUnits > maxUnits) throw new EncodeError(`Data too long for ${family} (more than ${maxUnits} characters)`);
  if (typeof input !== 'string') return Array.from(input, (b) => ({ code: b, bytes: [b] }));
  const bad = LONE_SURROGATE.exec(input);
  if (bad) throw new EncodeError(`Input contains an unpaired surrogate (U+${bad[0].charCodeAt(0).toString(16).toUpperCase()}) at index ${bad.index}`);
  const units: Unit[] = [];
  for (const ch of input) {
    units.push({ code: ch.codePointAt(0)!, bytes: Array.from(encoder.encode(ch)) });
  }
  return units;
}

function canEncode(mode: Mode, code: number): boolean {
  switch (mode) {
    case 'numeric':
      return code >= 0x30 && code <= 0x39;
    case 'alphanumeric':
      return ALNUM_INDEX.has(code);
    case 'byte':
      return true;
  }
}

/** Cost of one unit, in sixths of a bit. */
function unitCost(mode: Mode, unit: Unit): number {
  switch (mode) {
    case 'numeric':
      return 20; // 10 bits per 3 digits
    case 'alphanumeric':
      return 33; // 11 bits per 2 characters
    case 'byte':
      return unit.bytes.length * 48;
  }
}

/**
 * Split input into segments minimising the total encoded bit length, using
 * dynamic programming over modes (after Nayuki's algorithm).
 */
export function optimalSegments(units: readonly Unit[], spec: SegmentSpec): Segment[] | null {
  const modes = MODES.filter((m) => spec.modeIndicator(m) !== undefined);
  if (units.length === 0) return [];
  const headCost = modes.map((m) => (spec.modeBits + spec.countBits(m)) * 6);
  let prev = headCost.slice();
  const choices: number[][] = [];

  for (const unit of units) {
    const cur = modes.map(() => Infinity);
    const choice = modes.map(() => -1);
    modes.forEach((m, j) => {
      if (canEncode(m, unit.code)) {
        cur[j] = prev[j]! + unitCost(m, unit);
        choice[j] = j;
      }
    });
    modes.forEach((_, to) => {
      modes.forEach((__, from) => {
        if (choice[from] === -1 || from === to) return;
        const cost = Math.ceil(cur[from]! / 6) * 6 + headCost[to]!;
        if (cost < cur[to]!) {
          cur[to] = cost;
          choice[to] = choice[from]!;
        }
      });
    });
    choices.push(choice);
    prev = cur;
  }

  let best = 0;
  for (let j = 1; j < modes.length; j++) if (prev[j]! < prev[best]!) best = j;
  if (!isFinite(prev[best]!)) return null;

  // choices[i][s] is the mode unit i was encoded in, given the state after it is s.
  const unitModes: Mode[] = new Array(units.length);
  let state = best;
  for (let i = units.length - 1; i >= 0; i--) {
    state = choices[i]![state]!;
    unitModes[i] = modes[state]!;
  }

  const segments: Segment[] = [];
  let start = 0;
  for (let i = 1; i <= units.length; i++) {
    if (i === units.length || unitModes[i] !== unitModes[start]) {
      segments.push(makeSegment(unitModes[start]!, units.slice(start, i)));
      start = i;
    }
  }
  return segments;
}

/** Encode units in a single mode, or return null if the mode cannot encode them. */
export function singleModeSegment(mode: Mode, units: readonly Unit[]): Segment | null {
  if (!units.every((u) => canEncode(mode, u.code))) return null;
  return makeSegment(mode, units);
}

function makeSegment(mode: Mode, units: readonly Unit[]): Segment {
  const data = new BitBuffer();
  switch (mode) {
    case 'numeric': {
      const digits = units.map((u) => u.code - 0x30);
      for (let i = 0; i < digits.length; i += 3) {
        const group = digits.slice(i, i + 3);
        const value = group.reduce((acc, d) => acc * 10 + d, 0);
        data.append(value, group.length * 3 + 1);
      }
      return { mode, numChars: digits.length, data };
    }
    case 'alphanumeric': {
      const values = units.map((u) => ALNUM_INDEX.get(u.code)!);
      for (let i = 0; i + 1 < values.length; i += 2) data.append(values[i]! * 45 + values[i + 1]!, 11);
      if (values.length % 2 === 1) data.append(values[values.length - 1]!, 6);
      return { mode, numChars: values.length, data };
    }
    case 'byte': {
      const bytes = units.flatMap((u) => u.bytes);
      for (const b of bytes) data.append(b, 8);
      return { mode, numChars: bytes.length, data };
    }
  }
}

/**
 * Serialise segments with headers for a spec. Returns null if any segment's
 * character count overflows its count indicator.
 */
export function writeSegments(segments: readonly Segment[], spec: SegmentSpec, out: BitBuffer): boolean {
  for (const seg of segments) {
    const indicator = spec.modeIndicator(seg.mode);
    const countBits = spec.countBits(seg.mode);
    if (indicator === undefined || seg.numChars >= 2 ** countBits) return false;
    if (spec.modeBits > 0) out.append(indicator, spec.modeBits);
    out.append(seg.numChars, countBits);
    out.appendBuffer(seg.data);
  }
  return true;
}
