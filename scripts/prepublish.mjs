// Runs the full check before a manual `npm publish`. Skipped in CI, where the
// release workflow only publishes after the CI workflow has already passed.
import { execSync } from 'node:child_process';

if (process.env.CI) {
  console.log('prepublish: CI detected, checks already ran in the CI workflow');
} else {
  execSync('npm run check', { stdio: 'inherit' });
}
