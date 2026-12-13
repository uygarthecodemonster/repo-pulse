import path from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { open } from './support.js';

/*
 * The pictures of the README. Not a test: nothing here can fail a build,
 * and the usual run does not pick this file up.
 */

const OUT = path.join('docs', 'images');
const THEMES = ['light', 'dark'] as const;

/** A laptop's window at one and a half times the density, so the pictures stay sharp where they are shown smaller. */
const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };
/** Narrower than a laptop for one team alone, so its tree and its links sit close together in the README. */
const TEAM = { width: 960, height: 800 };

const PAGES = [
  { name: 'overview', path: '/' },
  { name: 'repositories', path: '/repos' },
  { name: 'repository', path: '/repos/rowan-vale/homelab' },
  { name: 'agents', path: '/agents' },
  { name: 'statistics', path: '/stats' },
  { name: 'review', path: '/review' },
] as const;

test.use({ deviceScaleFactor: 1.5, reducedMotion: 'reduce' });

async function shoot(page: Page, name: string, fullPage = true): Promise<void> {
  // Whatever is still fading or loading a font would be caught half way.
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage, animations: 'disabled' });
}

/** One part of a page only, such as one team of agents. */
async function shootPart(page: Page, part: Locator, name: string): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  await part.screenshot({ path: path.join(OUT, `${name}.png`), animations: 'disabled' });
}

for (const theme of THEMES) {
  test.describe(theme, () => {
    test.use({ colorScheme: theme, viewport: DESKTOP });

    for (const { name, path: at } of PAGES) {
      test(name, async ({ page }) => {
        await open(page, at);
        await shoot(page, `${name}-${theme}`);
      });
    }

    test('palette', async ({ page }) => {
      await open(page, '/');
      await page.keyboard.press('Control+k');
      const field = page.getByRole('combobox');
      await field.fill('har');
      await expect(page.getByRole('listbox').getByRole('option').first()).toBeVisible();
      await shoot(page, `palette-${theme}`, false);
    });
  });

  test.describe(`${theme}, one team`, () => {
    test.use({ colorScheme: theme, viewport: TEAM });

    // The demo's stand-in Conductor runs this team: its lead, two specialists and their workers, with every budget.
    test('team', async ({ page }) => {
      await open(page, '/agents');
      const team = page.getByRole('article', { name: 'Payments retry' });
      await expect(team.getByRole('list', { name: 'Agents of Payments retry' })).toBeVisible();
      await shootPart(page, team, `team-${theme}`);
    });
  });

  test.describe(`${theme}, on a phone`, () => {
    test.use({ colorScheme: theme, viewport: PHONE, hasTouch: true, isMobile: true });

    test('overview', async ({ page }) => {
      await open(page, '/');
      await shoot(page, `overview-phone-${theme}`, false);
    });
  });
}
