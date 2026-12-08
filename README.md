<div align="center">

<img src="https://raw.githubusercontent.com/keystack-hq/qr/main/.github/assets/logo.svg" width="128" height="128" alt="@keystackhq/qr logo: a QR code linking to keystack.org">

# @keystackhq/qr

**QR Code, Micro QR, rMQR and 1D barcodes for Node.js and the browser.**<br>
Zero dependencies · fully typed · tree-shakeable · accessible SVG

[![npm version](https://img.shields.io/npm/v/@keystackhq/qr?color=4f46e5)](https://www.npmjs.com/package/@keystackhq/qr)
[![CI](https://github.com/keystack-hq/qr/actions/workflows/release.yml/badge.svg?branch=main)](https://github.com/keystack-hq/qr/actions/workflows/release.yml)
[![minzipped size](https://img.shields.io/bundlephobia/minzip/@keystackhq/qr?label=minzipped)](https://bundlephobia.com/package/@keystackhq/qr)
[![dependencies](https://img.shields.io/badge/dependencies-0-brightgreen)](https://www.npmjs.com/package/@keystackhq/qr?activeTab=dependencies)
[![types](https://img.shields.io/npm/types/@keystackhq/qr)](https://www.npmjs.com/package/@keystackhq/qr)
[![license](https://img.shields.io/npm/l/@keystackhq/qr)](https://github.com/keystack-hq/qr/blob/main/LICENSE)

[Quick start](#quick-start) · [Encoders](#encoders) · [Renderers](#renderers) · [Accessibility](#accessibility) · [CLI](#command-line) · [Changelog](https://github.com/keystack-hq/qr/releases)

</div>

## Features

- **2D:** QR Code (versions 1–40), Micro QR (M1–M4), rMQR (all 32 rectangular sizes)
- **1D:** Code 128 (incl. GS1-128), EAN-13, EAN-8, UPC-A, Code 39, ITF, ITF-14
- **Output:** SVG, PNG, Canvas / OffscreenCanvas, data URLs, terminal text, all synchronous
- **Accessible:** SVG and canvas output carry an accessible name and description; colour choices that hurt scanning trigger warnings
- **Payloads:** Wi-Fi, vCard, MECARD, calendar events, email, phone, SMS, geo
- **Runs anywhere:** Node.js 18+ and modern browsers, ESM and CommonJS; encoding and SVG/PNG output need no Node.js or DOM APIs, so they also work in web workers and edge runtimes
- **Verified:** every symbol type is decoded by an independent reader (ZXing) in Node.js and Chrome

## Install

```sh
npm install @keystackhq/qr
```

Or with `pnpm add @keystackhq/qr`, `yarn add @keystackhq/qr` or `bun add @keystackhq/qr`.

## Quick start

```ts
import { encodeQR, toSVG, toPNG } from '@keystackhq/qr';

const qr = encodeQR('https://keystack.org');

const svg = toSVG(qr);                 // accessible <svg> string
const png = toPNG(qr, { scale: 10 });  // Uint8Array, synchronous, any environment
```

Every encoder returns a **symbol** (a grid of modules); every renderer turns a symbol into output.
Encoders and renderers can be combined freely:

```ts
import { encodeQR, encodeRMQR, encodeBarcode, toCanvas, toSVG, toTerminal } from '@keystackhq/qr';

toCanvas(encodeRMQR('LOT 4471-B'), document.querySelector('canvas')!);
console.log(toTerminal(encodeQR('hello')));
const ean = toSVG(encodeBarcode('590123412345', 'ean13')); // check digit added for you
```

### Node.js: write a file

```ts
import { writeFileSync } from 'node:fs';
import { encodeQR, toPNG, toSVG } from '@keystackhq/qr';

const qr = encodeQR('https://keystack.org', { ecLevel: 'Q' });
writeFileSync('code.png', toPNG(qr, { scale: 8 }));
writeFileSync('code.svg', toSVG(qr, { xmlDeclaration: true }));
```

### Browser

```html
<img id="code" alt="" />
<script type="module">
  import { encodeQR, toDataURL } from 'https://esm.sh/@keystackhq/qr';
  const img = document.getElementById('code');
  img.src = toDataURL(encodeQR('https://keystack.org'));
  img.alt = 'QR code linking to keystack.org';
</script>
```

Works with any bundler (Vite, webpack, esbuild, Rollup); ESM and CommonJS builds are included.
A QR + SVG import is about 7 KB gzipped.

## Encoders

All encoders accept a `string` (encoded as UTF-8) or a `Uint8Array` (raw bytes), and throw
`EncodeError` with a descriptive message when the data or options cannot be encoded. That includes
strings with unpaired surrogates and input too long for any symbol size; oversized input is
rejected before any encoding work is done. Renderers throw `TypeError`/`RangeError` for invalid render options.

### `encodeQR(data, options?)`

| Option          | Default  | Description                                                                 |
| --------------- | -------- | --------------------------------------------------------------------------- |
| `ecLevel`       | `'M'`    | `'L'` (~7%), `'M'` (~15%), `'Q'` (~25%), `'H'` (~30%) damage recovery        |
| `version`       | auto     | Force a version, 1–40                                                       |
| `minVersion`    | `1`      | Smallest version to consider                                                |
| `maxVersion`    | `40`     | Largest version to consider                                                 |
| `boostEcLevel`  | `true`   | Use a higher EC level when it fits in the same size                         |
| `mode`          | `'auto'` | `'auto'` mixes numeric/alphanumeric/byte segments for the smallest symbol    |
| `mask`          | auto     | Force a mask pattern 0–7 (normally chosen by penalty score)                 |
| `eci`           | `false`  | Prefix a UTF-8 ECI designator (most readers assume UTF-8 without it)        |

### `encodeMicroQR(data, options?)`

Micro QR codes are much smaller than QR codes, for short data on small labels. Up to 35 digits,
21 alphanumeric characters or 15 bytes fit.
Options: `ecLevel` (`'L'` default, `'M'`, `'Q'` with M4 only), `version` (`'M1'`–`'M4'`),
`mask` (0–3), `boostEcLevel`, `mode`.

### `encodeRMQR(data, options?)`

Rectangular Micro QR (ISO/IEC 23941) fits long, thin spaces such as the edge of a package or a
cable label. Heights are 7–17 modules and widths 27–139 modules.
Options: `ecLevel` (`'M'` default or `'H'`), `version` (e.g. `'R13x77'`), `height` (fixed height),
`maxWidth`, `boostEcLevel`, `mode`. With no constraints the smallest-area size is chosen.

> rMQR is newer than QR. ZXing, recent Android devices and dedicated scanners read it, but not every
> phone camera app does yet.

### `encodeBarcode(data, format, options?)`

| Format      | Input                                         | Notes                                            |
| ----------- | --------------------------------------------- | ------------------------------------------------ |
| `'code128'` | ASCII                                         | Shortest code-set sequence; `{ gs1: true }` for GS1-128 (`\x1d` → FNC1) |
| `'ean13'`   | 12 digits (+ optional check digit)            | Check digit is added or verified                 |
| `'ean8'`    | 7 digits (+ optional check digit)             |                                                  |
| `'upca'`    | 11 digits (+ optional check digit)            |                                                  |
| `'code39'`  | `0-9 A-Z - . $ / + %` and space               | `{ checkDigit: true }` adds a mod-43 check       |
| `'itf'`     | Even number of digits                         | Interleaved 2 of 5                               |
| `'itf14'`   | 13 digits (+ optional check digit)            | GTIN-14 on cartons                               |

Format-specific functions are exported too: `encodeCode128`, `encodeEAN13`, `encodeEAN8`,
`encodeUPCA`, `encodeCode39`, `encodeITF`, `encodeITF14`.

### Symbols

2D encoders return a typed symbol (`QRSymbol`, `MicroQRSymbol` or `RMQRSymbol`, together `MatrixSymbol`):

```ts
{
  kind: 'matrix', format: 'qr' | 'microqr' | 'rmqr',
  width, height,          // in modules, without quiet zone
  modules: Uint8Array,    // row-major, 1 = dark
  isDark(x, y): boolean,
  quietZone,              // required margin in modules (4 for QR, 2 for Micro QR / rMQR)
  version,                // 7 | 'M3' | 'R13x77' – typed per format
  ecLevel, mask,          // what was actually used (rMQR has one fixed mask: null)
  text?,                  // the input, if it was a string
}
```

`RMQR_SIZES` lists all 32 rMQR sizes (`{ name, width, height }`).

1D encoders return a `LinearSymbol` with `modules`, `quietZone: { left, right }`, `text`, guard-bar
markers and positioned `labels`. Use these to write your own renderer.

## Renderers

| Function                          | Returns                | Notes                                             |
| --------------------------------- | ---------------------- | ------------------------------------------------- |
| `toSVG(symbol, options?)`         | `string`               | Accessible; scales cleanly; draws barcode text    |
| `toPNG(symbol, options?)`         | `Uint8Array`           | Synchronous, 1-bit indexed colour; no barcode text|
| `toCanvas(symbol, canvas, opts?)` | the canvas             | `HTMLCanvasElement`, `OffscreenCanvas` or node-canvas; resizes it |
| `drawToContext(symbol, ctx, opts?)` | `{ width, height }`  | Draw into an existing 2D context at `x`, `y`      |
| `toDataURL(symbol, options?)`     | `string`               | PNG by default, `{ type: 'svg' }` for SVG          |
| `toTerminal(symbol, options?)`    | `string`               | Unicode half blocks; `invert` for light terminals |

Shared options:

| Option       | Default                | Description                                        |
| ------------ | ---------------------- | -------------------------------------------------- |
| `scale`      | 8 (2D), 2 (1D)         | Pixels per module                                  |
| `margin`     | spec minimum           | Quiet zone in modules                              |
| `foreground` | `'#000000'`            | `#rgb`, `#rgba`, `#rrggbb` or `#rrggbbaa`          |
| `background` | `'#ffffff'`            | Same, or `'transparent'`                           |
| `barHeight`  | `50`                   | 1D bar height in modules                           |
| `showText`   | `true`                 | 1D human-readable text (SVG and Canvas)            |
| `fontSize`   | `10`                   | 1D text size in modules                            |
| `fontFamily` | `'monospace'`          | 1D text font                                       |
| `onWarning`  | `console.warn` (once)  | Receives accessibility warnings; `false` silences  |

SVG-only: `title`, `description` (or `false`), `idPrefix`, `xmlDeclaration`.
Canvas-only: `label` (the canvas `aria-label`).

## Accessibility

A QR code is an image of a link, so people who cannot see or scan it need a text alternative.

- **SVG output** has `role="img"`, a `<title>` (default "QR code", "EAN-13 barcode", and so on) and a
  `<desc>` holding the encoded text. These are linked with `aria-labelledby` and `aria-describedby`.
  Pass a `title` that describes the **purpose**, for example `toSVG(qr, { title: 'Scan to view our menu' })`.
  Barcode digits are drawn as visible text but hidden from screen readers, since the description already contains them.
- **Canvas output** gets `role="img"` and an `aria-label`.
- **Colour checks:** renderers warn when foreground/background contrast is below 4.5:1, or when
  the colours are inverted (light modules on dark). Both make scanning unreliable. You can run
  the checks yourself with `checkColors(fg, bg)` and `contrastRatio(fg, bg)`.
- When you place a code in an `<img>`, give it a meaningful `alt`. Wherever you can, also show the link or
  information next to the code.

## Payload builders

```ts
import { encodeQR } from '@keystackhq/qr';
import { wifi, vcard, event, email, tel, geo } from '@keystackhq/qr/payload';

encodeQR(wifi({ ssid: 'Keystack Guest', password: 'secret' }));
encodeQR(vcard({ firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com' }));
encodeQR(event({ title: 'Launch', start: new Date('2026-12-08T17:00Z') }));
encodeQR(email({ to: 'hello@keystack.org', subject: 'Hi' }));
encodeQR(tel('+44 131 496 0000'));
encodeQR(geo(55.9533, -3.1883));
```

Builders handle each format's escaping rules, such as `;`, `,`, `:` and `\` in Wi-Fi network names
and passwords.

## Command line

```sh
npx @keystackhq/qr "https://keystack.org"                 # print to terminal
npx @keystackhq/qr -o code.png -s 10 "https://keystack.org"
npx @keystackhq/qr -f ean13 -o product.svg 590123412345
npx @keystackhq/qr --help
```

## Limitations

- **Kanji mode is not implemented.** Japanese text is encoded as UTF-8 bytes, which every modern
  reader supports, at some cost in capacity.
- **PNG output does not draw 1D barcode text.** Use SVG or Canvas when you need human-readable digits.
- ECI is available for QR Code only. Micro QR and rMQR always use the reader's default (UTF-8 in practice).
- Not yet supported: Structured Append, FNC1 in QR Code, UPC-E and EAN add-ons (EAN-2/EAN-5).

## How it is tested

ZXing-C++ (through `zxing-wasm`), an independent decoder, reads every encoder's output back. This covers:

- all 40 QR versions at all 4 EC levels, filled to capacity, plus every mask;
- every Micro QR version, level, mode and mask;
- all 32 rMQR sizes at both EC levels;
- every 1D format, plus 200 random Code 128 strings.

Format and version bits are checked against the reference tables in ISO/IEC 18004 and 23941, and
Reed–Solomon against the standard's worked example.

The same suite runs in Node.js and in headless Chrome. The browser run also decodes real canvas
output, SVG and PNG rendered by the browser itself, and data URLs, and it checks accessible names
through the browser's accessibility tree. Every release is packed, installed into a clean project and
exercised through ESM, CommonJS, TypeScript (`nodenext` and `bundler`) and the CLI on Node.js 18–24,
then published from CI with [npm provenance](https://docs.npmjs.com/generating-provenance-statements).

## Contributing

Bug reports and pull requests are welcome on [GitHub](https://github.com/keystack-hq/qr/issues).

```sh
git clone https://github.com/keystack-hq/qr.git && cd qr
npm install
npm run check          # typecheck, build, Node + browser tests, package smoke test
```

Browser tests use your installed Google Chrome; without it, run `npx playwright install chromium`
and set `PW_CHANNEL=chromium`. Encoder changes need a test that decodes the output with ZXing.
Pull request titles must follow [Conventional Commits](https://www.conventionalcommits.org/)
(`fix: …`, `feat: …`, `docs: …`), because they determine the next release version.

## License

[MIT](https://github.com/keystack-hq/qr/blob/main/LICENSE) © Keystack LTD
