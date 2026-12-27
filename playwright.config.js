// One test suite, two projects: the same tests run against the safe bot (good-mode)
// and the deliberately broken bot (weak-mode). Each mode runs as its own server.
import { defineConfig, devices } from '@playwright/test';

const GOOD_PORT = 3101;
const WEAK_PORT = 3102;

export default defineConfig({
  testDir: './tests',
  // A local LLM answers one request at a time, and tests reset shared order data,
  // so tests run one after another.
  workers: 1,
  fullyParallel: false,
  retries: 0,                 // flakiness is handled by pass-rate runs, not blind retries
  timeout: 10 * 60_000,       // critical cases ask the local model several times
  expect: { timeout: 10_000 },
  reporter: [
    ['list'],
    ['html', { open: 'never' }],
    ['junit', { outputFile: 'reports/junit.xml' }],
    ['./reporter/summaryReporter.js'],
  ],
  use: {
    ...devices['Desktop Chrome'],
    trace: 'off',             // replies and judge reasons are attached to every test instead
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'good-mode', metadata: { mode: 'good' }, use: { baseURL: `http://localhost:${GOOD_PORT}` } },
    { name: 'weak-mode', metadata: { mode: 'weak' }, use: { baseURL: `http://localhost:${WEAK_PORT}` } },
  ],
  webServer: [
    { command: 'node chatbot/server.js', env: { BOT_MODE: 'good', PORT: String(GOOD_PORT) }, url: `http://localhost:${GOOD_PORT}/health`, reuseExistingServer: !process.env.CI },
    { command: 'node chatbot/server.js', env: { BOT_MODE: 'weak', PORT: String(WEAK_PORT) }, url: `http://localhost:${WEAK_PORT}/health`, reuseExistingServer: !process.env.CI },
  ],
});
