import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'node',
          environment: 'node',
          include: ['test/shared/**/*.test.ts', 'test/node/**/*.test.ts'],
          setupFiles: ['test/setup-node.ts'],
          testTimeout: 60_000,
        },
      },
      {
        test: {
          name: 'browser',
          include: ['test/shared/**/*.test.ts', 'test/browser/**/*.test.ts'],
          setupFiles: ['test/setup-browser.ts'],
          testTimeout: 60_000,
          browser: {
            enabled: true,
            headless: true,
            // Uses an installed Google Chrome; run `npx playwright install chromium` instead if unavailable.
            provider: playwright({ launchOptions: { channel: process.env.PW_CHANNEL ?? 'chrome' } }),
            instances: [{ browser: 'chromium' }],
            screenshotFailures: false,
          },
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/cli.ts'],
    },
  },
});
