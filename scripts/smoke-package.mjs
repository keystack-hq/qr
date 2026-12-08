// Packs the library, installs the tarball into a fresh project and checks it
// works the way a consumer would use it: ESM, CommonJS, subpath export,
// TypeScript types and the CLI binary.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const work = mkdtempSync(join(tmpdir(), 'keystack-qr-smoke-'));
const run = (cmd, args, cwd = work) => execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });

try {
  const tarball = run('npm', ['pack', '--silent', '--pack-destination', work], root).trim().split('\n').pop();
  writeFileSync(join(work, 'package.json'), JSON.stringify({ name: 'smoke', private: true, type: 'module' }));
  run('npm', ['install', '--silent', '--no-audit', '--no-fund', join(work, tarball), `typescript@${process.env.SMOKE_TS ?? '5'}`]);

  writeFileSync(
    join(work, 'esm.mjs'),
    `import { encodeQR, toSVG, toPNG } from '@keystackhq/qr';
import { wifi } from '@keystackhq/qr/payload';
const s = encodeQR(wifi({ ssid: 'x', password: 'y' }));
if (!toSVG(s).startsWith('<svg') || toPNG(s)[1] !== 0x50) throw new Error('ESM render failed');
console.log('esm ok', s.version);`,
  );
  writeFileSync(
    join(work, 'cjs.cjs'),
    `const { encodeBarcode, toSVG } = require('@keystackhq/qr');
const { vcard } = require('@keystackhq/qr/payload');
if (!toSVG(encodeBarcode('590123412345', 'ean13')).includes('EAN-13')) throw new Error('CJS failed');
if (!vcard({ name: 'A' }).startsWith('BEGIN:VCARD')) throw new Error('CJS payload failed');
console.log('cjs ok');`,
  );
  writeFileSync(
    join(work, 'types.ts'),
    `import { encodeQR, encodeRMQR, toSVG, type MatrixSymbol, type QROptions } from '@keystackhq/qr';
import { email } from '@keystackhq/qr/payload';
const opts: QROptions = { ecLevel: 'H' };
const s: MatrixSymbol = encodeQR(email({ to: 'a@b.co' }), opts);
const r = encodeRMQR('x', { ecLevel: 'M' });
const svg: string = toSVG(s, { title: 'Email' }) + toSVG(r);
// @ts-expect-error invalid EC level must be a type error
encodeQR('x', { ecLevel: 'Z' });
export { svg };`,
  );
  for (const moduleResolution of ['nodenext', 'bundler']) {
    const module = moduleResolution === 'nodenext' ? 'nodenext' : 'esnext';
    run('npx', ['tsc', '--noEmit', '--strict', '--skipLibCheck', 'false', '--module', module, '--moduleResolution', moduleResolution, 'types.ts']);
    console.log(`types ok (${moduleResolution})`);
  }
  console.log(run('node', ['esm.mjs']).trim());
  console.log(run('node', ['cjs.cjs']).trim());
  const cli = run('npx', ['keystack-qr', '--help']);
  if (!cli.includes('Usage: keystack-qr')) throw new Error('CLI failed');
  console.log('cli ok');
  console.log(`\nPackage smoke test passed (${tarball})`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
