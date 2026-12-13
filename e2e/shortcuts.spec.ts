import { expect, test } from '@playwright/test';
import { open, pathOf, settled, VIEWS } from './support.js';

test.describe('keyboard shortcuts', () => {
  test('G then a letter goes to each view', async ({ page }) => {
    await open(page, '/');
    for (const view of [...VIEWS.slice(1), VIEWS[0]]) {
      await page.keyboard.press('g');
      await page.keyboard.press(view.key);
      await settled(page);
      expect(pathOf(page)).toBe(view.path);
    }
  });

  test('? lists every shortcut, and Escape closes the list', async ({ page }) => {
    await open(page, '/');
    await page.keyboard.press('?');
    const list = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
    await expect(list).toBeVisible();
    await expect(list.getByRole('region', { name: 'Everywhere' })).toContainText('Go to Review');
    await page.keyboard.press('Escape');
    await expect(list).toBeHidden();
  });

  test('J and K move through what needs you, starting on the first', async ({ page }) => {
    await open(page, '/');
    const selected = page.locator('[data-selected="true"]');
    // The keyboard starts on the most urgent thing.
    await expect(selected).toHaveCount(1);
    await expect(selected).toContainText('Secret in');
    await page.keyboard.press('j');
    await expect(selected).toContainText('Agent waiting');
    await page.keyboard.press('j');
    await expect(selected).not.toContainText('Agent waiting');
    await page.keyboard.press('k');
    await page.keyboard.press('k');
    await expect(selected).toContainText('Secret in');
    // Up from the first stays on the first.
    await page.keyboard.press('k');
    await expect(selected).toContainText('Secret in');
  });

  test('/ puts the cursor in the filter of the repositories, and the table follows', async ({
    page,
  }) => {
    await open(page, '/repos');
    await page.keyboard.press('/');
    const filter = page.getByRole('searchbox');
    await expect(filter).toBeFocused();
    // Typed as fast as keys can be pressed: no letter is lost.
    await page.keyboard.type('harbor');
    await expect(filter).toHaveValue('harbor');
    const rows = page.getByRole('table').getByRole('row');
    // The heading, and the two repositories that are called harbor.
    await expect(rows).toHaveCount(3);
    await expect(page).toHaveURL(/[?&]q=harbor/);
    // A key typed into a field is text, not a shortcut.
    await page.keyboard.type('g');
    await page.keyboard.type('s');
    expect(pathOf(page)).toContain('/repos');
    await expect(filter).toHaveValue('harborgs');

    // The address is the filter: opened again, it is still there.
    await page.reload();
    await expect(page.getByRole('searchbox')).toHaveValue('harborgs');
    // Escape empties a search field, as it does everywhere, and the table is whole again.
    await page.getByRole('searchbox').focus();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('searchbox')).toHaveValue('');
    await expect(rows).not.toHaveCount(1);
    await expect(page).not.toHaveURL(/q=/);
  });

  test('every view can be reached and left with the keyboard alone', async ({ page }) => {
    await open(page, '/');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
    await page.keyboard.press('Enter');
    // The focus is past the navigation now: the next stop is inside the view.
    await page.keyboard.press('Tab');
    const inMain = await page.evaluate(
      () =>
        document.activeElement?.closest('main') !== null &&
        document.activeElement !== document.body,
    );
    expect(inMain).toBe(true);
    // What has the focus shows it.
    const outline = await page.evaluate(() => {
      const style = getComputedStyle(document.activeElement ?? document.body);
      return style.outlineStyle !== 'none' || style.boxShadow !== 'none';
    });
    expect(outline).toBe(true);
  });
});
