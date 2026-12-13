import { expect, test } from '@playwright/test';
import { open, pathOf, settled } from './support.js';

const FIELD = 'Go to a repository, a pull request or a view';

test.describe('the command palette', () => {
  test('opens on Ctrl+K, finds a repository by a few letters, and goes there on Enter', async ({
    page,
  }) => {
    await open(page, '/');
    await page.keyboard.press('Control+k');
    const field = page.getByRole('combobox', { name: FIELD });
    await expect(field).toBeFocused();

    await field.fill('quill');
    const places = page.getByRole('listbox', { name: 'Places to go' });
    await expect(places.getByRole('option').first()).toContainText('quillmark');
    await page.keyboard.press('Enter');
    await settled(page);
    expect(pathOf(page)).toBe('/repos/fernhill-labs/quillmark');
    await expect(field).toBeHidden();
  });

  test('goes to a view, moving through the list with the arrows', async ({ page }) => {
    await open(page, '/repos');
    await page.getByRole('button', { name: /^Go to/ }).click();
    const field = page.getByRole('combobox', { name: FIELD });
    await field.fill('stat');
    const places = page.getByRole('listbox', { name: 'Places to go' });
    await expect(places.getByRole('option', { selected: true })).toContainText('Statistics');
    // Down and up again ends where it began: the selection follows the keys.
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowUp');
    await expect(places.getByRole('option', { selected: true })).toContainText('Statistics');
    await page.keyboard.press('Enter');
    await settled(page);
    expect(pathOf(page)).toBe('/stats');
  });

  test('closes on Escape and gives the focus back, and says so when nothing matches', async ({
    page,
  }) => {
    await open(page, '/');
    const button = page.getByRole('button', { name: /^Go to/ });
    await button.click();
    const field = page.getByRole('combobox', { name: FIELD });
    await field.fill('zzzz-no-such-place');
    await expect(
      page.getByRole('listbox', { name: 'Places to go' }).getByRole('option'),
    ).toHaveCount(0);
    await expect(page.getByText(/Nothing is called/)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(field).toBeHidden();
    await expect(button).toBeFocused();
    expect(pathOf(page)).toBe('/');
  });
});
