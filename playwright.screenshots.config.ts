import { defineConfig } from '@playwright/test';
import base from './playwright.config.js';

/**
 * Takes the pictures of the README from the demo: `pnpm build`, then
 * `pnpm screenshots`. They show invented data only, so they can be taken
 * again on any machine, and they are never taken from a real account.
 */
export default defineConfig({
  ...base,
  testMatch: '**/*.shots.ts',
  retries: 0,
  reporter: 'list',
});
