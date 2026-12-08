/** Expand alternating bar/space widths (starting with a bar) into modules. */
export function widthsToModules(widths: ArrayLike<number>, out: number[], startWithBar = true): void {
  let bar = startWithBar;
  for (let i = 0; i < widths.length; i++) {
    for (let k = 0; k < widths[i]!; k++) out.push(bar ? 1 : 0);
    bar = !bar;
  }
}

/** Append a pattern given as a string of '1'/'0' modules. */
export function appendBits(pattern: string, out: number[]): void {
  for (const c of pattern) out.push(c === '1' ? 1 : 0);
}

/** GS1 mod-10 check digit for a string of digits (without the check digit). */
export function gs1CheckDigit(digits: string): number {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    const d = digits.charCodeAt(digits.length - 1 - i) - 48;
    sum += i % 2 === 0 ? d * 3 : d;
  }
  return (10 - (sum % 10)) % 10;
}
