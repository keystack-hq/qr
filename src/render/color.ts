export interface RGBA {
  r: number;
  g: number;
  b: number;
  a: number;
}

/**
 * Parse a colour: `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa` or `transparent`.
 * Only hex is accepted so output is identical across SVG, PNG and Canvas.
 */
export function parseColor(input: string): RGBA {
  const s = input.trim().toLowerCase();
  if (s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };
  const m = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(s);
  if (!m) throw new TypeError(`Invalid colour "${input}": use #rgb, #rgba, #rrggbb, #rrggbbaa or "transparent"`);
  let hex = m[1]!;
  if (hex.length <= 4) hex = [...hex].map((c) => c + c).join('');
  const n = (i: number) => parseInt(hex.slice(i, i + 2), 16);
  return { r: n(0), g: n(2), b: n(4), a: hex.length === 8 ? n(6) : 255 };
}

export function toHex({ r, g, b, a }: RGBA): string {
  const h = (n: number) => n.toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}${a === 255 ? '' : h(a)}`;
}

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/** Alpha-composite `top` over an opaque `bottom`. */
function over(top: RGBA, bottom: RGBA): RGBA {
  const a = top.a / 255;
  return {
    r: Math.round(top.r * a + bottom.r * (1 - a)),
    g: Math.round(top.g * a + bottom.g * (1 - a)),
    b: Math.round(top.b * a + bottom.b * (1 - a)),
    a: 255,
  };
}

/** WCAG 2.x relative luminance (0 = black, 1 = white). */
export function relativeLuminance(color: RGBA | string): number {
  const c = typeof color === 'string' ? parseColor(color) : color;
  return 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
}

const WHITE: RGBA = { r: 255, g: 255, b: 255, a: 255 };

/**
 * WCAG contrast ratio (1–21) between foreground and background. Translucent
 * colours are composited, with a transparent background assumed to sit on white.
 */
export function contrastRatio(foreground: RGBA | string, background: RGBA | string): number {
  const bg = over(typeof background === 'string' ? parseColor(background) : background, WHITE);
  const fg = over(typeof foreground === 'string' ? parseColor(foreground) : foreground, bg);
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export type RenderWarningCode = 'low-contrast' | 'inverted-colors';

export interface RenderWarning {
  code: RenderWarningCode;
  message: string;
}

/** Minimum contrast ratio recommended for reliable scanning (WCAG AA, per Section 508 guidance). */
export const MIN_CONTRAST = 4.5;

/** Check colours for scannability problems. Returns an empty array when fine. */
export function checkColors(foreground: string, background: string): RenderWarning[] {
  const warnings: RenderWarning[] = [];
  const ratio = contrastRatio(foreground, background);
  if (ratio < MIN_CONTRAST) {
    warnings.push({
      code: 'low-contrast',
      message: `Contrast ratio ${ratio.toFixed(2)}:1 between ${foreground} and ${background} is below ${MIN_CONTRAST}:1; the code may not scan reliably`,
    });
  }
  const bg = over(parseColor(background), WHITE);
  const fg = over(parseColor(foreground), bg);
  if (relativeLuminance(fg) > relativeLuminance(bg)) {
    warnings.push({
      code: 'inverted-colors',
      message: 'Foreground is lighter than background (inverted); many scanners cannot read inverted codes',
    });
  }
  return warnings;
}
