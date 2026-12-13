import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { open } from './support.js';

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

/** What axe finds wrong against WCAG 2.1 A and AA, as short lines that say where. */
async function violations(page: Page, { overlay = false } = {}): Promise<string[]> {
  const axe = new AxeBuilder({ page }).withTags([
    'wcag2a',
    'wcag2aa',
    'wcag21a',
    'wcag21aa',
    'best-practice',
  ]);
  // A menu lies on top of the page and is no part of its landmarks, which is the one thing this rule asks of it.
  if (overlay) axe.disableRules(['region']);
  const results = await axe.analyze();
  return results.violations.flatMap((violation) =>
    violation.nodes.map(
      (node) => `${violation.id}: ${node.target.join(' ')} — ${node.failureSummary ?? ''}`,
    ),
  );
}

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
