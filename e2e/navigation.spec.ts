import { expect, test } from '@playwright/test';
import { open, pathOf, settled, VIEWS } from './support.js';

test.describe('navigation', () => {
  test('every view is one click away, and says which one it is', async ({ page }) => {
    await open(page, '/');
    const views = page.getByRole('navigation', { name: 'Views' });
    for (const view of VIEWS) {
      await views.getByRole('link', { name: view.link, exact: true }).click();
      await settled(page);
      expect(pathOf(page)).toBe(view.path);
      await expect(views.getByRole('link', { name: view.link, exact: true })).toHaveAttribute(
        'aria-current',
        'page',
      );
      if (view.heading !== null) {
        await expect(page.getByRole('heading', { level: 1, name: view.heading })).toBeVisible();
      }
    }
  });

  test('the overview says what is going on in one sentence', async ({ page }) => {
    await open(page, '/');
    await expect(
      page.getByRole('heading', { level: 1, name: /can't wait\..*moving\..*done this week\./ }),
    ).toBeVisible();
    await expect(page.getByRole('region', { name: /Need you/ })).toBeVisible();
  });

  test('a repository opens from the table, and the browser goes back', async ({ page }) => {
    await open(page, '/repos');
    await page.getByRole('link', { name: /^tidewater\/harbor-api/ }).click();
    await settled(page);
    expect(pathOf(page)).toBe('/repos/tidewater/harbor-api');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('harbor-api');
    await page.goBack();
    await settled(page);
    expect(pathOf(page)).toBe('/repos');
  });

  test('a view can be opened by its address, and an address without a view says so', async ({
    page,
  }) => {
    await open(page, '/review?back=1');
    await expect(page.getByText(/^Last week,/)).toBeVisible();

    await page.goto('/no-such-view');
    await expect(
      page.getByRole('heading', { name: 'There is no view at this address' }),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Go to the overview' }).click();
    expect(pathOf(page)).toBe('/');
  });

  test('on a phone the views are in a menu', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await open(page, '/');
    await expect(page.getByRole('navigation', { name: 'Views' })).toBeHidden();
    await page.getByRole('button', { name: 'Views' }).click();
    await page.getByRole('menuitemcheckbox', { name: 'Statistics' }).click();
    await settled(page);
    expect(pathOf(page)).toBe('/stats');
    // Nothing is wider than the screen.
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  });
});
