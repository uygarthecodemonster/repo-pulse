import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Tests set "now" as a local time, so ages and weeks depend on the zone. CI runs in UTC; pin one
// zone so every machine counts the same days. Workers inherit it, and Node reads TZ when it changes.
process.env['TZ'] = 'Europe/Amsterdam';

const src = (pkg: string) =>
  fileURLToPath(new URL(`./packages/${pkg}/src/index.ts`, import.meta.url));

export default defineConfig({
  resolve: {
    // Tests run against the source of workspace packages, so nothing has to be built first.
    alias: { '@repo-pulse/shared': src('shared') },
  },
  test: {
    // A test of the page names its own environment, since only those need a document.
    include: ['packages/*/src/**/*.test.{ts,tsx}'],
    // Style sheets are empty in tests, except the tokens, whose values a test checks.
    css: { include: [/tokens\.css/] },
    // Tests that start git take seconds, not milliseconds, on a busy Windows machine.
    testTimeout: 30_000,
    // The product's git reads the user's identity and settings from config. In tests it reads none
    // of the machine's: git takes a global file that does not exist as an empty one.
    env: {
      GIT_CONFIG_GLOBAL: fileURLToPath(new URL('./node_modules/.no-gitconfig', import.meta.url)),
      GIT_CONFIG_NOSYSTEM: '1',
    },
    coverage: {
      provider: 'v8',
      include: ['packages/shared/src/**/*.ts', 'packages/server/src/**/*.ts'],
      // The files in bin only hand the command line to a function that is tested.
      exclude: ['**/*.test.ts', '**/*.test-support.ts', '**/*.d.ts', '**/src/bin/**'],
      reporter: ['text-summary', 'html'],
      thresholds: { lines: 85, functions: 85, branches: 85, statements: 85 },
    },
  },
});
