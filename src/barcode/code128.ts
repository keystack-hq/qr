import { EncodeError } from '../core/errors.js';
import { createLinearSymbol, type LinearSymbol } from '../core/symbol.js';
import { widthsToModules } from './widths.js';

// Bar/space widths for symbol values 0–106 (106 = stop, 7 elements).
// prettier-ignore
const PATTERNS = [
  '212222','222122','222221','121223','121322','131222','122213','122312','132212','221213',
  '221312','231212','112232','122132','122231','113222','123122','123221','223211','221132',
  '221231','213212','223112','312131','311222','321122','321221','312212','322112','322211',
  '212123','212321','232121','111323','131123','131321','112313','132113','132311','211313',
  '231113','231311','112133','112331','132131','113123','113321','133121','313121','211331',
  '231131','213113','213311','213131','311123','311321','331121','312113','312311','332111',
  '314111','221411','431111','111224','111422','121124','121421','141122','141221','112214',
  '112412','122114','122411','142112','142211','241211','221114','413111','241112','134111',
  '111242','121142','121241','114212','124112','124211','411212','421112','421211','212141',
  '214121','412121','111143','111341','131141','114113','114311','411113','411311','113141',
  '114131','311141','411131','211412','211214','211232','2331112',
];

const enum CodeSet { A = 0, B = 1, C = 2 }
const START = [103, 104, 105];
const SHIFT = 98;
/** SWITCH[from][to]: symbol value that switches code set. */
const SWITCH: number[][] = [
  [-1, 100, 99],
  [101, -1, 99],
  [101, 100, -1],
];
const FNC1 = 102;

export interface Code128Options {
  /** Treat input as GS1-128: `\x1d` (GS) and a leading FNC1 are emitted as FNC1. Default `false`. */
  gs1?: boolean;
}

const isDigit = (c: number) => c >= 48 && c <= 57;
const inA = (c: number) => c < 96;
const inB = (c: number) => c >= 32 && c < 128;
const valueA = (c: number) => (c < 32 ? c + 64 : c - 32);
const valueB = (c: number) => c - 32;

/** Encode ASCII text as Code 128 with the shortest possible code-set sequence. */
export function encodeCode128(data: string, options: Code128Options = {}): LinearSymbol {
  if (data.length === 0) throw new EncodeError('Code 128 input must not be empty');
  const gs1 = options.gs1 === true;
  // -1 represents FNC1
  const codes: number[] = [];
  if (gs1) codes.push(-1);
  for (let i = 0; i < data.length; i++) {
    const c = data.charCodeAt(i);
    if (c > 127) throw new EncodeError(`Code 128 supports ASCII only; found "${data[i]}" at position ${i}`);
    codes.push(gs1 && c === 0x1d ? -1 : c);
  }

  // cost[i][s]: minimum symbols to encode codes[i..] when currently in set s.
  const n = codes.length;
  const cost: number[][] = Array.from({ length: n + 1 }, () => [0, 0, 0]);
  type Step = { kind: 'char' | 'pair' | 'shift' | 'switch' | 'fnc1'; to: CodeSet };
  const step: Step[][] = Array.from({ length: n + 1 }, () => []);
  for (let i = n - 1; i >= 0; i--) {
    const c = codes[i]!;
    // Cheapest way to encode codes[i] while staying in each set.
    const direct = [CodeSet.A, CodeSet.B, CodeSet.C].map((s) => {
      let best = { cost: Infinity, step: undefined as Step | undefined };
      const consider = (value: number, st: Step) => {
        if (value < best.cost) best = { cost: value, step: st };
      };
      if (c === -1) consider(1 + cost[i + 1]![s]!, { kind: 'fnc1', to: s });
      else if (s === CodeSet.C) {
        if (i + 1 < n && isDigit(c) && isDigit(codes[i + 1]!)) consider(1 + cost[i + 2]![s]!, { kind: 'pair', to: s });
      } else if (s === CodeSet.A ? inA(c) : inB(c)) consider(1 + cost[i + 1]![s]!, { kind: 'char', to: s });
      else consider(2 + cost[i + 1]![s]!, { kind: 'shift', to: s });
      return best;
    });
    // Optionally switch set first (one extra symbol).
    for (const s of [CodeSet.A, CodeSet.B, CodeSet.C]) {
      let best = direct[s]!;
      for (const t of [CodeSet.A, CodeSet.B, CodeSet.C]) {
        if (t !== s && 1 + direct[t]!.cost < best.cost) best = { cost: 1 + direct[t]!.cost, step: { kind: 'switch', to: t } };
      }
      cost[i]![s] = best.cost;
      step[i]![s] = best.step!;
    }
  }

  let set: CodeSet = CodeSet.B;
  let bestStart = Infinity;
  for (const s of [CodeSet.A, CodeSet.B, CodeSet.C]) {
    if (cost[0]![s]! < bestStart) {
      bestStart = cost[0]![s]!;
      set = s;
    }
  }

  const values: number[] = [START[set]!];
  for (let i = 0; i < n; ) {
    const st = step[i]![set]!;
    if (st.kind === 'switch') {
      values.push(SWITCH[set]![st.to]!);
      set = st.to;
      continue;
    }
    const c = codes[i]!;
    if (st.kind === 'fnc1') {
      values.push(FNC1);
      i++;
    } else if (st.kind === 'pair') {
      values.push((c - 48) * 10 + (codes[i + 1]! - 48));
      i += 2;
    } else if (st.kind === 'char') {
      values.push(set === CodeSet.A ? valueA(c) : valueB(c));
      i++;
    } else {
      values.push(SHIFT, set === CodeSet.A ? valueB(c) : valueA(c));
      i++;
    }
  }

  let checksum = values[0]!;
  for (let i = 1; i < values.length; i++) checksum += values[i]! * i;
  values.push(checksum % 103, 106);

  const modules: number[] = [];
  for (const v of values) widthsToModules(Array.from(PATTERNS[v]!, Number), modules);
  const text = gs1 ? data.replace(/\x1d/g, ' ') : data.replace(/[\x00-\x1f\x7f]/g, ' ');
  return createLinearSymbol({
    format: 'code128',
    modules: Uint8Array.from(modules),
    guards: null,
    quietZone: { left: 10, right: 10 },
    text,
    labels: [{ text, x: modules.length / 2 }],
  });
}
