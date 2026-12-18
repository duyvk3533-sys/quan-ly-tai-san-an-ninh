import { defineConfig, devices } from '@playwright/test';

if (!process.env.E2E_BASE_URL) {
  throw new Error('Run python frontend/scripts/verify_e2e.py to provision an isolated test stack.');
}
const phase = process.env.E2E_PHASE === 'empty' ? 'empty' : 'main';
export default defineConfig({
  testDir: './tests/e2e',
  testMatch: phase === 'empty' ? 'empty.spec.js' : 'integration.spec.js',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  maxFailures: 1,
  timeout: 45000,
  expect: { timeout: 10000 },
  reporter: [['list'], ['json', { outputFile: `test-results/e2e/${phase}.json` }]],
  outputDir: `test-results/e2e/${phase}`,
  use: {
    ...devices['Desktop Chrome'],
    baseURL: process.env.E2E_BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    actionTimeout: 10000,
  },
});
