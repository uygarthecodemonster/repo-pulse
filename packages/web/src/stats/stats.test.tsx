// @vitest-environment jsdom
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeServer, renderPage, screen, within } from '../test/render';
import { StatsPage } from './stats';
import { emptyStats, stats } from './stats.test-support';

const STATUS = { state: 'idle', lastSyncAt: '2026-03-12T14:57:00.000Z' };
const server = (data: unknown, status: unknown = STATUS) =>
  fakeServer({ '/api/v1/stats': data, '/api/v1/status': status });
const chart = (question: string) => screen.findByRole('region', { name: question });
const tips = (region: HTMLElement) =>
  [...region.querySelectorAll('[data-tip]')].map((mark) => mark.getAttribute('data-tip'));
const table = async (region: HTMLElement) => {
  await userEvent.click(within(region).getByRole('button', { name: 'Show as table' }));
  return within(region)
    .getAllByRole('row')
    .map((row) => [...row.children].map((cell) => cell.textContent));
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 2, 12, 15, 0) });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the statistics page', () => {
  it('puts each chart under the question it answers, the year first', async () => {
    server(stats());
    renderPage(<StatsPage />);
    await chart('What did I build this year?');
    expect(
      screen.getAllByRole('region').map((region) => region.getAttribute('aria-labelledby')),
    ).toEqual(['chart-year']);
  });

  it('draws the year as a cell per day, and says in words what it shows', async () => {
    server(stats());
    renderPage(<StatsPage />);
    const year = await chart('What did I build this year?');
    expect(within(year).getByText(/^30 commits on 10 days since /)).toBeDefined();
    const cells = year.querySelectorAll('svg[role="img"] rect');
    expect(cells).toHaveLength(21);
    expect(year.querySelectorAll('svg[role="img"] rect.fill-inset')).toHaveLength(11);
    expect(tips(year)[0]).toMatch(/^1 commit on .*2026/);
    expect(tips(year)[5]).toMatch(/^No commits on /);
    expect(within(year).getByText('Busiest day')).toBeDefined();
    expect(within(year).getByText('5 commits')).toBeDefined();
    expect(within(year).getByText('of 21')).toBeDefined();

    const rows = await table(year);
    expect(rows[0]).toEqual(['Month', 'Commits', 'Days with commits']);
    expect(rows.slice(1).map((row) => row.slice(1))).toEqual([
      ['15', '5'],
      ['15', '5'],
    ]);
  });

  it('shows only the last months of the year on a phone', async () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    server(stats());
    renderPage(<StatsPage />);
    const year = await chart('What did I build this year?');
    expect(within(year).getByText('Days with commits, shown here')).toBeDefined();
    expect(within(year).getByRole('img', { name: /of the last 3 weeks/ })).toBeDefined();
  });
});

describe('the statistics page without its numbers', () => {
  it('shows the shape of the page while the first answer is on its way', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => undefined)),
    );
    renderPage(<StatsPage />);
    expect(screen.getByLabelText('Loading the statistics').getAttribute('aria-busy')).toBe('true');
  });

  it('says that the year is still being read during the first sync', async () => {
    server(emptyStats(), { state: 'syncing', lastSyncAt: null });
    renderPage(<StatsPage />);
    expect(await screen.findByText(/^The first sync is running\./)).toBeDefined();
  });

  it('says so when a year has no commit, and when the server is gone', async () => {
    server(emptyStats());
    const first = renderPage(<StatsPage />);
    expect(await screen.findByText(/^No commit of yours was found in the last year/)).toBeDefined();
    first.unmount();

    fakeServer({});
    renderPage(<StatsPage />);
    expect(await screen.findByText(/repo-pulse is not answering/)).toBeDefined();
  });
});
