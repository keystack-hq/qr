export { EncodeError } from './core/errors.js';
export type {
  AnySymbol,
  LinearFormat,
  LinearLabel,
  LinearSymbol,
  MatrixFormat,
  MatrixSymbol,
  MicroQRSymbol,
  QRSymbol,
  RMQRSymbol,
} from './core/symbol.js';

export { encodeQR, type QRErrorCorrectionLevel, type QROptions } from './qr/qr.js';
export { encodeMicroQR, type MicroQRErrorCorrectionLevel, type MicroQROptions, type MicroQRVersion } from './qr/micro.js';
export {
  encodeRMQR,
  RMQR_SIZES,
  type RMQRErrorCorrectionLevel,
  type RMQROptions,
  type RMQRSize,
  type RMQRVersionName,
} from './qr/rmqr.js';
export type { Mode } from './qr/segments.js';

export {
  encodeBarcode,
  encodeCode128,
  encodeCode39,
  encodeEAN13,
  encodeEAN8,
  encodeITF,
  encodeITF14,
  encodeUPCA,
  type BarcodeOptions,
  type Code128Options,
  type Code39Options,
} from './barcode/index.js';

export { toSVG, type SVGOptions } from './render/svg.js';
export { toPNG, type PNGOptions } from './render/png.js';
export { toCanvas, drawToContext, type CanvasLike, type CanvasOptions, type Canvas2DContext } from './render/canvas.js';
export { toTerminal, type TerminalOptions } from './render/terminal.js';
export { toDataURL, type DataURLOptions } from './render/data-url.js';
export type { RenderOptions } from './render/options.js';
export {
  checkColors,
  contrastRatio,
  relativeLuminance,
  MIN_CONTRAST,
  type RenderWarning,
  type RenderWarningCode,
} from './render/color.js';
