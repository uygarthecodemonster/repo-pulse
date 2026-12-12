// @vitest-environment jsdom
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeServer, fireEvent, renderPage, screen, within } from '../test/render';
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
    ).toEqual([
      'chart-year',
      'chart-repos',
      'chart-lines',
      'chart-weeks',
      'chart-hours',
      'chart-languages',
      'chart-cycle',
      'chart-review',
      'chart-stars',
    ]);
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

  it('repeats one small chart per repository, against one scale', async () => {
    server(stats());
    renderPage(<StatsPage />);
    const repos = await chart('Where did my commits go?');
    expect(
      within(repos).getByText('30 commits in twelve weeks, most of them in harbor-web.'),
    ).toBeDefined();
    expect(
      within(repos)
        .getAllByRole('listitem')
        .map((row) => row.textContent),
    ).toEqual(['harbor-web23', 'tinycron5', 'Everything else2']);
    expect(tips(repos)[2]).toMatch(/^harbor-web, week of .*: 18 commits$/);
    const bars = [...repos.querySelectorAll<HTMLElement>('[data-tip] > div')].map((bar) =>
      Math.round(parseFloat(bar.style.height)),
    );
    // 18 is the busiest week of any repository, so it is the full height; an empty week has no bar.
    expect(bars.slice(0, 3)).toEqual([28, 0, 100]);

    const rows = await table(repos);
    expect(rows[1]).toEqual(['harbor-web', '5', '0', '18', '23']);
  });

  it('draws lines added above a zero line and removed below it', async () => {
    server(stats());
    renderPage(<StatsPage />);
    const lines = await chart('How much code did I add and remove?');
    expect(within(lines).getByText('+6,917 and −2,084 lines in twelve weeks.')).toBeDefined();
    expect(tips(lines)).toHaveLength(6);
    expect(tips(lines)[2]).toMatch(/^\+4,491 lines, week of /);
    expect(tips(lines)[5]).toMatch(/^−1,397 lines, week of /);
    expect(within(lines).getByText('+4.5k')).toBeDefined();
    expect(within(lines).getByText('−1.4k')).toBeDefined();
    expect((await table(lines))[1]?.slice(1)).toEqual(['+2,426', '−687']);
  });

  it('shows active weeks as history, with the longest run and no running count', async () => {
    server(stats());
    renderPage(<StatsPage />);
    const weeks = await chart('How many weeks was I active?');
    expect(within(weeks).getByText(/^The longest run was 1 week, from /)).toBeDefined();
    expect(within(weeks).getByText('of 3 weeks had a commit')).toBeDefined();
    expect(tips(weeks).map((tip) => tip?.split(': ')[1])).toEqual([
      'active',
      'no commits',
      'active',
    ]);
    expect(weeks.textContent).not.toMatch(/streak/i);
  });

  it('says when the commits are made, which languages they are in, and how long merging and reviews take', async () => {
    server(stats());
    renderPage(<StatsPage />);
    const hours = await chart('When do I commit?');
    expect(
      within(hours).getByText("Most often between 09:00 and 12:00: 88% of the year's commits."),
    ).toBeDefined();
    expect(tips(hours)).toHaveLength(24);
    expect(tips(hours)[23]).toBe('23:00 to 00:00: 0 commits');

    const languages = await chart('Which languages do I work in?');
    expect(
      within(languages).getByText("Mostly TypeScript: 75% of the year's commits."),
    ).toBeDefined();
    expect(tips(languages)[0]).toBe('TypeScript: 60 commits in 4 repositories');

    const cycle = await chart('How long do my pull requests take to merge?');
    expect(
      within(cycle).getByText('Typically 18 hours from opened to merged, over 3 pull requests.'),
    ).toBeDefined();
    expect(tips(cycle)[0]).toMatch(/^1 day 15 hours, 2 pull requests, week of /);
    expect(tips(cycle)[1]).toMatch(/^Nothing merged, week of /);
    expect((await table(cycle))[2]?.slice(1)).toEqual(['None', '0']);

    const review = await chart('How long do others wait for my review?');
    expect(within(review).getByText('3 hours')).toBeDefined();
    expect(within(review).queryByRole('button')).toBeNull();

    const stars = await chart('Which repositories have stars?');
    expect(within(stars).getByText('2,280 stars across 2 public repositories.')).toBeDefined();
    expect(tips(stars)[1]).toBe('rowan-vale/tinycron: 96 stars, 1 fork');
  });

  it('shows a value where the pointer is', async () => {
    server(stats());
    renderPage(<StatsPage />);
    const hours = await chart('When do I commit?');
    const [mark] = hours.querySelectorAll('[data-tip^="09:00"]');
    if (mark === undefined) throw new Error('No mark for 09:00');
    fireEvent.pointerMove(mark, { clientX: 10, clientY: 10 });
    expect(within(hours).getByRole('tooltip').textContent).toBe('09:00 to 10:00: 10 commits');
  });

  it('says why a chart is empty instead of drawing an empty one', async () => {
    const data = emptyStats();
    data.heatmap.total = 1;
    server(data);
    renderPage(<StatsPage />);
    expect(await screen.findByText('No commit of yours in the last twelve weeks.')).toBeDefined();
    expect(screen.getByText('No line of yours changed in the last twelve weeks.')).toBeDefined();
    expect(screen.getByText('No week with a commit in the last year yet.')).toBeDefined();
    expect(screen.getAllByText('No commit of yours in the last year yet.')).toHaveLength(2);
    expect(
      screen.getByText('No pull request of yours was merged in the last twelve weeks.'),
    ).toBeDefined();
    expect(screen.getByText('No review of yours has been read yet.')).toBeDefined();
    expect(screen.getByText('None of your public repositories has a star yet.')).toBeDefined();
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
