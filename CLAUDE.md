# @keystackhq/qr

Zero-dependency QR / Micro QR / rMQR / 1D barcode library (TypeScript, ESM + CJS via tsup).

## Commands
- `npm run check` — typecheck, build, Node + browser tests, packed-package smoke test (run before finishing any change)
- `npm test` / `npm run test:browser` / `npm run test:coverage`
- Browser tests use installed Google Chrome (`PW_CHANNEL=chromium` after `npx playwright install chromium` otherwise)

## Layout
- `src/core` symbol types, bit buffer, Reed–Solomon · `src/qr` QR, Micro QR, rMQR, segmentation · `src/barcode` 1D
- `src/render` layout → SVG / PNG (own deflate) / canvas / terminal · `src/payload` payload string builders
- `test/shared` runs in Node AND Chrome; `test/node` Node-only; `test/browser` Chrome-only

## Rules
- No runtime dependencies; library code must not use Node or DOM APIs (except `src/cli.ts`).
- Every encoder change must be proven by decoding with ZXing (`test/decode.ts`), not just snapshots.
- Spec tables are cross-checked against `test/fixtures/iso-tables.json`; never edit that fixture to make a test pass.
- Commit messages / PR titles must be Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`…): they drive automatic semver releases on push to `main`. Never use `!`/`BREAKING CHANGE` unless intentionally cutting a major (on 0.x it jumps to 1.0.0).
