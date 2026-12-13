// @vitest-environment jsdom
import type { Agents, NeedItem, RepoDetail } from '@repo-pulse/shared';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { feedEntry } from '../activity/activity.test-support';
import { agents, ago, session, swarm } from '../agents/agents.test-support';
import { SetAsideDialog } from '../shell/set-aside-dialog';
import { Toaster } from '../shell/toaster';
import { dismissToast } from '../lib/toast';
import { fakeServer, fireEvent, renderPage, screen, waitFor, within } from '../test/render';
import { RepoPage } from './repo';
import {
  ciRun,
  clone,
  cloneFindings,
  issue,
  pullRequest,
  repoDetail,
  secret,
} from './repo.test-support';

const NOW = new Date(2026, 2, 12, 15, 0);
const ID = 'tidewater/harbor-api';
const STATUS = { state: 'idle', lastSyncAt: new Date(NOW.getTime() - 180_000).toISOString() };

const need = (id: string, changes: Partial<NeedItem> = {}): NeedItem => ({
  id,
  kind: 'checks-failing',
  urgency: 'soon',
  repo: ID,
  title: `Title of ${id}`,
  evidence: `Evidence of ${id}.`,
  risk: `Risk of ${id}.`,
  since: '2026-03-12T08:00:00.000Z',
  primary: {
    label: 'Open failing run',
    method: 'link',
    target: `https://github.com/${ID}/actions/runs/${id}`,
  },
  more: [],
  ...changes,
});

const FULL: RepoDetail = repoDetail(
  ID,
  {
    description: 'Orders, payments and webhooks',
    needs: [need('1'), need('2', { urgency: 'later' })],
    moving: [
      {
        id: 'm1',
        kind: 'in-review',
        repo: ID,
        title: 'Add a retry budget',
        detail: 'Waiting on dev-priya',
        since: '2026-03-11T08:00:00.000Z',
        progress: null,
        url: `https://github.com/${ID}/pull/921`,
        team: null,
      },
    ],
    done: [
      {
        id: 'd1',
        kind: 'merged',
        repo: ID,
        title: 'Paginate the audit log endpoint',
        at: '2026-03-12T06:00:00.000Z',
        url: `https://github.com/${ID}/pull/905`,
      },
    ],
    hidden: 1,
    clones: [clone()],
    pullRequests: [pullRequest(913, { checks: 'failing' }), pullRequest(921)],
    issues: [issue(40)],
    runs: [ciRun(2, { state: 'failing' }), ciRun(1)],
    feed: [
      feedEntry('push', { id: 'f1', actor: 'yuki-tan' }),
      feedEntry('pr-merged', { id: 'f2', number: 905, title: 'Paginate the audit log endpoint' }),
    ],
  },
  { health: 90, isPrivate: true, prs: 6, issues: 14, activity: 9, needs: 2, stars: 3 },
);

const server = (detail: RepoDetail | null, id = ID, sessions: Agents | null = null) =>
  fakeServer({
    ...(detail !== null && { [`/api/v1/repos/${id}`]: detail }),
    ...(sessions !== null && { '/api/v1/agents': sessions }),
    '/api/v1/status': STATUS,
    '/api/v1/needs': { needs: [], hidden: [], aside: [] },
    '/api/v1/projects/set-aside': null,
  });
const page = (id = ID) =>
  renderPage(
    <Routes>
      <Route path="/repos/*" element={<RepoPage />} />
    </Routes>,
    { at: `/repos/${id}` },
  );
const block = (name: string) => screen.getByRole('region', { name });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  dismissToast();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a repository’s page', () => {
  it('is headed by its name, what kind of repository it is, and a link out', async () => {
    server(FULL);
    page();
    const heading = await screen.findByRole('heading', { level: 1 });
    expect(heading.textContent).toBe('tidewater/harbor-api');
    expect(screen.getByText('Private · TypeScript · 3 stars')).toBeDefined();
    expect(screen.getByText('Orders, payments and webhooks')).toBeDefined();
    expect(screen.getByRole('link', { name: 'Open on GitHub' }).getAttribute('href')).toBe(
      'https://github.com/tidewater/harbor-api',
    );
    expect(screen.getByRole('link', { name: 'Repositories' }).getAttribute('href')).toBe('/repos');
    // Conductor is off here, so no team is offered.
    expect(screen.queryByRole('link', { name: 'Send a team' })).toBeNull();
  });

  it('offers to send a team while Conductor is on, in a new tab of Conductor’s', async () => {
    const sendTeam =
      'http://127.0.0.1:3000/missions/new?repo=tidewater%2Fharbor-api&task=Work%20on%20harbor-api.&source=repo-pulse';
    server({ ...FULL, sendTeam });
    page();
    const link = await screen.findByRole('link', { name: 'Send a team' });
    expect(link.getAttribute('href')).toBe(sendTeam);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('sets the repository aside from its header', async () => {
    const calls = server(FULL);
    renderPage(
      <>
        <Routes>
          <Route path="/repos/*" element={<RepoPage />} />
        </Routes>
        <SetAsideDialog />
      </>,
      { at: `/repos/${ID}` },
    );
    const button = await screen.findByRole('button', { name: 'Set aside…' });
    await userEvent.click(button);
    const dialog = await screen.findByRole('dialog', { name: 'Set aside harbor-api' });
    await userEvent.type(within(dialog).getByLabelText('Why'), 'Waiting for the API freeze');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Set aside' }));
    await waitFor(() => {
      expect(calls.find((call) => call.url === '/api/v1/projects/set-aside')?.body).toEqual({
        repo: ID,
        reason: 'Waiting for the API freeze',
        until: '2026-03-26',
        endsOnActivity: true,
      });
    });
    // The keyboard is back on the button, which now takes the project up again.
    await waitFor(() => {
      expect(document.activeElement).toBe(button);
    });
  });

  it('says why and until when it is set aside, and takes it up again', async () => {
    const aside = { reason: 'Waiting for the API freeze', until: '2026-03-26' };
    const calls = fakeServer({
      [`/api/v1/repos/${ID}`]: { ...FULL, aside },
      '/api/v1/status': STATUS,
      '/api/v1/projects/resume': null,
    });
    renderPage(
      <>
        <Routes>
          <Route path="/repos/*" element={<RepoPage />} />
        </Routes>
        <Toaster />
      </>,
      { at: `/repos/${ID}` },
    );
    expect(await screen.findByText('Set aside until 26 Mar:')).toBeDefined();
    expect(screen.getByText('Waiting for the API freeze')).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Set aside…' })).toBeNull();
    // What it still shows cannot set it aside again: that would replace the break.
    await userEvent.click(screen.getByRole('button', { name: 'More for Title of 1' }));
    expect(screen.getByRole('menuitem', { name: 'Dismiss until it changes' })).toBeDefined();
    expect(screen.queryByRole('menuitem', { name: 'Set aside this project…' })).toBeNull();
    await userEvent.keyboard('{Escape}');
    await userEvent.click(screen.getByRole('button', { name: 'Resume project' }));
    expect(await screen.findByText('Resumed harbor-api')).toBeDefined();
    expect(calls.find((call) => call.url === '/api/v1/projects/resume')?.body).toEqual({
      repo: ID,
    });
  });

  it('shows the score with every reason behind it', async () => {
    server(FULL);
    page();
    const health = await screen.findByRole('region', { name: 'Health' });
    expect(within(health).getByText('90')).toBeDefined();
    expect(within(health).getByText('Good health')).toBeDefined();
    expect(within(health).getByText('CI failing on main')).toBeDefined();
    expect(within(health).getByText('-10')).toBeDefined();
    expect(within(health).getByText('Active this month')).toBeDefined();
  });

  it('shows the same three states as the overview, for this repository alone', async () => {
    server(FULL);
    page();
    const needs = within(await screen.findByRole('region', { name: 'Need you' }));
    expect(needs.getByText('Title of 1')).toBeDefined();
    expect(needs.getByText('Title of 2')).toBeDefined();
    expect(within(block('Moving')).getByText('Add a retry budget')).toBeDefined();
    const done = within(block('Done this week'));
    expect(done.getByText('Paginate the audit log endpoint')).toBeDefined();
    expect(done.getByText('In this repository')).toBeDefined();
    // The week's bricks belong to the overview: here there are no days to draw.
    expect(done.queryByText('Built this week')).toBeNull();
  });

  it('moves through what needs the user with J and K', async () => {
    server(FULL);
    page();
    await screen.findByText('Title of 1');
    const selected = () =>
      document.querySelector('[data-selected="true"]')?.getAttribute('data-need');
    expect(selected()).toBe('1');
    fireEvent.keyDown(document.body, { key: 'j' });
    expect(selected()).toBe('2');
    fireEvent.keyDown(document.body, { key: 'k' });
    expect(selected()).toBe('1');
  });

  it('lists what is behind the states, each block with a way to the full list', async () => {
    server(FULL);
    page();
    const prs = within(await screen.findByRole('region', { name: 'Pull requests' }));
    expect(prs.getAllByRole('listitem')).toHaveLength(2);
    expect(prs.getByRole('link', { name: 'All 6 open on GitHub' }).getAttribute('href')).toBe(
      'https://github.com/tidewater/harbor-api/pulls',
    );
    expect(
      within(block('Issues')).getByRole('link', { name: 'All 14 open on GitHub' }),
    ).toBeDefined();
    expect(within(block('CI history')).getAllByRole('listitem')).toHaveLength(2);
    expect(within(block('Lately')).getAllByRole('listitem')).toHaveLength(2);
    expect(
      within(block('Lately')).getByRole('link', { name: 'All activity here' }).getAttribute('href'),
    ).toBe('/activity?repo=tidewater%2Fharbor-api');
    expect(within(block('On this machine')).getByText('/home/rowan/code/harbor-api')).toBeDefined();
    expect(
      within(block('Commits')).getByRole('img', { name: /^9 commits of yours/ }),
    ).toBeDefined();
    expect(within(block('Branches')).getAllByRole('listitem')).toHaveLength(3);
    expect(within(block('Active here lately')).getAllByRole('listitem')).toHaveLength(2);
  });

  it('lists the agent sessions that worked here, the waiting one with the way to it', async () => {
    server(FULL, ID, agents());
    page();
    const block = within(await screen.findByRole('region', { name: 'Agent sessions' }));
    // Of the five sessions, two worked in this repository.
    const rows = await block.findAllByRole('listitem');
    expect(rows.map((row) => row.querySelector('p')?.textContent)).toEqual([
      'Waiting for you feat/idempotency-keys',
      'Done main',
    ]);
    expect(block.getByRole('link', { name: 'Open in editor' }).getAttribute('href')).toBe(
      'vscode://file//home/rowan/code/harbor-api',
    );
    expect(
      block.getByText('1 h 10 min active · 3 prompts · 120 tool calls · 2 commits'),
    ).toBeDefined();
    expect(block.getByRole('link', { name: 'All agents' }).getAttribute('href')).toBe('/agents');
  });

  it('lists a team’s session here while its team does not speak for it', async () => {
    const mark = { id: 'm-1', agent: 'worker', parent: null, name: 'worker', depth: 1 };
    const stray = session({
      id: 'stray',
      state: 'waiting',
      branch: 'conductor/worker',
      lastAt: ago(1),
      waitingSince: ago(1),
      mission: mark,
    });
    const quiet = session({ id: 'quiet', branch: 'conductor/quiet', mission: mark });
    server(
      FULL,
      ID,
      agents({
        swarms: [
          swarm({ id: 'm-1', claimed: false, waiting: null, sessions: [stray] }),
          swarm({ id: 'm-2', claimed: true, waiting: null, sessions: [quiet] }),
        ],
      }),
    );
    page();
    const block = within(await screen.findByRole('region', { name: 'Agent sessions' }));
    const rows = await block.findAllByRole('listitem');
    // The team's waiting session comes first; the one its team speaks for is with the team.
    expect(rows.map((row) => row.querySelector('p')?.textContent)).toEqual([
      'Waiting for you conductor/worker',
      'Waiting for you feat/idempotency-keys',
      'Done main',
    ]);
    // It still leads to its mission in Conductor; the user's own sessions have no mission.
    const [team, own] = rows;
    if (team === undefined || own === undefined) throw new Error('a row is missing');
    const mission = within(team).getByRole('link', { name: 'Open mission Payments retry' });
    expect(mission.getAttribute('href')).toBe('http://127.0.0.1:3000/missions/m-1');
    expect(mission.getAttribute('target')).toBe('_blank');
    // Its own way back in comes first, as for any session.
    const editor = within(team).getByRole('link', { name: 'Open in editor' });
    expect(editor.compareDocumentPosition(mission) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(own).queryByRole('link', { name: /^Open mission/ })).toBeNull();
    expect(block.getAllByRole('link', { name: /^Open mission/ })).toHaveLength(1);
  });

  it('offers no mission for a team’s session when there is no Conductor to link to', async () => {
    const stray = session({
      id: 'stray',
      state: 'waiting',
      branch: 'conductor/worker',
      lastAt: ago(1),
      waitingSince: ago(1),
      mission: { id: 'm-1', agent: null, parent: null, name: null, depth: null },
    });
    server(
      FULL,
      ID,
      agents({
        swarms: [swarm({ claimed: false, waiting: null, link: null, sessions: [stray] })],
      }),
    );
    page();
    const block = within(await screen.findByRole('region', { name: 'Agent sessions' }));
    expect(await block.findAllByRole('listitem')).toHaveLength(3);
    expect(block.queryByRole('link', { name: /^Open mission/ })).toBeNull();
  });

  it('shows what preflight found in the clone, and nothing of it without a clone', async () => {
    server(
      {
        ...FULL,
        clones: [clone({ changed: 1 })],
        preflight: { state: 'ready', version: '0.3.0', clones: [cloneFindings([secret()])] },
      },
      ID,
      agents(),
    );
    const first = page();
    const found = within(await screen.findByRole('region', { name: 'Before you commit' }));
    expect(found.getByText('1 secret in the uncommitted changes')).toBeDefined();
    first.unmount();

    server({ ...FULL, clones: [] });
    page();
    await screen.findByRole('region', { name: 'On this machine' });
    expect(screen.queryByRole('region', { name: 'Before you commit' })).toBeNull();
  });

  it('keeps the list of agent sessions short, and says why it is empty', async () => {
    const many = agents();
    many.sessions = Array.from({ length: 7 }, (_, index) =>
      session({ id: `s${String(index)}`, title: `Title ${String(index)}` }),
    );
    server(FULL, ID, many);
    const first = page();
    const block = within(await screen.findByRole('region', { name: 'Agent sessions' }));
    expect(await block.findByText('and 2 more in the Agents view')).toBeDefined();
    expect(block.getAllByRole('listitem')).toHaveLength(6);
    expect(block.getByText('Title 0')).toBeDefined();
    first.unmount();

    server(FULL, ID, agents({ sessions: [] }));
    const second = page();
    expect(
      await screen.findByText('No Claude Code session worked here in the last seven days.'),
    ).toBeDefined();
    second.unmount();

    server(FULL, ID, agents({ enabled: false, sessions: [] }));
    const third = page();
    expect(
      await screen.findByText('Reading agent sessions is turned off in the configuration.'),
    ).toBeDefined();
    third.unmount();

    // A repository with no clone on this machine cannot have a session, so it has no such block.
    server(repoDetail(ID), ID, agents());
    page();
    await screen.findByRole('region', { name: 'Pull requests' });
    expect(screen.queryByRole('region', { name: 'Agent sessions' })).toBeNull();
  });

  it('says so in each block that has nothing in it', async () => {
    server(repoDetail(ID));
    page();
    expect(await screen.findByText('No open pull request here involves you.')).toBeDefined();
    expect(
      within(block('Pull requests')).getByRole('link', { name: 'None open on GitHub' }),
    ).toBeDefined();
    expect(screen.getByText('No open issue here involves you.')).toBeDefined();
    expect(screen.getByText('No workflow run has been read for this repository.')).toBeDefined();
    expect(screen.getByText(/No clone of this repository was found/)).toBeDefined();
    expect(screen.getByText('No commit of yours in the last 12 weeks.')).toBeDefined();
    expect(screen.getAllByText('Nothing has happened here lately.')).toHaveLength(2);
    expect(screen.getByText('All clear.')).toBeDefined();
    expect(screen.getByText('Public · TypeScript')).toBeDefined();
  });

  it('leaves out everything about GitHub for a repository that is only on this machine', async () => {
    const id = 'local:/home/rowan/code/scratch';
    const detail = repoDetail(id, {
      clones: [clone({ path: '/home/rowan/code/scratch', hasRemote: false })],
    });
    detail.row = { ...detail.row, owner: null, name: 'scratch', url: null, relation: 'local' };
    const calls = server(detail, 'local%3A/home/rowan/code/scratch');
    page('local%3A/home/rowan/code/scratch');

    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe('scratch');
    expect(calls.map((call) => call.url)).toContain(
      '/api/v1/repos/local%3A/home/rowan/code/scratch',
    );
    expect(screen.getByText('On this machine only · TypeScript')).toBeDefined();
    expect(screen.queryByRole('link', { name: 'Open on GitHub' })).toBeNull();
    for (const name of ['Pull requests', 'Issues', 'CI history', 'Lately', 'Active here lately']) {
      expect(screen.queryByRole('region', { name })).toBeNull();
    }
    expect(block('On this machine')).toBeDefined();
    expect(block('Branches')).toBeDefined();
  });
});

describe('a repository’s page without its data', () => {
  it('shows the shape of the page while the first answer is on its way', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => undefined)),
    );
    page();
    expect(screen.getByLabelText('Loading the repository').getAttribute('aria-busy')).toBe('true');
  });

  it('says that it does not know a repository, and offers the way back', async () => {
    server(null);
    page('tidewater/gone');
    expect(
      await screen.findByRole('heading', { name: 'repo-pulse does not know this repository' }),
    ).toBeDefined();
    expect(screen.getByText('tidewater/gone')).toBeDefined();
    expect(screen.getByRole('link', { name: 'Go to all repositories' }).getAttribute('href')).toBe(
      '/repos',
    );
  });

  it('says so when the local server fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('{"error":"internal"}', { status: 500 }))),
    );
    page();
    expect(await screen.findByText(/repo-pulse is not answering/)).toBeDefined();
  });
});
