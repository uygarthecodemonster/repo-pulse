// @vitest-environment jsdom
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stats } from '../stats/stats.test-support';
import { fakeServer, renderPage, screen, within } from '../test/render';
import { rangeWords } from './logic';
import { ReviewPage } from './review';
import { doneItem, review } from './review.test-support';

const NOW = new Date(2026, 2, 12, 15, 0);
// Some languages put thin spaces around the dash of a span. Testing Library turns those into plain
// spaces in the page's text, but not in the text searched for.
const span = (week: string, ends: string) => rangeWords(week, ends).replace(/\s+/g, ' ');
const server = (routes: Record<string, unknown>) =>
  fakeServer({ '/api/v1/stats': stats(), ...routes });
const page = (at = '/review') =>
  renderPage(
    <Routes>
      <Route path="/review" element={<ReviewPage />} />
    </Routes>,
    { at },
  );
const region = (name: string | RegExp) => screen.findByRole('region', { name });
const rows = (list: HTMLElement) =>
  within(list)
    .getAllByRole('listitem')
    .map((row) => row.textContent.replace(/\s+/g, ' ').trim());

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the weekly review', () => {
  it('says which week it is and what was done in it, in one sentence', async () => {
    server({ '/api/v1/review': review() });
    page();
    expect(await screen.findByRole('heading', { level: 1, name: 'Weekly review' })).toBeDefined();
    expect(
      await screen.findByText(`This week so far, ${span('2026-03-09', '2026-03-15')}`),
    ).toBeDefined();
    expect(
      screen.getByText(
        '1 pull request merged, 1 review given, 1 problem cleared, 11 commits in 2 projects and 4.5 agent hours.',
      ),
    ).toBeDefined();
    // What is still open is one line under it, and leads to where it is listed.
    expect(
      screen
        .getByRole('link', { name: '2 things at risk and 1 stale to take into next week' })
        .getAttribute('href'),
    ).toBe('#lane-open');
  });

  it('draws the week as its picture, with what was finished counted', async () => {
    server({ '/api/v1/review': review() });
    page();
    const finished = await region('Finished this week');
    expect(within(finished).getByText('3')).toBeDefined();
    expect(within(finished).getByText('1 merged, 1 review, 1 cleared or released')).toBeDefined();
    expect(
      within(finished).getByRole('list', {
        name: 'Since Monday: 11 commits, 1 pull request merged, 1 review, 1 problem cleared.',
      }),
    ).toBeDefined();
  });

  it('counts a release in the key under the bricks as it does above them', async () => {
    const base = review();
    server({
      '/api/v1/review': review({
        totals: { ...base.totals, released: 1 },
        days: base.days.map((day, index) => (index === 3 ? { ...day, released: 1 } : day)),
        cleared: [...base.cleared, doneItem('v2', { kind: 'released', title: 'v2.0.0' })],
      }),
    });
    page();
    const finished = await region('Finished this week');
    expect(within(finished).getByText('1 merged, 1 review, 2 cleared or released')).toBeDefined();
    // The key under the bricks gives the same numbers, and a release is drawn round, not solid.
    expect(within(finished).getByText('1 merged')).toBeDefined();
    expect(within(finished).getByText('2 cleared or released')).toBeDefined();
    expect(
      within(finished).getByRole('list', {
        name: 'Since Monday: 11 commits, 1 pull request merged, 1 review, 1 problem cleared, 1 release.',
      }),
    ).toBeDefined();
    const bricks = within(finished).getByRole('list', { name: /^Since Monday/ });
    expect(bricks.querySelectorAll('rect.fill-ok[rx="5"]')).toHaveLength(2);
    expect(bricks.querySelectorAll('rect.fill-ok[rx="2"]')).toHaveLength(1);
  });

  it('puts the week beside the four before it, as a chart and as a table', async () => {
    server({ '/api/v1/review': review() });
    page();
    const chart = await region('How does this week sit beside my last four?');
    expect(
      within(chart)
        .getAllByRole('img')
        .map((picture) => picture.getAttribute('aria-label')),
    ).toEqual([
      'Commits: 11, against 10 a week before.',
      'Merged: 1, against 1 a week before.',
      'Agent hours: 4.5, against 2.8 a week before.',
    ]);
    expect(within(chart).getByText('Usually 10')).toBeDefined();
    // Five columns per measure, and only the last one is in the colour of the week.
    expect(chart.querySelectorAll('[data-tip]')).toHaveLength(15);
    expect(chart.querySelectorAll('.bg-series-1')).toHaveLength(3);
    await userEvent.click(within(chart).getByRole('button', { name: 'Show as table' }));
    expect(
      within(chart)
        .getAllByRole('row')
        .map((row) => [...row.children].map((cell) => cell.textContent))
        .at(-1)
        ?.slice(1),
    ).toEqual(['11', '1', '4.5']);
  });

  it('lists what was worked on, each project against the same scale', async () => {
    server({ '/api/v1/review': review() });
    page();
    const chart = await region('What did I work on?');
    expect(within(chart).getByText('3 projects, harbor-api the most.')).toBeDefined();
    expect(rows(chart)).toEqual([
      'harbor-api8 commits · 1 merged · 3.5 h of agents',
      'tinycron3 commits',
      'scratch1 h of agents',
    ]);
    expect(within(chart).getByRole('link', { name: 'harbor-api' }).getAttribute('href')).toBe(
      '/repos/tidewater/harbor-api',
    );
    // A folder that is no clone has no page to go to.
    expect(within(chart).queryByRole('link', { name: 'scratch' })).toBeNull();
    const bars = [...chart.querySelectorAll<HTMLElement>('li .bg-series-1')];
    expect(bars.map((bar) => bar.style.width)).toEqual(['100%', '37.5%', '0px']);
  });

  it('lists what was merged apart from what was reviewed and cleared', async () => {
    server({ '/api/v1/review': review() });
    page();
    const merged = await region(/^Merged 1$/);
    expect(within(merged).getByRole('link', { name: 'Title of 905' }).getAttribute('href')).toBe(
      'https://github.com/tidewater/harbor-api/pull/905',
    );
    const cleared = await region(/^Reviewed, cleared and released 2$/);
    expect(rows(cleared).map((row) => row.startsWith('Cache the tide tables'))).toEqual([
      true,
      false,
    ]);
    expect(within(cleared).getByText('Work pushed')).toBeDefined();
  });

  it('lists the missions Conductor finished on their own, and counts them as finished', async () => {
    const lint = doneItem('mission:m-1', {
      kind: 'mission',
      title: 'Lint rules',
      url: 'http://127.0.0.1:3000/missions/m-1/result',
    });
    const base = review();
    server({
      '/api/v1/review': review({
        totals: { ...base.totals, missions: 1 },
        missions: [lint],
        days: base.days.map((day, index) => (index === 1 ? { ...day, mission: 1 } : day)),
      }),
    });
    page();
    const missions = await region(/^Missions finished 1$/);
    expect(within(missions).getByRole('link', { name: 'Lint rules' }).getAttribute('href')).toBe(
      'http://127.0.0.1:3000/missions/m-1/result',
    );
    const finished = await region('Finished this week');
    expect(within(finished).getByText('4')).toBeDefined();
    expect(
      within(finished).getByText('1 merged, 1 mission, 1 review, 1 cleared or released'),
    ).toBeDefined();
    expect(
      screen.getByText(
        '1 pull request merged, 1 mission finished, 1 review given, 1 problem cleared, 11 commits in 2 projects and 4.5 agent hours.',
      ),
    ).toBeDefined();
  });

  it('has no list of missions in a week Conductor finished none', async () => {
    server({ '/api/v1/review': review() });
    page();
    await region('Finished this week');
    expect(screen.queryByRole('region', { name: /^Missions finished/ })).toBeNull();
  });

  it('compares a week of Conductor’s missions with the weeks before, and gives each project its own', async () => {
    const base = review();
    server({
      '/api/v1/review': review({
        totals: { ...base.totals, missions: 2 },
        previous: base.previous.map((week, index) =>
          index === 2 ? { ...week, missions: 2 } : week,
        ),
        projects: [
          ...base.projects,
          { repo: 'fernhill-labs/kiln', commits: 0, agentHours: 0, merged: 0, missions: 2 },
        ],
      }),
    });
    page();
    const chart = await region('How does this week sit beside my last four?');
    expect(
      within(chart)
        .getAllByRole('img')
        .map((picture) => picture.getAttribute('aria-label'))
        .at(-1),
    ).toBe('Missions: 2, against 0.5 a week before.');
    expect(chart.querySelectorAll('[data-tip]')).toHaveLength(20);
    await userEvent.click(within(chart).getByRole('button', { name: 'Show as table' }));
    const table = within(chart)
      .getAllByRole('row')
      .map((row) => [...row.children].map((cell) => cell.textContent));
    expect(table[0]).toEqual(['Week of', 'Commits', 'Merged', 'Agent hours', 'Missions']);
    expect(table.at(-1)?.slice(1)).toEqual(['11', '1', '4.5', '2']);

    const projects = await region('What did I work on?');
    expect(rows(projects).at(-1)).toBe('kiln2 missions');
    await userEvent.click(within(projects).getByRole('button', { name: 'Show as table' }));
    expect(
      within(projects)
        .getAllByRole('row')
        .map((row) => [...row.children].map((cell) => cell.textContent))
        .at(-1),
    ).toEqual(['kiln', '0', '0', '0', '2']);
  });

  it('lists what to take into next week, each with its next step', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    server({ '/api/v1/review': review() });
    page();
    const open = await region('To take into next week');
    expect(within(open).getByText('3')).toBeDefined();
    const risk = await region(/^At risk 2$/);
    expect(rows(risk)).toEqual([
      'Title of secretledger-lite for 8 daysCopy push command',
      'Title of unpushedledger-lite for 8 daysCopy push command',
    ]);
    const [copy] = within(risk).getAllByRole('button', { name: 'Copy push command' });
    if (copy === undefined) throw new Error('no button');
    await userEvent.click(copy);
    expect(writeText).toHaveBeenCalledWith('git push -u origin HEAD');
    const stale = await region(/^Stale 1$/);
    expect(
      within(stale).getByRole('link', { name: 'Open pull request' }).getAttribute('href'),
    ).toBe('https://github.com/rowan-vale/paper-trail/pull/7');
  });

  it('shows active weeks as history, from the statistics', async () => {
    server({ '/api/v1/review': review() });
    page();
    expect(await region('How many weeks was I active?')).toBeDefined();
  });

  it('says so when a week was quiet, without making it a failure', async () => {
    const quiet = review({
      totals: {
        week: '2026-03-09',
        commits: 0,
        merged: 0,
        agentHours: 0,
        reviewed: 0,
        cleared: 0,
        released: 0,
        missions: 0,
      },
      days: review().days.map((day) => ({
        ...day,
        commits: 0,
        merged: 0,
        reviewed: 0,
        resolved: 0,
      })),
      projects: [],
      merged: [],
      cleared: [],
      stale: [],
      atRisk: [],
    });
    server({ '/api/v1/review': quiet });
    page();
    expect(
      await screen.findByText('A quiet week: nothing was committed, merged or cleared.'),
    ).toBeDefined();
    expect(screen.getByText('A quiet week is a week of rest.')).toBeDefined();
    expect(
      screen.getByText('No pull request of yours has been merged yet this week.'),
    ).toBeDefined();
    expect(
      screen.getByText('Nothing is unpushed, uncommitted for long, failing or leaking.'),
    ).toBeDefined();
    expect(screen.getByText('Nothing has waited on you for more than a week.')).toBeDefined();
    expect(screen.queryByRole('link', { name: /to take into next week/ })).toBeNull();
  });
});

describe('the weeks of the review', () => {
  it('goes to the week before, and back, by links', async () => {
    server({
      '/api/v1/review': review(),
      '/api/v1/review?back=1': review({
        week: '2026-03-02',
        ends: '2026-03-08',
        weeksBack: 1,
        merged: [],
      }),
    });
    page();
    await region('Finished this week');
    const weeks = within(screen.getByRole('navigation', { name: 'Weeks' }));
    expect(weeks.queryByRole('link', { name: 'Later week' })).toBeNull();
    await userEvent.click(weeks.getByRole('link', { name: 'Earlier week' }));
    expect(await screen.findByText(`Last week, ${span('2026-03-02', '2026-03-08')}`)).toBeDefined();
    // A week that is over is "that week", and none of its days is today.
    const finished = await region('Finished that week');
    expect(within(finished).getByText('Built that week')).toBeDefined();
    expect(screen.getByText('No pull request of yours was merged that week.')).toBeDefined();
    expect(weeks.getByRole('link', { name: 'Later week' }).getAttribute('href')).toBe('/review');
  });

  it('goes no further back than four weeks, and takes a bad address for this week', async () => {
    server({
      '/api/v1/review': review(),
      '/api/v1/review?back=4': review({ week: '2026-02-09', ends: '2026-02-15', weeksBack: 4 }),
    });
    const far = page('/review?back=9');
    await screen.findByText(`4 weeks ago, ${span('2026-02-09', '2026-02-15')}`);
    const weeks = within(screen.getByRole('navigation', { name: 'Weeks' }));
    expect(weeks.queryByRole('link', { name: 'Earlier week' })).toBeNull();
    expect(weeks.getByRole('link', { name: 'Later week' }).getAttribute('href')).toBe(
      '/review?back=3',
    );
    far.unmount();
    page('/review?back=soon');
    expect(await region('Finished this week')).toBeDefined();
  });
});

describe('the weekly review without its data', () => {
  it('shows the shape of the page while the first answer is on its way', () => {
    vi.stubGlobal('fetch', () => new Promise(() => undefined));
    page();
    expect(screen.getByLabelText('Loading the review')).toBeDefined();
  });

  it('says so when the local server fails', async () => {
    fakeServer({});
    page();
    expect(await screen.findByText(/repo-pulse is not answering/)).toBeDefined();
  });
});
