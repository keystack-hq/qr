/** ISO/IEC 18004 §7.8.3 mask evaluation penalty for a square QR symbol. */
export function penaltyScore(modules: Uint8Array, size: number): number {
  let score = 0;
  const at = (x: number, y: number) => modules[y * size + x]!;

  for (let pass = 0; pass < 2; pass++) {
    const line = new Uint8Array(size + 8); // 4 light modules padding on each side
    for (let a = 0; a < size; a++) {
      for (let b = 0; b < size; b++) line[b + 4] = pass === 0 ? at(b, a) : at(a, b);
      // N1: runs of 5+ same-colour modules
      let run = 1;
      for (let b = 1; b <= size; b++) {
        if (b < size && line[b + 4] === line[b + 3]) run++;
        else {
          if (run >= 5) score += 3 + (run - 5);
          run = 1;
        }
      }
      // N3: 1:1:3:1:1 finder-like pattern with 4 light modules on either side
      for (let b = 0; b + 11 <= line.length; b++) {
        if (
          line[b + 4] === 1 && line[b + 5] === 0 && line[b + 6] === 1 && line[b + 7] === 1 &&
          line[b + 8] === 1 && line[b + 9] === 0 && line[b + 10] === 1
        ) {
          const before = !line[b] && !line[b + 1] && !line[b + 2] && !line[b + 3];
          const after = b + 14 < line.length && !line[b + 11] && !line[b + 12] && !line[b + 13] && !line[b + 14];
          if (before || after) score += 40;
        }
      }
    }
  }

  // N2: 2×2 blocks of one colour
  for (let y = 0; y < size - 1; y++) {
    for (let x = 0; x < size - 1; x++) {
      const c = at(x, y);
      if (c === at(x + 1, y) && c === at(x, y + 1) && c === at(x + 1, y + 1)) score += 3;
    }
  }

  // N4: dark/light balance
  let dark = 0;
  for (const m of modules) dark += m;
  const total = size * size;
  const k = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
  score += Math.max(0, k) * 10;
  return score;
}
