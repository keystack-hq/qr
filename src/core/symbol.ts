/** Supported 2D symbologies. */
export type MatrixFormat = 'qr' | 'microqr' | 'rmqr';
/** Supported 1D symbologies. */
export type LinearFormat = 'code128' | 'ean13' | 'ean8' | 'upca' | 'code39' | 'itf' | 'itf14';

export type QRErrorCorrectionLevel = 'L' | 'M' | 'Q' | 'H';
export type MicroQRErrorCorrectionLevel = 'L' | 'M' | 'Q';
export type MicroQRVersion = 'M1' | 'M2' | 'M3' | 'M4';
export type RMQRErrorCorrectionLevel = 'M' | 'H';
/** rMQR size name, e.g. `"R13x77"` (height × width). */
export type RMQRVersionName =
  | `R7x${43 | 59 | 77 | 99 | 139}`
  | `R9x${43 | 59 | 77 | 99 | 139}`
  | `R11x${27 | 43 | 59 | 77 | 99 | 139}`
  | `R13x${27 | 43 | 59 | 77 | 99 | 139}`
  | `R15x${43 | 59 | 77 | 99 | 139}`
  | `R17x${43 | 59 | 77 | 99 | 139}`;

interface MatrixSymbolBase {
  readonly kind: 'matrix';
  /** Width in modules (excluding quiet zone). */
  readonly width: number;
  /** Height in modules (excluding quiet zone). */
  readonly height: number;
  /** Row-major modules, 1 = dark. Length is `width * height`. */
  readonly modules: Uint8Array;
  /** Minimum quiet zone in modules required by the specification. */
  readonly quietZone: number;
  /** The encoded text, when the input was a string. */
  readonly text?: string;
  /** Returns true when the module at column `x`, row `y` is dark. */
  isDark(x: number, y: number): boolean;
}

/** A QR Code symbol. */
export interface QRSymbol extends MatrixSymbolBase {
  readonly format: 'qr';
  /** Version 1–40. */
  readonly version: number;
  readonly ecLevel: QRErrorCorrectionLevel;
  /** Mask pattern 0–7. */
  readonly mask: number;
}

/** A Micro QR Code symbol. */
export interface MicroQRSymbol extends MatrixSymbolBase {
  readonly format: 'microqr';
  readonly version: MicroQRVersion;
  /** M1 has error detection only and is reported as `'L'`. */
  readonly ecLevel: MicroQRErrorCorrectionLevel;
  /** Mask pattern 0–3. */
  readonly mask: number;
}

/** A Rectangular Micro QR Code symbol. */
export interface RMQRSymbol extends MatrixSymbolBase {
  readonly format: 'rmqr';
  readonly version: RMQRVersionName;
  readonly ecLevel: RMQRErrorCorrectionLevel;
  /** rMQR uses a single fixed mask, so there is no mask choice to report. */
  readonly mask: null;
}

/** Any 2D symbol; narrow on `format`. */
export type MatrixSymbol = QRSymbol | MicroQRSymbol | RMQRSymbol;

/** A text label drawn beneath a 1D barcode. */
export interface LinearLabel {
  readonly text: string;
  /** Horizontal centre of the label, in modules from the left edge of the bars. */
  readonly x: number;
}

/** A 1D symbol: a single row of bar/space modules. */
export interface LinearSymbol {
  readonly kind: 'linear';
  readonly format: LinearFormat;
  /** Width in modules (excluding quiet zones). */
  readonly width: number;
  readonly height: 1;
  /** One entry per module, 1 = bar. */
  readonly modules: Uint8Array;
  /** Modules that are guard bars and extend into the text area (EAN/UPC). */
  readonly guards: Uint8Array | null;
  /** Minimum quiet zones in modules. */
  readonly quietZone: { readonly left: number; readonly right: number };
  /** Human-readable interpretation. */
  readonly text: string;
  /** Positioned labels for the human-readable text. */
  readonly labels: readonly LinearLabel[];
  isDark(x: number, y?: number): boolean;
}

export type AnySymbol = MatrixSymbol | LinearSymbol;

type MatrixInit<T extends MatrixSymbol> = T extends unknown ? Omit<T, 'kind' | 'isDark'> : never;

export function createMatrixSymbol<T extends MatrixSymbol>(init: MatrixInit<T>): T {
  const { width, modules } = init;
  return Object.freeze({
    kind: 'matrix' as const,
    ...init,
    isDark(x: number, y: number): boolean {
      if (x < 0 || y < 0 || x >= width || y >= init.height) return false;
      return modules[y * width + x] === 1;
    },
  }) as unknown as T;
}

export function createLinearSymbol(
  init: Omit<LinearSymbol, 'kind' | 'isDark' | 'height' | 'width'>,
): LinearSymbol {
  const { modules } = init;
  return Object.freeze({
    kind: 'linear' as const,
    height: 1 as const,
    width: modules.length,
    ...init,
    isDark(x: number): boolean {
      return x >= 0 && x < modules.length && modules[x] === 1;
    },
  });
}
