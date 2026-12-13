import { defineConfig, devices } from '@playwright/test';

/** The demo is served here for the tests: beside a real repo-pulse and beside a demo somebody has open. */
const PORT = 4399;
const CI = process.env['CI'] !== undefined;

/**
 * The end-to-end tests run a real browser against `repo-pulse demo`: the
 * built server and the built page, on invented data. Nothing is read from a
 * repository or from GitHub, so they run the same on any machine. One test
 * (`e2e/conductor.spec.ts`) also starts the built server itself, so that it
 * can stop the Conductor that server reads; it too reads no folder, no
 * GitHub, no Claude Code session and no token.
 *
 * Build first: `pnpm build`, then `pnpm e2e`.
 */
export default defineConfig({
  testDir: 'e2e',
  // One demo, whose state a test can change (a snooze), so the tests take turns.
  workers: 1,
  fullyParallel: false,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  reporter: CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  timeout: 30_000,
  expect: { timeout: 5_000 },
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: 'retain-on-failure',
    // The same on every machine: the theme and the motion follow these unless a test says otherwise.
    colorScheme: 'light',
    locale: 'en-GB',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `node packages/server/dist/bin/repo-pulse.js demo --port ${PORT} --no-open`,
    url: `http://127.0.0.1:${PORT}/api/v1/meta`,
    reuseExistingServer: false,
    timeout: 30_000,
    env: {
      // The demo reads the configuration for its port only. The tests give it one that is not there,
      // so the settings of whoever runs them play no part.
      REPO_PULSE_CONFIG: 'test-results/no-such-config.toml',
      REPO_PULSE_DATA_DIR: 'test-results/no-such-data',
    },
  },
});
