import type { AnySymbol } from '../core/symbol.js';

export interface TerminalOptions {
  /** Quiet zone in modules. Default: the symbology's minimum. */
  margin?: number;
  /**
   * By default light modules are printed as blocks, which suits terminals
   * with a dark background. Set `true` for light-background terminals.
   */
  invert?: boolean;
  /** 1D only: bar height in text rows. Default 4. */
  barHeight?: number;
}

/** Render a symbol as text using Unicode half-block characters (two module rows per line). */
function count(name: string, v: number | undefined): void {
  if (v !== undefined && !(Number.isInteger(v) && v >= 0)) throw new TypeError(`${name} must be a non-negative integer`);
}

export function toTerminal(symbol: AnySymbol, options: TerminalOptions = {}): string {
  count('margin', options.margin);
  count('barHeight', options.barHeight);
  const invert = options.invert === true;
  if (symbol.kind === 'linear') {
    const left = options.margin ?? symbol.quietZone.left;
    const right = options.margin ?? symbol.quietZone.right;
    let line = '';
    for (let x = -left; x < symbol.width + right; x++) line += symbol.isDark(x) !== invert ? ' ' : '█';
    return Array.from({ length: options.barHeight ?? 4 }, () => line).join('\n');
  }
  const m = options.margin ?? symbol.quietZone;
  const lit = (x: number, y: number) => symbol.isDark(x, y) === invert;
  const lines: string[] = [];
  for (let y = -m; y < symbol.height + m; y += 2) {
    let line = '';
    for (let x = -m; x < symbol.width + m; x++) {
      const top = lit(x, y);
      const bottom = y + 1 < symbol.height + m && lit(x, y + 1);
      line += top ? (bottom ? '█' : '▀') : bottom ? '▄' : ' ';
    }
    lines.push(line);
  }
  return lines.join('\n');
}
