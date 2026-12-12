// @vitest-environment jsdom
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { shortDay } from '../stats/logic';
import { fakeServer, renderPage, screen, within } from '../test/render';
import { AgentsPage } from './agents';
import { agents, NOW, session } from './agents.test-support';
import { INSTALL_HOOKS, SHOWN_SESSIONS } from './sessions';

// The weeks of the fixture, as the machine that runs the tests writes a day.
const [FEB_23, MAR_2, MAR_9] = ['2026-02-23', '2026-03-02', '2026-03-09'].map(shortDay);
const server = (data: unknown) => fakeServer({ '/api/v1/agents': data });
const region = (name: string) => screen.findByRole('region', { name });
const tips = (within_: HTMLElement) =>
  [...within_.querySelectorAll('[data-tip]')].map((mark) => mark.getAttribute('data-tip'));
const table = async (chart: HTMLElement) => {
  await userEvent.click(within(chart).getByRole('button', { name: 'Show as table' }));
  return within(chart)
    .getAllByRole('row')
    .map((row) => [...row.children].map((cell) => cell.textContent));
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the Agents view', () => {
  it('puts the session that waits for the user first, with what to do about it', async () => {
    server(agents());
    renderPage(<AgentsPage />);
    const waiting = await region('Waiting for you');
    expect(
      screen.getAllByRole('region').map((entry) => entry.getAttribute('aria-labelledby')),
    ).toEqual([
      'lane-waiting',
      'lane-working',
      'sessions-recent',
      'chart-agent-timeline',
      'chart-agent-hours',
      'chart-agent-commits',
    ]);
    expect(within(waiting).getByText('An agent stopped to ask')).toBeDefined();
    expect(within(waiting).getByRole('heading', { name: 'Waiting in harbor-api' })).toBeDefined();
    expect(within(waiting).getByText('feat/idempotency-keys')).toBeDefined();
    expect(
      within(waiting).getByText(
        'Stopped to ask for a permission or an answer 5 minutes ago. 1 h 10 min active · 3 prompts · 120 tool calls.',
      ),
    ).toBeDefined();
    expect(within(waiting).getByText('It does nothing until you answer.')).toBeDefined();
    expect(within(waiting).getByRole('link', { name: 'Open in editor' }).getAttribute('href')).toBe(
      'vscode://file//home/rowan/code/harbor-api',
    );
    expect(within(waiting).getByRole('link', { name: 'harbor-api' }).getAttribute('href')).toBe(
      '/repos/tidewater/harbor-api',
    );
  });

  it('copies the command that resumes a session', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    server(agents());
    renderPage(<AgentsPage />);
    const waiting = await region('Waiting for you');
    await userEvent.click(within(waiting).getByRole('button', { name: 'Copy resume command' }));
    expect(writeText).toHaveBeenCalledWith('claude --resume asking');
  });

  it('shows the sessions at work, and for how long', async () => {
    server(agents());
    renderPage(<AgentsPage />);
    const working = await region('Working');
    expect(within(working).getByText('1 agent at work right now')).toBeDefined();
    expect(within(working).getByText('notes-engine')).toBeDefined();
    expect(within(working).getByText('for 58 minutes')).toBeDefined();
    expect(within(working).getByText(/· 2 commits$/)).toBeDefined();
  });

  it('shows a title only where the session has one', async () => {
    const titled = agents();
    titled.sessions = titled.sessions.map((entry) => ({
      ...entry,
      title: entry.id === 'finished' ? null : `Title of ${entry.id}`,
    }));
    server(titled);
    renderPage(<AgentsPage />);
    const waiting = await region('Waiting for you');
    expect(within(waiting).getByRole('heading', { name: 'Title of asking' })).toBeDefined();
    expect(within(await region('Working')).getByText('Title of busy')).toBeDefined();
    const earlier = await region('Earlier this week');
    expect(within(earlier).getByText('Title of broken')).toBeDefined();
    expect(within(earlier).queryByText('Title of finished')).toBeNull();
  });

  it('says so when nothing waits and nothing works, and offers the command for the hooks', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const calm = agents();
    calm.sessions = calm.sessions.filter((entry) => entry.state === 'done');
    server(calm);
    renderPage(<AgentsPage />);
    const waiting = await region('Waiting for you');
    expect(within(waiting).getByText('No agent is waiting for you')).toBeDefined();
    await userEvent.click(
      within(waiting).getByRole('button', { name: 'Copy the command that installs the hooks' }),
    );
    expect(writeText).toHaveBeenCalledWith(INSTALL_HOOKS);
    expect(
      within(await region('Working')).getByText('No agent is at work right now'),
    ).toBeDefined();
  });

  it('lists the rest with its state in a word, and opens a session to what it did', async () => {
    server(agents());
    renderPage(<AgentsPage />);
    const earlier = await region('Earlier this week');
    expect(within(earlier).getByText('1 done, 1 failed, 1 unknown')).toBeDefined();
    const rows = within(earlier).getAllByRole('listitem');
    expect(rows.map((row) => within(row).getByText(/^(Done|Failed|Unknown)$/).textContent)).toEqual(
      ['Done', 'Failed', 'Unknown'],
    );
    // A folder that is no repository has a name and no page to go to.
    expect(within(earlier).queryByRole('link', { name: 'scratch' })).toBeNull();

    const open = within(earlier).getByRole('button', {
      name: 'Show what the session in harbor-api did',
    });
    expect(open.getAttribute('aria-expanded')).toBe('false');
    await userEvent.click(open);
    expect(open.getAttribute('aria-expanded')).toBe('true');
    const [first, , last] = rows;
    if (first === undefined || last === undefined) throw new Error('rows are missing');
    expect(within(first).getByText('It finished what it was asked.')).toBeDefined();
    expect(within(first).getByText('/home/rowan/code/harbor-api')).toBeDefined();
    expect(within(first).getByText('1.3M in, 48k out')).toBeDefined();
    expect(within(first).getByText('Ran git commit 2 times')).toBeDefined();
    expect(within(first).getByText(/^Tools it called most, of 120 calls in all$/)).toBeDefined();
    expect(
      within(first)
        .getAllByRole('listitem')
        .map((tool) => tool.textContent),
    ).toEqual(['Read60', 'Edit30', 'Bash20']);
    expect(within(first).getByRole('button', { name: 'Copy resume command' })).toBeDefined();
    await userEvent.click(
      within(first).getByRole('button', { name: 'Hide what the session in harbor-api did' }),
    );
    expect(within(first).queryByText('It finished what it was asked.')).toBeNull();

    // A session nothing is known about says so, and offers only what works without a folder.
    await userEvent.click(
      within(earlier).getByRole('button', { name: 'Show what the session in scratch did' }),
    );
    expect(within(last).getByText(/the transcript alone cannot tell which/)).toBeDefined();
    expect(within(last).getByText('Not known')).toBeDefined();
    expect(within(last).queryByText('Tokens')).toBeNull();
    expect(within(last).queryByRole('link', { name: 'Open in editor' })).toBeNull();
  });

  it('keeps a long list short until asked for all of it', async () => {
    const many = agents();
    many.sessions = Array.from({ length: SHOWN_SESSIONS + 3 }, (_, index) =>
      session({ id: `s${String(index)}`, commits: index === 0 ? 1 : 0 }),
    );
    server(many);
    renderPage(<AgentsPage />);
    const earlier = await region('Earlier this week');
    expect(within(earlier).getAllByRole('listitem')).toHaveLength(SHOWN_SESSIONS);
    expect(within(earlier).getByText(/· 1 commit$/)).toBeDefined();
    await userEvent.click(within(earlier).getByRole('button', { name: 'Show all 9 sessions' }));
    expect(within(earlier).getAllByRole('listitem')).toHaveLength(SHOWN_SESSIONS + 3);
    await userEvent.click(within(earlier).getByRole('button', { name: 'Show fewer' }));
    expect(within(earlier).getAllByRole('listitem')).toHaveLength(SHOWN_SESSIONS);
  });

  it('draws when agents were at work, a row for each repository', async () => {
    server(agents());
    renderPage(<AgentsPage />);
    const timeline = await region('When were agents at work?');
    expect(
      within(timeline).getByText(
        '4 hours in 2 repositories over the last seven days, most of them in harbor-api.',
      ),
    ).toBeDefined();
    expect(tips(timeline)).toHaveLength(3);
    expect(tips(timeline)[1]).toMatch(/^harbor-api: Fri .* to .*, 1 h$/);
    expect(within(timeline).getByRole('link', { name: 'harbor-api' })).toBeDefined();
    expect(within(timeline).queryByRole('link', { name: 'scratch' })).toBeNull();
    expect(await table(timeline)).toEqual([
      ['Repository', 'Sessions', 'Hours'],
      ['harbor-api', '2', '3.5'],
      ['scratch', '1', '0.5'],
    ]);
  });

  it('draws the hours of each week, and the same as a table', async () => {
    server(agents());
    renderPage(<AgentsPage />);
    const hours = await region('How many hours did agents work?');
    expect(
      within(hours).getByText(
        '12 hours this week, 16.5 in twelve weeks. Pauses of more than a few minutes are left out.',
      ),
    ).toBeDefined();
    expect(tips(hours)).toEqual([
      `4.5 hours in 3 sessions, week of ${FEB_23}`,
      `0 hours in 0 sessions, week of ${MAR_2}`,
      `12 hours in 7 sessions, week of ${MAR_9}`,
    ]);
    expect(await table(hours)).toEqual([
      ['Week of', 'Hours', 'Sessions'],
      [FEB_23, '4.5', '3'],
      [MAR_2, '0', '0'],
      [MAR_9, '12', '7'],
    ]);
  });

  it('splits the commits into likely agent-made and other, and calls it an estimate', async () => {
    server(agents());
    renderPage(<AgentsPage />);
    const commits = await region('How much of my work did agents commit?');
    expect(
      within(commits).getByText(
        'About 50%: 15 of 30 commits in twelve weeks were likely made by an agent. An estimate, from when sessions were active in the same repository.',
      ),
    ).toBeDefined();
    expect(within(commits).getByText('Likely agent-made')).toBeDefined();
    expect(within(commits).getByText('Other')).toBeDefined();
    expect(tips(commits)).toEqual([
      `6 likely agent-made, 10 other, week of ${FEB_23}`,
      `0 likely agent-made, 0 other, week of ${MAR_2}`,
      `9 likely agent-made, 5 other, week of ${MAR_9}`,
    ]);
    expect(commits.querySelectorAll('.bg-series-1')).toHaveLength(3);
    expect(commits.querySelectorAll('.bg-series-other')).toHaveLength(3);
    expect(await table(commits)).toEqual([
      ['Week of', 'Likely agent-made', 'Other'],
      [FEB_23, '6', '10'],
      [MAR_2, '0', '0'],
      [MAR_9, '9', '5'],
    ]);
  });

  it('says so in words when there are no hours and no commits to draw', async () => {
    const quiet = agents();
    quiet.weeks = quiet.weeks.map((week) => ({
      ...week,
      hours: 0,
      agentCommits: 0,
      otherCommits: 0,
    }));
    quiet.timeline.rows = [];
    server(quiet);
    renderPage(<AgentsPage />);
    expect(
      within(await region('When were agents at work?')).getByText(
        'No agent was at work in the last seven days.',
      ),
    ).toBeDefined();
    expect(
      within(await region('How many hours did agents work?')).getByText(
        'No agent was at work in the last twelve weeks.',
      ),
    ).toBeDefined();
    expect(
      within(await region('How much of my work did agents commit?')).getByText(
        'No commit of yours in the last twelve weeks.',
      ),
    ).toBeDefined();
  });

  it('warns about session files in a format it does not recognise', async () => {
    server(agents({ unrecognised: 2 }));
    renderPage(<AgentsPage />);
    expect((await screen.findByRole('status')).textContent).toBe(
      '2 session files are in a format this version of repo-pulse does not recognise, and are left out. Claude Code may have changed how it writes them.',
    );
  });

  it('says what would fill the page when there is no session at all, or reading is off', async () => {
    const none = agents({ sessions: [] });
    none.weeks = none.weeks.map((week) => ({ ...week, hours: 0 }));
    server(none);
    const { unmount } = renderPage(<AgentsPage />);
    expect(await screen.findByText('No agent session found.')).toBeDefined();
    expect(screen.getByText('claude.dir')).toBeDefined();
    expect(screen.queryByRole('region')).toBeNull();
    unmount();

    server(agents({ enabled: false }));
    renderPage(<AgentsPage />);
    expect(await screen.findByText('Reading agent sessions is turned off.')).toBeDefined();
    expect(screen.getByText('claude.enabled = true')).toBeDefined();
  });

  it('holds the place while it loads, and says so when the server is gone', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => undefined)),
    );
    const { unmount } = renderPage(<AgentsPage />);
    expect(screen.getByLabelText('Loading the agents')).toBeDefined();
    unmount();

    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    );
    renderPage(<AgentsPage />);
    expect(
      await screen.findByText(/repo-pulse is not answering/, undefined, { timeout: 5000 }),
    ).toBeDefined();
  });
});
