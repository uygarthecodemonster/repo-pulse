import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

/** The views, as the navigation names them, with the heading each one opens on. */
export const VIEWS = [
  { path: '/', link: 'Overview', key: 'o', heading: null },
  { path: '/repos', link: 'Repositories', key: 'r', heading: 'Repositories' },
  { path: '/agents', link: 'Agents', key: 'c', heading: 'Agents' },
  { path: '/activity', link: 'Activity', key: 'a', heading: 'Activity' },
  { path: '/stats', link: 'Statistics', key: 's', heading: 'Statistics' },
  { path: '/review', link: 'Review', key: 'w', heading: 'Weekly review' },
  { path: '/settings', link: 'Settings', key: ',', heading: 'Settings' },
] as const;

/** Waits until a view has drawn what it was given: no skeleton left, and its data on the page. */
export async function settled(page: Page): Promise<void> {
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await expect(page.getByRole('main')).not.toBeEmpty();
}

/** Opens a view and waits for it. */
export async function open(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await settled(page);
}

/** The path the page is at, with its query. */
export const pathOf = (page: Page) => {
  const url = new URL(page.url());
  return url.pathname + url.search;
};

/**
 * What axe finds wrong against WCAG 2.1 A and AA, as short lines that say
 * where and why: the whole page, or only the part `include` names.
 */
export async function violations(
  page: Page,
  { include, overlay = false }: { include?: string; overlay?: boolean } = {},
): Promise<string[]> {
  const axe = new AxeBuilder({ page }).withTags([
    'wcag2a',
    'wcag2aa',
    'wcag21a',
    'wcag21aa',
    'best-practice',
  ]);
  if (include !== undefined) axe.include(include);
  // A menu or a dialog lies on top of the page and is no part of its landmarks, which is the one thing this rule asks of it.
  if (overlay) axe.disableRules(['region']);
  const results = await axe.analyze();
  return results.violations.flatMap((violation) =>
    violation.nodes.map(
      (node) => `${violation.id}: ${node.target.join(' ')} — ${node.failureSummary ?? ''}`,
    ),
  );
}
