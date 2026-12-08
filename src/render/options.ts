import type { AnySymbol } from '../core/symbol.js';
import { type RenderWarning, checkColors, parseColor, toHex } from './color.js';

export interface RenderOptions {
  /** Pixels per module. Default 8 for 2D symbols, 2 for 1D barcodes. */
  scale?: number;
  /** Quiet zone in modules. Default: the symbology's required minimum. */
  margin?: number;
  /** Colour of dark modules / bars (`#rgb`, `#rrggbb`, `#rrggbbaa`…). Default `#000000`. */
  foreground?: string;
  /** Background colour, or `transparent`. Default `#ffffff`. */
  background?: string;
  /** 1D only: bar height in modules. Default 50. */
  barHeight?: number;
  /** 1D only: draw the human-readable text (SVG and Canvas). Default `true`. */
  showText?: boolean;
  /** 1D only: font size in modules. Default 10. */
  fontSize?: number;
  /** 1D only: CSS font family for text. Default `monospace`. */
  fontFamily?: string;
  /**
   * Called with accessibility/scannability warnings (e.g. low contrast).
   * Default logs each distinct warning once via `console.warn`; pass `false` to silence.
   */
  onWarning?: ((warning: RenderWarning) => void) | false;
}

export interface ResolvedOptions {
  scale: number;
  /** Normalised `#rrggbb` / `#rrggbbaa`. */
  margin: number;
  marginRight: number;
  foreground: string;
  /** Normalised `#rrggbb` / `#rrggbbaa`, or `transparent`. */
  background: string;
  barHeight: number;
  showText: boolean;
  fontSize: number;
  fontFamily: string;
}

const reported = new Set<string>();

/** Default warning handler: log each distinct warning once per process/page. */
function logOnce(w: RenderWarning): void {
  if (reported.has(w.message)) return;
  reported.add(w.message);
  console.warn(`[@keystackhq/qr] ${w.message}`);
}

function positive(name: string, v: number | undefined, fallback: number, allowZero = false): number {
  if (v === undefined) return fallback;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || (!allowZero && v === 0)) {
    throw new TypeError(`${name} must be a ${allowZero ? 'non-negative' : 'positive'} number`);
  }
  return v;
}

export function resolveOptions(symbol: AnySymbol, options: RenderOptions): ResolvedOptions {
  const linear = symbol.kind === 'linear';
  const foreground = toHex(parseColor(options.foreground ?? '#000000'));
  const bgColor = parseColor(options.background ?? '#ffffff');
  const background = bgColor.a === 0 ? 'transparent' : toHex(bgColor);
  if (options.onWarning !== false) {
    const report = options.onWarning ?? logOnce;
    for (const w of checkColors(foreground, background)) report(w);
  }
  const margin = positive('margin', options.margin, linear ? symbol.quietZone.left : symbol.quietZone, true);
  const marginRight = options.margin ?? (linear ? symbol.quietZone.right : symbol.quietZone);
  const fontFamily = options.fontFamily ?? 'monospace';
  return {
    scale: positive('scale', options.scale, linear ? 2 : 8),
    margin,
    marginRight,
    foreground,
    background,
    barHeight: positive('barHeight', options.barHeight, 50),
    showText: options.showText ?? true,
    fontSize: positive('fontSize', options.fontSize, 10),
    fontFamily,
  };
}
