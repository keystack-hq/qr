import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { decode } from '../decode.js';

const root = join(import.meta.dirname, '../..');
const cli = join(root, 'dist/cli.js');
let dir: string;

beforeAll(() => {
  if (!existsSync(cli)) execFileSync('npm', ['run', 'build'], { cwd: root, stdio: 'ignore' });
  dir = mkdtempSync(join(tmpdir(), 'keystack-qr-'));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const run = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });

describe('keystack-qr CLI', () => {
  it('prints help', () => {
    const r = run('--help');
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('Usage: keystack-qr');
  });

  it('prints help to stderr and fails when no input is given', () => {
    const r = run();
    expect(r.status).toBe(1);
    expect(r.stdout).toBe('');
    expect(r.stderr).toContain('Usage: keystack-qr');
  });

  it('prints a QR code to the terminal', () => {
    const r = run('hello');
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/[█▀▄]/);
  });

  it('writes a PNG that decodes', async () => {
    const out = join(dir, 'code.png');
    expect(run('-o', out, 'https://keystack.org').status).toBe(0);
    expect((await decode(new Uint8Array(readFileSync(out)), 'qr'))?.text).toBe('https://keystack.org');
  });

  it('writes SVG for other formats', () => {
    const out = join(dir, 'code.svg');
    expect(run('-f', 'ean13', '-o', out, '590123412345').status).toBe(0);
    expect(readFileSync(out, 'utf8')).toMatch(/^<\?xml[^>]+>\n<svg[^>]+role="img"/);
  });

  it('reports errors with a non-zero exit code', () => {
    const r = run('-f', 'ean13', 'not digits');
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('keystack-qr: EAN-13 accepts digits only');
    expect(run('-o', join(dir, 'x.gif'), 'x').stderr).toContain('.svg or .png');
  });
});
