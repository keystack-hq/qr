import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import {
  encodeBarcode,
  encodeMicroQR,
  encodeQR,
  encodeRMQR,
  toCanvas,
  toDataURL,
  toPNG,
  toSVG,
  type AnySymbol,
} from '../../src/index.js';
import { decode } from '../decode.js';

const symbols: [string, AnySymbol][] = [
  ['QR', encodeQR('https://keystack.org/browser')],
  ['Micro QR', encodeMicroQR('BROWSER')],
  ['rMQR', encodeRMQR('rMQR in the browser')],
  ['EAN-13', encodeBarcode('590123412345', 'ean13')],
  ['Code 128', encodeBarcode('Keystack-128', 'code128')],
];

function pixels(source: CanvasImageSource, width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);
  return ctx.getImageData(0, 0, width, height);
}

async function loadImage(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = url;
  await img.decode();
  return img;
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('Canvas rendering in a real browser', () => {
  it.each(symbols)('%s drawn on an HTMLCanvasElement decodes', async (_n, symbol) => {
    const canvas = toCanvas(symbol, document.createElement('canvas'), { scale: symbol.kind === 'linear' ? 2 : 4 });
    const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    expect((await decode(data, symbol.format))?.text).toBe(symbol.text);
  });

  it('works with OffscreenCanvas', async () => {
    const symbol = encodeQR('offscreen');
    const canvas = toCanvas(symbol, new OffscreenCanvas(1, 1));
    const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
    expect((await decode(data, 'qr'))?.text).toBe('offscreen');
  });

  it('exposes an accessible name on the canvas element', async () => {
    const canvas = toCanvas(encodeQR('https://keystack.org'), document.createElement('canvas'));
    document.body.append(canvas);
    await expect.element(page.getByRole('img', { name: 'QR code: https://keystack.org' })).toBeInTheDocument();
  });
});

describe('SVG rendering in a real browser', () => {
  it.each(symbols)('%s SVG rasterised by the browser decodes', async (_n, symbol) => {
    const svg = toSVG(symbol, { scale: symbol.kind === 'linear' ? 2 : 4 });
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    expect(doc.querySelector('parsererror')).toBeNull();
    const img = await loadImage(URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })));
    const data = pixels(img, img.naturalWidth, img.naturalHeight);
    expect((await decode(data, symbol.format))?.text).toBe(symbol.text);
  });

  it('has the right accessible name and description when inlined', async () => {
    document.body.innerHTML = toSVG(encodeQR('https://keystack.org/menu'), { title: 'Menu QR code' });
    const img = page.getByRole('img', { name: 'Menu QR code' });
    await expect.element(img).toBeInTheDocument();
    await expect.element(img).toHaveAccessibleDescription('https://keystack.org/menu');
  });

  it('data: URLs load as images', async () => {
    const symbol = encodeQR('data url');
    for (const type of ['png', 'svg'] as const) {
      const img = await loadImage(toDataURL(symbol, { type }));
      expect((await decode(pixels(img, img.naturalWidth, img.naturalHeight), 'qr'))?.text).toBe('data url');
    }
  });
});

describe('PNG rendering in a real browser', () => {
  it.each(symbols)('%s PNG decoded by the browser decodes', async (_n, symbol) => {
    const png = toPNG(symbol, { scale: symbol.kind === 'linear' ? 2 : 4 });
    const bitmap = await createImageBitmap(new Blob([png as BlobPart], { type: 'image/png' }));
    expect((await decode(pixels(bitmap, bitmap.width, bitmap.height), symbol.format))?.text).toBe(symbol.text);
  });

  it('honours transparency', async () => {
    const png = toPNG(encodeQR('alpha'), { background: 'transparent', scale: 2 });
    const bitmap = await createImageBitmap(new Blob([png as BlobPart], { type: 'image/png' }));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(bitmap, 0, 0);
    expect(ctx.getImageData(0, 0, 1, 1).data[3]).toBe(0); // quiet-zone corner is transparent
  });
});
