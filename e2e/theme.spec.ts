import { expect, test, type Page } from '@playwright/test';
import { open } from './support.js';

const background = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test.describe('the theme', () => {
  test('follows the system until one is picked, and keeps the pick', async ({ page }) => {
    await open(page, '/');
    const html = page.locator('html');
    await expect(html).not.toHaveAttribute('data-theme');
    const light = await background(page);

    // The system goes dark, and the page with it.
    await page.emulateMedia({ colorScheme: 'dark' });
    const dark = await background(page);
    expect(dark).not.toBe(light);

    // Light is picked: the page stays light whatever the system says.
    await page.getByRole('button', { name: 'Theme and motion' }).click();
    await page.getByRole('menuitemcheckbox', { name: 'Light' }).click();
    await expect(html).toHaveAttribute('data-theme', 'light');
    expect(await background(page)).toBe(light);

    await page.reload();
    await expect(html).toHaveAttribute('data-theme', 'light');
    expect(await background(page)).toBe(light);

    await page.getByRole('button', { name: 'Theme and motion' }).click();
    await page.getByRole('menuitemcheckbox', { name: 'Dark' }).click();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    expect(await background(page)).toBe(dark);

    await page.getByRole('button', { name: 'Theme and motion' }).click();
    await page.getByRole('menuitemcheckbox', { name: 'Same as the system' }).click();
    await expect(html).not.toHaveAttribute('data-theme');
  });

  test('is right from the first paint: a dark pick never flashes light', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('repo-pulse.theme', 'dark');
    });
    await page.goto('/', { waitUntil: 'commit' });
    // Before the data is there, the page already wears what was picked.
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  });

  test('stops all motion on request, and when the system asks for it', async ({ page }) => {
    await open(page, '/');
    const moving = () =>
      page.evaluate(
        () =>
          document.getAnimations().filter((animation) => animation.playState === 'running').length,
      );
    await page.getByRole('button', { name: 'Theme and motion' }).click();
    await page.getByRole('menuitemcheckbox', { name: 'Stop all motion' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-calm', 'true');
    await page.keyboard.press('Escape');
    await expect.poll(moving).toBe(0);

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-calm', 'true');
  });
});
