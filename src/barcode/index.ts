import { EncodeError } from '../core/errors.js';
import type { LinearFormat, LinearSymbol } from '../core/symbol.js';
import { type Code128Options, encodeCode128 } from './code128.js';
import { type Code39Options, encodeCode39 } from './code39.js';
import { encodeEAN13, encodeEAN8, encodeUPCA } from './ean.js';
import { encodeITF, encodeITF14 } from './itf.js';

export type BarcodeOptions = Code128Options & Code39Options;

/** Encode a 1D barcode in the given format. */
export function encodeBarcode(data: string, format: LinearFormat, options: BarcodeOptions = {}): LinearSymbol {
  switch (format) {
    case 'code128':
      return encodeCode128(data, options);
    case 'code39':
      return encodeCode39(data, options);
    case 'ean13':
      return encodeEAN13(data);
    case 'ean8':
      return encodeEAN8(data);
    case 'upca':
      return encodeUPCA(data);
    case 'itf':
      return encodeITF(data);
    case 'itf14':
      return encodeITF14(data);
    default:
      throw new EncodeError(`Unknown barcode format "${String(format)}"`);
  }
}

export { encodeCode128, encodeCode39, encodeEAN13, encodeEAN8, encodeUPCA, encodeITF, encodeITF14 };
export type { Code128Options, Code39Options };
