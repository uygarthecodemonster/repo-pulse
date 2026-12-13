// @vitest-environment jsdom
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { shortDay } from '../stats/logic';
import { fakeServer, renderPage, screen, within } from '../test/render';
import { AgentsPage } from './agents';
import {
  agents,
  ago,
  CONDUCTOR,
  conductor,
  NOW,
  session,
  swarm,
  teamAgent,
  teamNeed,
} from './agents.test-support';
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

describe('Conductor’s teams on the Agents view', () => {
  const teams = (changes: Parameters<typeof agents>[0] = {}) =>
    agents({ swarms: [swarm()], conductor: conductor(), ...changes });

  it('puts a team that waits with the agents that wait, and the teams before the work of the user’s own', async () => {
    server(teams());
    renderPage(<AgentsPage />);
    const waiting = await region('Waiting for you');
    expect(
      screen.getAllByRole('region').map((entry) => entry.getAttribute('aria-labelledby')),
    ).toEqual([
      'lane-waiting',
      'swarms',
      'lane-working',
      'sessions-recent',
      'chart-agent-timeline',
      'chart-agent-hours',
      'chart-agent-commits',
    ]);
    expect(within(waiting).getByText('Agents and teams wait for you')).toBeDefined();
    const card = within(waiting).getByRole('heading', {
      name: '3 approvals waiting in Payments retry',
    }).parentElement;
    if (card === null) throw new Error('the card is missing');
    expect(
      within(card).getByText('Conductor last asked 4 minutes ago. It is answered in Conductor.'),
    ).toBeDefined();
    expect(within(card).getByText('The team waits until you answer.')).toBeDefined();
    expect(
      within(card)
        .getByRole('link', { name: 'Answer in Conductor for Payments retry' })
        .getAttribute('href'),
    ).toBe(`${CONDUCTOR}/attention/i-1`);
    expect(
      within(card).getByRole('link', { name: 'Show team of Payments retry' }).getAttribute('href'),
    ).toBe('#mission-m-1');
  });

  it('says when Conductor denies what a team asks if nobody answers', async () => {
    const one = swarm();
    if (one.waiting === null) throw new Error('the team does not wait');
    server(teams({ swarms: [{ ...one, waiting: { ...one.waiting, expiresAt: ago(-14) } }] }));
    renderPage(<AgentsPage />);
    const waiting = await region('Waiting for you');
    expect(within(waiting).getByText('Denied at 15:14 if unanswered.')).toBeDefined();
    expect(within(waiting).queryByText('The team waits until you answer.')).toBeNull();
  });

  it('lists a team whose lead waits on a review or a budget with what its need says', async () => {
    const lead = teamAgent('lead', { state: 'waiting', word: 'Waiting for you' });
    const docs = swarm({
      id: 'm-2',
      repo: 'fernhill-labs/docs-site',
      name: 'Docs pass',
      state: 'review',
      waiting: null,
      turn: teamNeed(),
      agents: [lead],
    });
    const held = swarm({
      id: 'm-3',
      repo: 'fernhill-labs/quillmark',
      name: 'Fixture cleanup',
      state: 'capped',
      waiting: null,
      turn: teamNeed({
        id: 'mission-capped:m-3',
        kind: 'mission-capped',
        repo: 'fernhill-labs/quillmark',
        title: 'Fixture cleanup is held at its budget',
        evidence: 'Spend $10.00 of $10.00.',
        risk: 'The team does nothing more until you raise its budget or stop it in Conductor.',
        since: ago(11),
        primary: { label: 'Open mission', method: 'link', target: `${CONDUCTOR}/missions/m-3` },
        more: [],
      }),
      agents: [lead],
    });
    server(teams({ sessions: [], swarms: [docs, swarm(), held] }));
    renderPage(<AgentsPage />);
    const waiting = await region('Waiting for you');
    expect(within(waiting).getByText('Teams wait for you')).toBeDefined();
    // Something asks to be answered now, so the count is red.
    expect(within(waiting).getByText('3').className).toContain('text-fail-fg');
    // What asks comes first, as it is the more urgent; then the rest, as Needs you has them.
    expect(
      within(waiting)
        .getAllByRole('heading', { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual([
      '3 approvals waiting in Payments retry',
      'Docs pass is ready to review',
      'Fixture cleanup is held at its budget',
    ]);

    const card = (title: string) => {
      const found = within(waiting).getByRole('heading', { name: title }).parentElement;
      if (found === null) throw new Error(`the card of ${title} is missing`);
      return found;
    };
    const review = card('Docs pass is ready to review');
    expect(within(review).getByText('Soon')).toBeDefined();
    expect(within(review).getByText('docs-site')).toBeDefined();
    expect(within(review).getByText('9 files changed, +340 −52, checks passed.')).toBeDefined();
    expect(
      within(review).getByText('Nothing of it is merged until you review it in Conductor.'),
    ).toBeDefined();
    expect(
      within(review)
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      ['Review result', `${CONDUCTOR}/missions/m-2/result`],
      ['Open mission', `${CONDUCTOR}/missions/m-2`],
      ['Show team', '#mission-m-2'],
    ]);
    expect(within(review).getByRole('link', { name: 'Review result for Docs pass' })).toBeDefined();

    const capped = card('Fixture cleanup is held at its budget');
    expect(within(capped).getByText('Spend $10.00 of $10.00.')).toBeDefined();
    expect(
      within(capped)
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      ['Open mission', `${CONDUCTOR}/missions/m-3`],
      ['Show team', '#mission-m-3'],
    ]);
    expect(
      within(capped).getByRole('link', { name: 'Open mission for Fixture cleanup' }),
    ).toBeDefined();
  });

  it('shows each team with how it stands, its budgets, and its agents as an outline', async () => {
    server(teams());
    renderPage(<AgentsPage />);
    const region_ = await region('Teams');
    expect(within(region_).getByText('1 team, 1 under way')).toBeDefined();
    expect(
      within(region_).getByText(
        'Conductor: today $4.20 of $25.00 (estimated) · Claude plan 62% of the window, resets at 16:00',
      ),
    ).toBeDefined();
    // What Conductor says of itself is seen to on its front page.
    const front = within(region_).getByRole('link', { name: 'Open Conductor' });
    expect(front.getAttribute('href')).toBe(`${CONDUCTOR}/`);
    expect(front.getAttribute('target')).toBe('_blank');
    const team = within(region_).getByRole('article', { name: 'Payments retry' });
    expect(team.id).toBe('mission-m-1');
    expect(within(team).getByText('Running')).toBeDefined();
    expect(within(team).getByRole('link', { name: 'harbor-api' }).getAttribute('href')).toBe(
      '/repos/tidewater/harbor-api',
    );
    expect(within(team).getByText('3 of 7 agents done')).toBeDefined();
    expect(within(team).getByText('From Conductor, just now')).toBeDefined();
    expect(
      within(team).getByRole('link', { name: 'Open mission Payments retry' }).getAttribute('href'),
    ).toBe(`${CONDUCTOR}/missions/m-1`);
    expect(
      within(within(team).getByRole('list', { name: 'Budgets' }))
        .getAllByRole('listitem')
        .map((budget) => budget.textContent),
    ).toEqual([
      'Spend $2.40 of $10.00 (estimated)',
      'Tokens 1.2 M of 3 M',
      'Time 34 min of 90 min',
      'Agents 7 of 12',
    ]);

    // Each agent sits in the list of the one that started it.
    const outline = within(team).getByRole('list', { name: 'Agents of Payments retry' });
    const [lead] = within(outline).getAllByRole('listitem');
    if (lead === undefined) throw new Error('the lead is missing');
    expect(within(lead).getByText('lead')).toBeDefined();
    expect(within(lead).getByText('1 h')).toBeDefined();
    expect(within(lead).getByText('$1.20')).toBeDefined();
    const specialist = within(lead).getAllByRole('listitem')[0];
    if (specialist === undefined) throw new Error('the specialist is missing');
    expect(within(specialist).getByText('specialist')).toBeDefined();
    const worker = within(specialist).getByRole('listitem');
    expect(within(worker).getByText('Waiting for you')).toBeDefined();
    expect(
      within(worker).getByRole('link', { name: 'Open agent worker' }).getAttribute('href'),
    ).toBe(`${CONDUCTOR}/missions/m-1/agents/worker`);
  });

  it('says when everything is held, and marks the budget a team is held at', async () => {
    const held = swarm({
      state: 'capped',
      waiting: null,
      budgets: {
        spendUsd: { used: 10, limit: 10 },
        tokens: null,
        minutes: null,
        agents: null,
        liveAgents: null,
        depth: null,
        spendEstimated: false,
      },
      agents: [teamAgent('lead', { link: null })],
    });
    server(teams({ sessions: [], swarms: [held], conductor: conductor({ onHold: true }) }));
    renderPage(<AgentsPage />);
    const region_ = await region('Teams');
    expect(within(region_).getByText('Everything is on hold in Conductor')).toBeDefined();
    // One way into Conductor for its line and its hold, where the hold is lifted.
    expect(
      within(region_)
        .getAllByRole('link', { name: 'Open Conductor' })
        .map((link) => link.getAttribute('href')),
    ).toEqual([`${CONDUCTOR}/`]);
    const team = within(region_).getByRole('article', { name: 'Payments retry' });
    expect(within(team).getByText('Paused')).toBeDefined();
    expect(within(team).getByText('Spend $10.00 of $10.00').className).toContain('text-warn-fg');
    expect(within(team).queryByRole('link', { name: /^Open agent/ })).toBeNull();
    // Nothing waits: the lane says so, and offers the hooks.
    expect(
      within(await region('Waiting for you')).getByText('No agent is waiting for you'),
    ).toBeDefined();
  });

  it('shows a team’s session that waits with the user’s own, while the team does not speak for it', async () => {
    const stray = session({
      id: 'stray',
      state: 'waiting',
      lastAt: ago(2),
      waitingSince: ago(2),
      mission: { id: 'm-1', agent: null, parent: null, name: 'lead', depth: null },
    });
    server(
      teams({
        sessions: [],
        // No Conductor is configured, so nothing links to it.
        conductor: null,
        swarms: [
          swarm({
            live: false,
            claimed: false,
            waiting: null,
            source: 'sessions',
            state: null,
            budgets: null,
            progress: null,
            link: null,
            sessions: [stray],
            agents: [teamAgent('lead', { state: 'waiting', word: 'Waiting for you', link: null })],
          }),
        ],
      }),
    );
    renderPage(<AgentsPage />);
    const waiting = await region('Waiting for you');
    expect(within(waiting).getByText('An agent stopped to ask')).toBeDefined();
    expect(within(waiting).getByRole('heading', { name: 'Waiting in harbor-api' })).toBeDefined();
    const region_ = await region('Teams');
    expect(within(region_).queryByText(/^Conductor:/)).toBeNull();
    const team = within(region_).getByRole('article', { name: 'Payments retry' });
    expect(within(team).getByText('From hook events')).toBeDefined();
    expect(within(team).queryByRole('link', { name: /^Open mission/ })).toBeNull();
    expect(within(team).queryByRole('list', { name: 'Budgets' })).toBeNull();
    // With no Conductor to link to, the session that waits has none either.
    expect(within(waiting).queryByRole('link', { name: /^Open mission/ })).toBeNull();
  });

  it('leads a team’s session that waits on its own, and an agent known by its folder, to the mission', async () => {
    const stray = session({
      id: 'stray',
      state: 'waiting',
      lastAt: ago(2),
      waitingSince: ago(2),
      mission: { id: 'm-1', agent: null, parent: null, name: 'helper', depth: null },
    });
    server(
      teams({
        sessions: [],
        conductor: conductor({ state: 'not-running', live: false }),
        swarms: [
          swarm({
            live: false,
            claimed: false,
            waiting: null,
            source: 'sessions',
            state: null,
            budgets: null,
            progress: null,
            sessions: [stray],
            agents: [
              teamAgent('session-stray', {
                name: 'helper',
                state: 'waiting',
                word: 'Waiting for you',
                link: `${CONDUCTOR}/missions/m-1`,
                linkTo: 'mission',
              }),
            ],
          }),
        ],
      }),
    );
    renderPage(<AgentsPage />);
    const waiting = await region('Waiting for you');
    const card = within(waiting).getByRole('heading', {
      name: 'Waiting in harbor-api',
    }).parentElement;
    if (card === null) throw new Error('the card is missing');
    const mission = within(card).getByRole('link', { name: 'Open mission Payments retry' });
    expect(mission.getAttribute('href')).toBe(`${CONDUCTOR}/missions/m-1`);
    expect(mission.getAttribute('target')).toBe('_blank');
    // Its own way back in comes first, as for any session.
    const editor = within(card).getByRole('link', { name: 'Open in editor' });
    expect(editor.compareDocumentPosition(mission) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const teams_ = await region('Teams');
    // While Conductor is not connected, it says nothing of itself, so there is no way to its front page.
    expect(within(teams_).queryByRole('link', { name: 'Open Conductor' })).toBeNull();
    const team = within(teams_).getByRole('article', { name: 'Payments retry' });
    const outline = within(team).getByRole('list', { name: 'Agents of Payments retry' });
    expect(within(outline).queryByRole('link', { name: /^Open agent/ })).toBeNull();
    const helper = within(outline).getByRole('link', { name: 'Open mission of helper' });
    expect(helper.textContent).toBe('Open mission');
    expect(helper.getAttribute('href')).toBe(`${CONDUCTOR}/missions/m-1`);
  });

  it('says what Conductor says of itself, even with no team', async () => {
    const none = agents({ sessions: [], swarms: [], conductor: conductor({ usage: [] }) });
    none.weeks = none.weeks.map((week) => ({ ...week, hours: 0 }));
    server(none);
    renderPage(<AgentsPage />);
    const region_ = await region('Teams');
    expect(within(region_).getByText('No team of Conductor’s this week')).toBeDefined();
    expect(within(region_).getByText('Conductor: today $4.20 of $25.00 (estimated)')).toBeDefined();
    expect(within(region_).queryByRole('article')).toBeNull();
  });

  it('shows the teams with reading sessions off, and what would turn the sessions on', async () => {
    server(teams({ enabled: false, swarms: [swarm({ agents: [] })] }));
    renderPage(<AgentsPage />);
    const region_ = await region('Teams');
    expect(within(region_).getByText('No agent of this team is known yet.')).toBeDefined();
    expect(screen.getByText('Reading agent sessions is turned off.')).toBeDefined();
    expect(
      screen.getAllByRole('region').map((entry) => entry.getAttribute('aria-labelledby')),
    ).toEqual(['lane-waiting', 'swarms']);
  });

  it('lists a team ready to review with reading sessions off, its count amber as nothing asks', async () => {
    const docs = swarm({
      id: 'm-2',
      repo: 'fernhill-labs/docs-site',
      name: 'Docs pass',
      state: 'review',
      waiting: null,
      turn: teamNeed(),
    });
    server(teams({ enabled: false, swarms: [docs] }));
    renderPage(<AgentsPage />);
    const waiting = await region('Waiting for you');
    expect(within(waiting).getByText('A team waits for you')).toBeDefined();
    expect(within(waiting).getByText('1').className).toContain('text-warn-fg');
    expect(
      within(waiting).getByRole('heading', { level: 3, name: 'Docs pass is ready to review' }),
    ).toBeDefined();
    expect(
      within(waiting).getByRole('link', { name: 'Review result for Docs pass' }),
    ).toBeDefined();
  });

  it('says under its title whether it shows the sessions, Conductor’s teams, or both', async () => {
    const subtitle = () =>
      screen.getByRole('heading', { level: 1, name: 'Agents' }).nextElementSibling?.textContent;
    server(agents());
    const { unmount } = renderPage(<AgentsPage />);
    await region('Waiting for you');
    expect(subtitle()).toBe(
      'Your Claude Code sessions on this machine: what they did, never what was said.',
    );
    unmount();

    server(teams());
    const both = renderPage(<AgentsPage />);
    await region('Teams');
    expect(subtitle()).toBe(
      'Your Claude Code sessions on this machine and Conductor’s teams: what they did, never what was said.',
    );
    both.unmount();

    server(teams({ enabled: false }));
    renderPage(<AgentsPage />);
    await region('Teams');
    expect(subtitle()).toBe('Conductor’s teams: what they did, never what was said.');
  });

  it('brings the team a link names into view', async () => {
    // The test browser draws nothing, so it has no scrolling of its own.
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    try {
      server(teams());
      renderPage(<AgentsPage />, { at: '/agents#mission-m-1' });
      await region('Teams');
      expect(scrolled).toHaveBeenCalledWith({ block: 'start' });
      expect(scrolled.mock.contexts[0]).toBe(document.getElementById('mission-m-1'));
    } finally {
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    }
  });
});
