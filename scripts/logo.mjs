// Generates .github/assets/logo.svg: a real, scannable QR code (made with this library)
// styled as the project logo. Run after `npm run build`: node scripts/logo.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { encodeQR } from '../dist/index.js';

const DATA = 'HTTPS://KEYSTACK.ORG'; // uppercase URL fits version 1 (21×21) in alphanumeric mode
const MARGIN = 3; // modules of tile around the code
const INK = '#0f172a';
const ACCENT = '#4f46e5';

const qr = encodeQR(DATA, { ecLevel: 'M', version: 1 });
const n = qr.width;
const size = n + 2 * MARGIN;
const finders = [
  [0, 0],
  [n - 7, 0],
  [0, n - 7],
];
const inFinder = (x, y) => finders.some(([fx, fy]) => x >= fx && x < fx + 7 && y >= fy && y < fy + 7);

const dots = [];
for (let y = 0; y < n; y++) {
  for (let x = 0; x < n; x++) {
    if (qr.isDark(x, y) && !inFinder(x, y)) {
      dots.push(`<rect x="${x + MARGIN}" y="${y + MARGIN}" width="1" height="1" rx="0.3"/>`);
    }
  }
}
const eyes = finders.map(([fx, fy]) => {
  const x = fx + MARGIN;
  const y = fy + MARGIN;
  return (
    `<rect x="${x + 0.5}" y="${y + 0.5}" width="6" height="6" rx="1.6" fill="none" stroke="${ACCENT}" stroke-width="1"/>` +
    `<rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx="0.8" fill="${INK}"/>`
  );
});

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="160" height="160" role="img" aria-labelledby="t">
<title id="t">@keystackhq/qr logo: a QR code linking to keystack.org</title>
<rect x="0.25" y="0.25" width="${size - 0.5}" height="${size - 0.5}" rx="5" fill="#ffffff" stroke="#e2e8f0" stroke-width="0.5"/>
${eyes.join('\n')}
<g fill="${INK}">${dots.join('')}</g>
</svg>
`;

mkdirSync(new URL('../.github/assets/', import.meta.url), { recursive: true });
writeFileSync(new URL('../.github/assets/logo.svg', import.meta.url), svg);
console.log(`logo.svg: QR version ${qr.version}-${qr.ecLevel}, ${dots.length} data modules`);
