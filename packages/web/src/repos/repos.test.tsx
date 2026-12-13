// @vitest-environment jsdom
import type { RepoRow } from '@repo-pulse/shared';
import userEvent from '@testing-library/user-event';
import { Link, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeServer, fireEvent, renderPage, screen, waitFor, within } from '../test/render';
import { repoPath } from './marks';
import { ReposPage } from './repos';
import { repoRow } from './repos.test-support';

const ROWS: RepoRow[] = [
  repoRow('tidewater/harbor-web', {
    needs: 2,
    urgency: 'now',
    health: 80,
    isPrivate: true,
    activity: 30,
    prs: 4,
  }),
  repoRow('rowan-vale/tinycron', { needs: 1, health: 70, ci: 'failing', activity: 5, issues: 4 }),
  repoRow('rowan-vale/homelab', {
    health: 80,
    isPrivate: true,
    local: { changed: 11, untracked: 3 },
  }),
  repoRow('rowan-vale/pixel-forge', { isFork: true, ci: 'none', lastActivityAt: null }),
];

/** Shows where the page is, so a test can read the address. */
function Address() {
  const location = useLocation();
  return (
    <>
      <p data-testid="address">{location.pathname + location.search}</p>
      <Link to="/repos?q=forge">A filter from elsewhere</Link>
    </>
  );
}
const page = (at = '/repos') =>
  renderPage(
    <>
      <Routes>
        <Route path="/repos" element={<ReposPage />} />
        <Route path="/repos/*" element={<h1>One repository</h1>} />
      </Routes>
      <Address />
    </>,
    { at },
  );
const address = () => screen.getByTestId('address').textContent;
const shown = () =>
  within(screen.getByRole('table'))
    .getAllByRole('row')
    .slice(1)
    .map((row) => row.getAttribute('data-repo'));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-03-12T15:00:00.000Z') });
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the repositories table', () => {
  it('has a row per repository, in the order it was given, with a summary above', async () => {
    fakeServer({ '/api/v1/repos': { repos: ROWS } });
    page();
    await screen.findByRole('table');
    expect(shown()).toEqual(ROWS.map((row) => row.id));
    expect(screen.getByText('4 repositories, 2 with something that needs you')).toBeDefined();
  });

  it('says in the next step until when a repository is set aside', async () => {
    const aside = { ...repoRow('rowan-vale/homelab'), aside: { until: '2026-03-26' } };
    fakeServer({ '/api/v1/repos': { repos: [aside] } });
    page();
    const [row] = (await screen.findAllByRole('row')).slice(1) as [HTMLElement];
    expect(within(row).getByText('Set aside until 26 Mar')).toBeDefined();
  });

  it('shows health, activity, counts, CI, the clone and the next step in each row', async () => {
    fakeServer({ '/api/v1/repos': { repos: ROWS } });
    page();
    const [web, cron, lab, forge] = (await screen.findAllByRole('row')).slice(1) as [
      HTMLElement,
      HTMLElement,
      HTMLElement,
      HTMLElement,
    ];

    expect(within(web).getByText('2 things need you: now')).toBeDefined();
    expect(
      within(web)
        .getByRole('link', { name: /harbor-web/ })
        .getAttribute('href'),
    ).toBe('/repos/tidewater/harbor-web');
    expect(within(web).getByText('Private')).toBeDefined();
    expect(within(web).getByRole('img', { name: 'Good health' })).toBeDefined();
    expect(within(web).getByText('CI failing on main')).toBeDefined();
    expect(within(web).getByRole('img', { name: '30 commits of yours in 12 weeks' })).toBeDefined();
    expect(within(web).getByRole('link', { name: 'Review changes' })).toBeDefined();
    expect(within(web).getByRole('link', { name: 'Passing' }).getAttribute('href')).toContain(
      '/actions/runs/1',
    );

    expect(within(cron).getByRole('img', { name: 'Fair health' })).toBeDefined();
    expect(within(cron).getByRole('link', { name: 'Failing' })).toBeDefined();
    expect(within(lab).getByText('14 changed')).toBeDefined();
    expect(within(lab).queryByRole('link', { name: 'Review changes' })).toBeNull();
    expect(within(forge).getByText('Fork')).toBeDefined();
    expect(within(forge).getByText('No runs')).toBeDefined();
  });

  it('filters by text and by the fixed filters, and keeps both in the address', async () => {
    fakeServer({ '/api/v1/repos': { repos: ROWS } });
    page();
    await screen.findByRole('table');
    await userEvent.type(
      screen.getByRole('searchbox', { name: 'Filter by name or language' }),
      'rowan',
    );
    expect(shown()).toEqual([
      'rowan-vale/tinycron',
      'rowan-vale/homelab',
      'rowan-vale/pixel-forge',
    ]);
    expect(screen.getByText('3 of 4 repositories')).toBeDefined();

    await userEvent.click(screen.getByRole('button', { name: /^Unsaved work/ }));
    expect(shown()).toEqual(['rowan-vale/homelab']);
    expect(screen.getByRole('button', { name: /^Unsaved work/ }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(address()).toBe('/repos?q=rowan&dirty=1');
  });

  it('keeps every letter typed in a hurry, and follows the address again once the field is left', async () => {
    fakeServer({ '/api/v1/repos': { repos: ROWS } });
    page();
    await screen.findByRole('table');
    const field = screen.getByRole<HTMLInputElement>('searchbox', {
      name: 'Filter by name or language',
    });
    // No pause between the keys: the address is behind the field, and the field must not wait for it.
    const hurried = userEvent.setup({ delay: null });
    await hurried.type(field, 'tinycron');
    expect(field.value).toBe('tinycron');
    expect(shown()).toEqual(['rowan-vale/tinycron']);
    await waitFor(() => {
      expect(address()).toBe('/repos?q=tinycron');
    });

    // The field has lost the keyboard: what the address says is what it shows.
    await hurried.click(screen.getByRole('link', { name: 'A filter from elsewhere' }));
    await waitFor(() => {
      expect(field.value).toBe('forge');
    });
    expect(shown()).toEqual(['rowan-vale/pixel-forge']);
  });

  it('starts from the address', async () => {
    fakeServer({ '/api/v1/repos': { repos: ROWS } });
    page('/repos?ci=1');
    await screen.findByRole('table');
    expect(shown()).toEqual(['rowan-vale/tinycron']);
  });

  it('orders by a column, says so to a screen reader, and returns to the default order', async () => {
    fakeServer({ '/api/v1/repos': { repos: ROWS } });
    page();
    await screen.findByRole('table');
    const health = screen.getByRole('button', { name: 'Health' });
    await userEvent.click(health);
    expect(shown()[0]).toBe('rowan-vale/tinycron');
    expect(screen.getByRole('columnheader', { name: 'Health' }).getAttribute('aria-sort')).toBe(
      'ascending',
    );
    expect(address()).toBe('/repos?sort=health');

    await userEvent.click(health);
    expect(shown()[0]).toBe('rowan-vale/pixel-forge');
    await userEvent.click(health);
    expect(shown()).toEqual(ROWS.map((row) => row.id));
    expect(address()).toBe('/repos');
  });

  it('offers to clear a filter that matches nothing', async () => {
    fakeServer({ '/api/v1/repos': { repos: ROWS } });
    page('/repos?q=zzz&private=1');
    await userEvent.click(await screen.findByRole('button', { name: 'Clear the filter' }));
    expect(shown()).toHaveLength(4);
  });

  it('moves through the rows with J and K, opens one with Enter, and reaches the filter with a slash', async () => {
    fakeServer({ '/api/v1/repos': { repos: ROWS } });
    page();
    await screen.findByRole('table');
    fireEvent.keyDown(document.body, { key: 'j' });
    fireEvent.keyDown(document.body, { key: 'j' });
    fireEvent.keyDown(document.body, { key: 'k' });
    expect(document.querySelector('[data-selected="true"]')?.getAttribute('data-repo')).toBe(
      'tidewater/harbor-web',
    );

    fireEvent.keyDown(document.body, { key: '/' });
    expect(document.activeElement).toBe(screen.getByRole('searchbox'));
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Escape' });

    fireEvent.keyDown(document.body, { key: 'Enter' });
    expect(await screen.findByRole('heading', { name: 'One repository' })).toBeDefined();
    expect(address()).toBe('/repos/tidewater/harbor-web');
  });

  it('says why it is empty before the first sync, and when the server is gone', async () => {
    fakeServer({ '/api/v1/repos': { repos: [] } });
    const first = page();
    expect(await screen.findByText(/No repositories yet\./)).toBeDefined();
    first.unmount();

    fakeServer({});
    page();
    expect(screen.getByLabelText('Loading the repositories')).toBeDefined();
    await waitFor(() => {
      expect(screen.getByText(/repo-pulse is not answering/)).toBeDefined();
    });
  });
});

describe('repoPath', () => {
  it('keeps the slashes of an id and escapes the rest', () => {
    expect(repoPath('tidewater/harbor-web')).toBe('/repos/tidewater/harbor-web');
    expect(repoPath('local:/home/rowan/my code')).toBe('/repos/local%3A/home/rowan/my%20code');
  });
});
