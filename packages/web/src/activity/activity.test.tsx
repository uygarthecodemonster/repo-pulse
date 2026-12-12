// @vitest-environment jsdom
import type { FeedEntry } from '@repo-pulse/shared';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DATA } from '../lib/queries';
import { repoRow } from '../repos/repos.test-support';
import { act, fakeServer, fireEvent, renderPage, screen, waitFor, within } from '../test/render';
import { ActivityPage } from './activity';
import { feedEntry } from './activity.test-support';

const NOW = new Date(2026, 2, 12, 15, 0);
const at = (day: number, hour: number) => new Date(2026, 2, day, hour).toISOString();

const ENTRIES: FeedEntry[] = [
  feedEntry('review', {
    id: 'review',
    actor: 'yuki-tan',
    repo: 'tidewater/design-tokens',
    number: 77,
    title: 'Tighten the token contrast tests',
    detail: 'Approved',
    at: at(12, 13),
  }),
  feedEntry('ci', {
    id: 'ci',
    title: 'CI on main',
    detail: 'Failed',
    repo: 'rowan-vale/tinycron',
    at: at(12, 9),
  }),
  feedEntry('push', { id: 'push', title: 'feat/sync-engine', detail: '3 commits', at: at(11, 18) }),
  feedEntry('pr-merged', {
    id: 'merged',
    number: 905,
    title: 'Paginate the audit log endpoint',
    at: at(9, 10),
  }),
];
const REPOS = { repos: [repoRow('tidewater/harbor-api'), repoRow('rowan-vale/tinycron')] };

function Address() {
  const location = useLocation();
  return <p data-testid="address">{location.pathname + location.search}</p>;
}
const page = (at = '/activity') =>
  renderPage(
    <>
      <ActivityPage />
      <Address />
    </>,
    { at },
  );
const rows = () =>
  screen.getAllByRole('listitem').map((row) => row.textContent.replace(/\s+/g, ' '));

const scrollTo = vi.fn();

beforeEach(() => {
  scrollTo.mockClear();
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  Object.defineProperty(window, 'scrollY', { value: 0, writable: true });
  window.scrollTo = scrollTo;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the activity feed', () => {
  it('groups what happened by day, newest first, each as a sentence', async () => {
    fakeServer({ '/api/v1/activity': { entries: ENTRIES }, '/api/v1/repos': REPOS });
    page();
    const today = await screen.findByRole('region', { name: /^Today/ });
    expect(within(today).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByRole('region', { name: /^Yesterday/ })).toBeDefined();
    expect(screen.getAllByRole('region')).toHaveLength(3);

    expect(rows()[0]).toContain('yuki-tan reviewed #77 Tighten the token contrast tests');
    expect(rows()[0]).toContain('Approved');
    expect(rows()[1]).toContain('rowan-vale ran CI on main');
    expect(rows()[1]).toContain('Failed');
    expect(rows()[2]).toContain('rowan-vale pushed to feat/sync-engine');
    expect(screen.getByText('4 entries, newest first')).toBeDefined();
  });

  it('links each entry to where it happened, and its repository to its page', async () => {
    fakeServer({ '/api/v1/activity': { entries: ENTRIES }, '/api/v1/repos': REPOS });
    page();
    const link = await screen.findByRole('link', { name: '#905 Paginate the audit log endpoint' });
    expect(link.getAttribute('href')).toBe('https://github.com/tidewater/harbor-api/pull/905');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(screen.getByRole('link', { name: 'design-tokens' }).getAttribute('href')).toBe(
      '/repos/tidewater/design-tokens',
    );
  });

  it('asks the server for what the filters say, and keeps them in the address', async () => {
    const calls = fakeServer({ '/api/v1/activity': { entries: ENTRIES }, '/api/v1/repos': REPOS });
    page();
    await screen.findByRole('region', { name: /^Today/ });

    await userEvent.click(screen.getByRole('button', { name: 'Reviews' }));
    await userEvent.click(screen.getByRole('button', { name: 'Involves me' }));
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'Repository' }),
      'rowan-vale/tinycron',
    );

    expect(screen.getByTestId('address').textContent).toBe(
      '/activity?repo=rowan-vale%2Ftinycron&type=reviews&me=1',
    );
    await waitFor(() => {
      expect(calls.map((call) => call.url)).toContain(
        '/api/v1/activity?repo=rowan-vale%2Ftinycron&kind=review&me=1&limit=300',
      );
    });
    expect(screen.getByRole('button', { name: 'Reviews' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    // Every row is in the one repository now, so its name is not repeated on each.
    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'design-tokens' })).toBeNull();
    });
  });

  it('starts from the address', async () => {
    const calls = fakeServer({ '/api/v1/activity': { entries: [] }, '/api/v1/repos': REPOS });
    page('/activity?type=pushes,ci&me=1');
    expect(await screen.findByText('Nothing in the feed matches this filter.')).toBeDefined();
    expect(calls.map((call) => call.url)).toContain(
      '/api/v1/activity?kind=push%2Cci&me=1&limit=300',
    );

    await userEvent.click(screen.getByRole('button', { name: 'Clear the filter' }));
    expect(screen.getByTestId('address').textContent).toBe('/activity');
  });

  it('says what will appear when nothing has happened yet, and when the server is gone', async () => {
    fakeServer({ '/api/v1/activity': { entries: [] }, '/api/v1/repos': REPOS });
    const first = page();
    expect(await screen.findByText(/Nothing has happened yet\./)).toBeDefined();
    first.unmount();

    fakeServer({});
    page();
    expect(screen.getByLabelText('Loading the activity')).toBeDefined();
    await waitFor(() => {
      expect(screen.getByText(/repo-pulse is not answering/)).toBeDefined();
    });
  });
});

describe('entries that arrive while the page is open', () => {
  const later = feedEntry('release', { id: 'release', title: 'v1.8.0', at: at(12, 14) });

  it('are shown at once, tinted, to a reader at the top of the page', async () => {
    let entries = ENTRIES;
    fakeServer({ '/api/v1/activity': () => ({ entries }), '/api/v1/repos': REPOS });
    const { client } = page();
    await screen.findByRole('region', { name: /^Today/ });
    expect(document.querySelector('.fresh')).toBeNull();

    entries = [later, ...ENTRIES];
    await act(() => client.invalidateQueries({ queryKey: DATA }));
    await waitFor(() => {
      expect(rows()[0]).toContain('rowan-vale released v1.8.0');
    });
    expect(document.querySelectorAll('.fresh')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /new$/ })).toBeNull();
  });

  it('wait behind a count for a reader who is further down, and never move the list', async () => {
    let entries = ENTRIES;
    fakeServer({ '/api/v1/activity': () => ({ entries }), '/api/v1/repos': REPOS });
    const { client } = page();
    await screen.findByRole('region', { name: /^Today/ });

    window.scrollY = 600;
    fireEvent.scroll(window);
    entries = [later, ...ENTRIES];
    await act(() => client.invalidateQueries({ queryKey: DATA }));

    const more = await screen.findByRole('button', { name: '1 new' });
    expect(rows()).toHaveLength(4);
    expect(rows()[0]).toContain('yuki-tan reviewed');

    await userEvent.click(more);
    expect(rows()[0]).toContain('rowan-vale released v1.8.0');
    expect(scrollTo).toHaveBeenCalledWith({ top: 0 });
    expect(screen.queryByRole('button', { name: '1 new' })).toBeNull();
  });
});
