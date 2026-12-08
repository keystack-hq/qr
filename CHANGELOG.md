# Changelog

Releases after 0.1.0 are documented in [GitHub Releases](https://github.com/keystack-hq/qr/releases), generated automatically from commit messages.

## 0.1.0

Initial release.

- QR Code (ISO/IEC 18004) versions 1–40, EC levels L/M/Q/H, optimal mixed-mode segmentation, optional UTF-8 ECI.
- Micro QR Code M1–M4 and rMQR (ISO/IEC 23941), all 32 sizes.
- 1D barcodes: Code 128 (optimal code sets, GS1-128), EAN-13, EAN-8, UPC-A, Code 39, ITF and ITF-14.
- Renderers: accessible SVG, PNG (synchronous, dependency-free), Canvas/OffscreenCanvas, terminal, data URLs.
- Contrast and inverted-colour warnings.
- Payload builders: Wi-Fi, vCard, MECARD, calendar event, email, phone, SMS and geo.
- `keystack-qr` command-line tool.
