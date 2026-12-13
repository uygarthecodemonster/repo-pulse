import { expect, test } from '@playwright/test';
import { open, violations } from './support.js';

/** Every page of the demo, a repository's page among them. */
const PAGES = [
  ['the overview', '/'],
  ['the repositories', '/repos'],
  ['a repository', '/repos/rowan-vale/homelab'],
  ['the agents', '/agents'],
  ['the activity', '/activity'],
  ['the statistics', '/stats'],
  ['the weekly review', '/review'],
  ['the settings', '/settings'],
] as const;

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`accessibility, ${scheme}`, () => {
    test.use({ colorScheme: scheme });

    for (const [name, path] of PAGES) {
      test(`${name} has nothing axe objects to`, async ({ page }) => {
        await open(page, path);
        expect(await violations(page)).toEqual([]);
      });
    }

    test('the palette, the shortcut list and a menu have nothing axe objects to', async ({
      page,
    }) => {
      await open(page, '/');
      await page.keyboard.press('Control+k');
      await expect(page.getByRole('combobox')).toBeFocused();
      expect(await violations(page)).toEqual([]);
      await page.keyboard.press('Escape');

      await page.keyboard.press('?');
      await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
      expect(await violations(page)).toEqual([]);
      await page.keyboard.press('Escape');

      await page.getByRole('button', { name: 'Theme and motion' }).click();
      await expect(page.getByRole('menu')).toBeVisible();
      expect(await violations(page, { overlay: true })).toEqual([]);
    });
  });
}

test.describe('accessibility, on a phone', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  for (const [name, path] of PAGES) {
    test(`${name} has nothing axe objects to, and nothing wider than the screen`, async ({
      page,
    }) => {
      await open(page, path);
      expect(await violations(page)).toEqual([]);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBe(0);
    });
  }
});
