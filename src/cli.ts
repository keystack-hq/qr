import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import type { AnySymbol, LinearFormat } from './core/symbol.js';
import { encodeBarcode } from './barcode/index.js';
import { encodeMicroQR, type MicroQRErrorCorrectionLevel } from './qr/micro.js';
import { encodeQR, type QRErrorCorrectionLevel } from './qr/qr.js';
import { encodeRMQR, type RMQRErrorCorrectionLevel } from './qr/rmqr.js';
import { toPNG } from './render/png.js';
import { toSVG } from './render/svg.js';
import { toTerminal } from './render/terminal.js';

const HELP = `Usage: keystack-qr [options] <text>

Generate QR codes and barcodes. Prints to the terminal unless --output is given.

Options:
  -f, --format <fmt>   qr (default), microqr, rmqr, code128, code39, ean13, ean8, upca, itf, itf14
  -e, --ec <level>     Error correction level (qr: L M Q H, microqr: L M Q, rmqr: M H)
  -o, --output <file>  Write to a file; .svg or .png chooses the image type
  -s, --scale <n>      Pixels per module for images
      --fg <colour>    Foreground colour (hex)
      --bg <colour>    Background colour (hex or "transparent")
      --invert         Invert terminal output (for light-background terminals)
  -h, --help           Show this help
`;

function main(argv: string[]): number {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      format: { type: 'string', short: 'f', default: 'qr' },
      ec: { type: 'string', short: 'e' },
      output: { type: 'string', short: 'o' },
      scale: { type: 'string', short: 's' },
      fg: { type: 'string' },
      bg: { type: 'string' },
      invert: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) {
    process.stdout.write(HELP);
    return 0;
  }
  if (positionals.length === 0) {
    process.stderr.write(HELP);
    return 1;
  }
  const text = positionals.join(' ');
  const ec = values.ec?.toUpperCase();
  let symbol: AnySymbol;
  switch (values.format) {
    case 'qr':
      symbol = encodeQR(text, ec ? { ecLevel: ec as QRErrorCorrectionLevel } : {});
      break;
    case 'microqr':
      symbol = encodeMicroQR(text, ec ? { ecLevel: ec as MicroQRErrorCorrectionLevel } : {});
      break;
    case 'rmqr':
      symbol = encodeRMQR(text, ec ? { ecLevel: ec as RMQRErrorCorrectionLevel } : {});
      break;
    default:
      symbol = encodeBarcode(text, values.format as LinearFormat);
  }
  const render = {
    ...(values.scale ? { scale: Number(values.scale) } : {}),
    ...(values.fg ? { foreground: values.fg } : {}),
    ...(values.bg ? { background: values.bg } : {}),
  };
  if (values.output) {
    const out = values.output;
    if (out.toLowerCase().endsWith('.svg')) writeFileSync(out, toSVG(symbol, { ...render, xmlDeclaration: true }));
    else if (out.toLowerCase().endsWith('.png')) writeFileSync(out, toPNG(symbol, render));
    else throw new Error('Output file must end in .svg or .png');
  } else {
    process.stdout.write(`${toTerminal(symbol, { invert: values.invert === true })}\n`);
  }
  return 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (err) {
  process.stderr.write(`keystack-qr: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exitCode = 1;
}
