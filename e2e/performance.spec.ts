import { expect, test } from '@playwright/test';
import { settled, VIEWS } from './support.js';

/*
 * The promise is that the first paint comes from the cache in under a
 * second. These budgets are several times what the pages take on a laptop,
 * so that a slow machine in CI does not fail them and a real regression does.
 */
const FIRST_PAINT_MS = 1000;
const API_MS = 300;

test.describe('performance', () => {
  for (const view of VIEWS) {
    test(`${view.link} paints within a second, from the cache`, async ({ page }) => {
      await page.goto(view.path);
      await settled(page);
      const paint = await page.evaluate(
        () =>
          performance
            .getEntriesByType('paint')
            .find((entry) => entry.name === 'first-contentful-paint')?.startTime ?? null,
      );
      expect(paint).not.toBeNull();
      expect(paint ?? Infinity).toBeLessThan(FIRST_PAINT_MS);
    });
  }

  test('the overview is complete within a second of the address being opened', async ({ page }) => {
    const started = Date.now();
    await page.goto('/');
    await expect(page.getByRole('region', { name: 'Need you' })).toBeVisible();
    expect(Date.now() - started).toBeLessThan(FIRST_PAINT_MS);
  });

  test('nothing moves on the page while it loads', async ({ page }) => {
    await page.addInitScript(() => {
      const shifts: number[] = [];
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const shift = entry as PerformanceEntry & { value: number; hadRecentInput: boolean };
          if (!shift.hadRecentInput) shifts.push(shift.value);
        }
      }).observe({ type: 'layout-shift', buffered: true });
      (window as unknown as { shifts: number[] }).shifts = shifts;
    });
    for (const view of VIEWS) {
      await page.goto(view.path);
      await settled(page);
      // Long enough for a late answer to push something down, if anything would.
      await page.waitForTimeout(300);
      const moved = await page.evaluate(() =>
        (window as unknown as { shifts: number[] }).shifts.reduce((sum, value) => sum + value, 0),
      );
      // Under 0.1 is what counts as stable; the skeletons are there to keep it near nothing.
      expect(moved, `layout shift on ${view.path}`).toBeLessThan(0.1);
    }
  });

  test('every answer the pages are built from comes straight from the cache', async ({
    request,
  }) => {
    for (const path of [
      'overview',
      'needs',
      'repos',
      'pulls',
      'agents',
      'activity',
      'stats',
      'review',
      'preflight',
      'settings',
      'conductor',
    ]) {
      const started = Date.now();
      const response = await request.get(`/api/v1/${path}`);
      const took = Date.now() - started;
      expect(response.status(), path).toBe(200);
      expect(took, `${path} took ${took} ms`).toBeLessThan(API_MS);
    }
  });

  test('the page is small enough to arrive at once', async ({ page }) => {
    const sizes: number[] = [];
    page.on('response', (response) => {
      const url = response.url();
      if (!/\.(js|css)$/.test(new URL(url).pathname)) return;
      void response
        .body()
        .then((body) => sizes.push(body.length))
        .catch(() => undefined);
    });
    await page.goto('/');
    await settled(page);
    await page.waitForLoadState('networkidle');
    const total = sizes.reduce((sum, size) => sum + size, 0);
    expect(total).toBeGreaterThan(0);
    // Script and style together, before compression. The page is all there is: no font or script comes from elsewhere.
    expect(total).toBeLessThan(1_500_000);
  });

  test('asks no other machine for anything', async ({ page }) => {
    const elsewhere: string[] = [];
    page.on('request', (request) => {
      const host = new URL(request.url()).host;
      if (!host.startsWith('127.0.0.1')) elsewhere.push(request.url());
    });
    for (const view of VIEWS) {
      await page.goto(view.path);
      await settled(page);
    }
    expect(elsewhere).toEqual([]);
  });
});
