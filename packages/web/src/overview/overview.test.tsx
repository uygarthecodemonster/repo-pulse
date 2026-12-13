// @vitest-environment jsdom
import type {
  DoneItem,
  FleetTile,
  MovingItem,
  NeedItem,
  HandledNeed,
  Overview,
  ProjectAside,
  SetAsideRequest,
  Stats,
  SyncStatus,
} from '@repo-pulse/shared';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dismissToast } from '../lib/toast';
import { SetAsideDialog } from '../shell/set-aside-dialog';
import { Toaster } from '../shell/toaster';
import { fakeServer, fireEvent, renderPage, screen, waitFor, within } from '../test/render';
import { tileLabel } from './fleet';
import { movingSummary } from './moving-lane';
import { OverviewPage } from './overview';

const NOW = new Date(2026, 2, 12, 15, 0);
const ago = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000).toISOString();

const need = (id: string, changes: Partial<NeedItem> = {}): NeedItem => ({
  id,
  kind: 'review-requested',
  urgency: 'soon',
  repo: 'tidewater/harbor-web',
  title: `Title of ${id}`,
  evidence: `Evidence of ${id}.`,
  risk: `Risk of ${id}.`,
  since: ago(30),
  primary: {
    label: 'Review changes',
    method: 'link',
    target: `https://github.com/tidewater/harbor-web/pull/${id}/files`,
  },
  more: [
    {
      label: 'Open pull request',
      method: 'link',
      target: `https://github.com/tidewater/harbor-web/pull/${id}`,
    },
  ],
  ...changes,
});
const moving = (id: string, changes: Partial<MovingItem> = {}): MovingItem => ({
  id,
  kind: 'in-review',
  repo: 'tidewater/harbor-api',
  title: `Moving ${id}`,
  detail: 'Waiting on dev-priya',
  since: ago(5),
  progress: null,
  url: `https://github.com/tidewater/harbor-api/pull/${id}`,
  team: null,
  ...changes,
});
const done = (id: string, changes: Partial<DoneItem> = {}): DoneItem => ({
  id,
  kind: 'merged',
  repo: 'tidewater/harbor-api',
  title: `Done ${id}`,
  at: ago(20),
  url: `https://github.com/tidewater/harbor-api/pull/${id}`,
  ...changes,
});
const tile = (repo: string, state: FleetTile['state'], needs = 0): FleetTile => ({
  repo,
  name: repo.split('/').pop() ?? repo,
  state,
  needs,
  moving: 0,
  agents: 0,
  isPrivate: true,
  aside: null,
});
const WEEK = ['09', '10', '11', '12', '13', '14', '15'].map((date, index) => ({
  day: `2026-03-${date}`,
  commits: index < 4 ? 3 : 0,
  merged: index === 1 ? 2 : 0,
  reviewed: index === 2 ? 1 : 0,
  resolved: 0,
  released: 0,
  closed: 0,
  mission: 0,
}));

const FULL: Overview = {
  needs: [
    need('482', { urgency: 'now', title: 'Migrate checkout form to server actions' }),
    need('211', {
      repo: 'fernhill-labs/quillmark',
      title: 'Cache compiled templates between renders',
    }),
    need('push', {
      kind: 'unpushed',
      urgency: 'later',
      repo: 'rowan-vale/ledger-lite',
      title: '1 branch never pushed',
      primary: {
        label: 'Copy push command',
        method: 'copy',
        target: 'git push -u origin feat/csv-import',
      },
      more: [],
    }),
  ],
  moving: [
    moving('ci', {
      kind: 'ci-running',
      title: 'CI on main',
      detail: 'Usually takes 6 min',
      progress: 0.5,
      url: null,
    }),
    moving('921'),
  ],
  done: Array.from({ length: 8 }, (_, index) => done(String(900 + index))),
  fleet: [
    tile('tidewater/harbor-web', 'now', 1),
    tile('fernhill-labs/quillmark', 'soon', 1),
    tile('rowan-vale/ledger-lite', 'later', 1),
    tile('tidewater/harbor-api', 'moving'),
    tile('rowan-vale/dotfiles', 'quiet'),
  ],
  week: WEEK,
  hidden: 0,
  aside: [],
};
const only = (repo: string): Overview => ({
  ...FULL,
  needs: FULL.needs.filter((item) => item.repo === repo),
  moving: FULL.moving.filter((item) => item.repo === repo),
  done: FULL.done.filter((item) => item.repo === repo),
});
const STATS = {
  river: {
    days: Array.from({ length: 14 }, (_, index) => `2026-03-${String(index + 1).padStart(2, '0')}`),
    bands: [{ repo: 'tidewater/harbor-api', counts: Array.from({ length: 14 }, () => 2) }],
    merges: [{ repo: 'tidewater/harbor-api', day: '2026-03-10' }],
  },
} as Stats;
const STATUS: SyncStatus = {
  state: 'idle',
  lastSyncAt: ago(0.05),
  retryAt: null,
  problem: null,
  budgets: [],
  tasks: [],
  conductor: null,
};

/** A local server holding the overview, which changes when something is put away. */
function server(overview: Overview = FULL, status: SyncStatus = STATUS) {
  let current = overview;
  const hidden: HandledNeed[] = [];
  const asideNeeds: NeedItem[] = [];
  const putAway =
    (state: 'snoozed' | 'dismissed') => (url: string, body: { id: string; until?: string }) => {
      const item = current.needs.find((entry) => entry.id === body.id);
      if (item !== undefined) hidden.push({ need: item, state, until: body.until ?? null });
      current = {
        ...current,
        needs: current.needs.filter((entry) => entry.id !== body.id),
        hidden: hidden.length,
      };
      return null;
    };
  const calls = fakeServer({
    '/api/v1/overview': (url: string) => {
      const repo = new URL(url, 'http://localhost').searchParams.get('repo');
      return repo === null
        ? current
        : { ...only(repo), needs: current.needs.filter((item) => item.repo === repo) };
    },
    '/api/v1/needs': () => ({ needs: current.needs, hidden, aside: current.aside }),
    '/api/v1/stats': STATS,
    '/api/v1/status': status,
    '/api/v1/needs/snooze': putAway('snoozed'),
    '/api/v1/needs/dismiss': putAway('dismissed'),
    '/api/v1/projects/set-aside': (_url: string, body: SetAsideRequest) => {
      const { repo, ...rest } = body;
      const entry: ProjectAside = { repo, name: repo.split('/').pop() ?? repo, ...rest };
      asideNeeds.push(...current.needs.filter((item) => item.repo === repo));
      current = {
        ...current,
        needs: current.needs.filter((item) => item.repo !== repo),
        aside: [...current.aside, entry],
        fleet: current.fleet.map((one) =>
          one.repo === repo
            ? {
                ...one,
                state: 'aside',
                needs: 0,
                aside: { reason: rest.reason, until: rest.until },
              }
            : one,
        ),
      };
      return null;
    },
    '/api/v1/projects/resume': () => {
      current = {
        ...overview,
        needs: [...current.needs, ...asideNeeds.splice(0)],
        hidden: current.hidden,
      };
      return null;
    },
    '/api/v1/needs/restore': (_url: string, body: { id: string }) => {
      const index = hidden.findIndex((entry) => entry.need.id === body.id);
      const [entry] = index < 0 ? [] : hidden.splice(index, 1);
      if (entry !== undefined)
        current = { ...current, needs: [entry.need, ...current.needs], hidden: hidden.length };
      return null;
    },
  });
  return calls;
}

const lane = (name: string) => screen.getByRole('region', { name });
const loaded = () => screen.findByRole('heading', { level: 1 });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  dismissToast();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the overview', () => {
  it('says the state of everything in one sentence', async () => {
    server();
    renderPage(<OverviewPage />);
    expect((await loaded()).textContent).toBe(
      "1 thing can't wait. 2 are moving. 8 done this week.",
    );
  });

  it('puts each state in its own zone, headed by its count and what it is made of', async () => {
    server();
    renderPage(<OverviewPage />);
    await loaded();
    const needs = lane('Need you');
    expect(needs.textContent).toContain('3');
    expect(within(needs).getByText('1 now, 1 soon, 1 can wait')).toBeDefined();
    const flight = lane('Moving');
    expect(within(flight).getByText('1 CI run, 1 with other people')).toBeDefined();
    const finished = lane('Done this week');
    expect(within(finished).getByText('Across 1 repository')).toBeDefined();
  });

  it('gives what cannot wait a card with its evidence, what is at stake and its action', async () => {
    server();
    renderPage(<OverviewPage />);
    await loaded();
    const card = within(lane('Need you')).getByRole('listitem', {
      name: (_name, element) =>
        element.textContent.includes('Migrate checkout form to server actions'),
    });
    expect(within(card).getByText('Now')).toBeDefined();
    expect(within(card).getByText('Evidence of 482.')).toBeDefined();
    expect(within(card).getByText('Risk of 482.')).toBeDefined();
    const action = within(card).getByRole('link', { name: 'Review changes' });
    expect(action.getAttribute('href')).toBe(
      'https://github.com/tidewater/harbor-web/pull/482/files',
    );
    expect(action.getAttribute('rel')).toBe('noopener noreferrer');
    expect(within(card).getByRole('link', { name: 'Open pull request' })).toBeDefined();
  });

  it('gives what Conductor waits for a card that leads to Conductor, and its mission', async () => {
    const conductor = 'http://127.0.0.1:3000';
    server({
      ...FULL,
      needs: [
        need('mission-waiting:m-1', {
          kind: 'mission-waiting',
          urgency: 'now',
          repo: 'tidewater/harbor-api',
          title: 'Approval waiting in Payments retry',
          evidence: 'Approval: a shell command. For refunds, through lead.',
          risk: 'Denied at 15:14 if unanswered.',
          primary: {
            label: 'Answer in Conductor',
            method: 'link',
            target: `${conductor}/attention/ap-1`,
          },
          more: [{ label: 'Open mission', method: 'link', target: `${conductor}/missions/m-1` }],
        }),
        need('mission-stalled:m-2', {
          kind: 'mission-stalled',
          title: 'Timezone fixes has stalled',
          risk: 'It goes no further until someone looks at it in Conductor.',
          primary: { label: 'Open mission', method: 'link', target: `${conductor}/missions/m-2` },
          more: [],
        }),
      ],
    });
    renderPage(<OverviewPage />);
    await loaded();
    const needs = lane('Need you');
    const card = within(needs).getByRole('listitem', {
      name: (_name, element) => element.textContent.includes('Approval waiting in Payments retry'),
    });
    expect(within(card).getByText('Denied at 15:14 if unanswered.')).toBeDefined();
    const answer = within(card).getByRole('link', { name: 'Answer in Conductor' });
    expect(answer.getAttribute('href')).toBe(`${conductor}/attention/ap-1`);
    expect(answer.getAttribute('target')).toBe('_blank');
    expect(within(card).getByRole('link', { name: 'Open mission' }).getAttribute('href')).toBe(
      `${conductor}/missions/m-1`,
    );
    expect(within(needs).getByText('Timezone fixes has stalled')).toBeDefined();
  });

  it('gives every other thing a row with its action, and a command to copy is a button', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    server();
    renderPage(<OverviewPage />);
    await loaded();
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const needs = lane('Need you');
    expect(within(needs).getAllByRole('link', { name: 'Review changes' })).toHaveLength(2);
    fireEvent.click(within(needs).getByRole('button', { name: 'Copy push command' }));
    expect(writeText).toHaveBeenCalledWith('git push -u origin feat/csv-import');
  });

  it('gives the first thing in the queue the card when nothing is that urgent', async () => {
    server({ ...FULL, needs: FULL.needs.slice(1) });
    renderPage(<OverviewPage />);
    expect((await loaded()).textContent).toContain('2 things need you.');
    expect(
      screen.getByRole('heading', { name: 'Cache compiled templates between renders' }),
    ).toBeDefined();
    // The word is dark on a pale ground: amber cannot carry white text.
    expect(screen.getByText('Soon').className).toContain('text-warn-fg');
  });

  it('shows work in flight with how far along it is, and links what is with other people', async () => {
    server();
    renderPage(<OverviewPage />);
    await loaded();
    const flight = lane('Moving');
    expect(within(flight).getByRole('img', { name: 'About 50 percent done' })).toBeDefined();
    expect(within(flight).getByRole('link', { name: 'Moving 921' }).getAttribute('href')).toContain(
      '/pull/921',
    );
    expect(within(flight).queryByRole('link', { name: 'CI on main' })).toBeNull();
  });

  it("shows Conductor's teams in flight, a running one turning, with a way to its team", async () => {
    server({
      ...FULL,
      moving: [
        moving('mission-running:m-1', {
          kind: 'mission-running',
          title: 'Search index',
          detail: '3 of 7 agents done',
          progress: 3 / 7,
          url: 'http://127.0.0.1:3000/missions/m-1',
          team: '/agents#mission-m-1',
        }),
        moving('mission-held:m-2', {
          kind: 'mission-held',
          title: 'Docs pass',
          detail: 'Paused in Conductor',
          url: 'http://127.0.0.1:3000/missions/m-2',
          team: '/agents#mission-m-2',
        }),
      ],
    });
    renderPage(<OverviewPage />);
    await loaded();
    const flight = lane('Moving');
    expect(within(flight).getByText('2 missions')).toBeDefined();
    expect(within(flight).getByRole('link', { name: 'Search index' }).getAttribute('href')).toBe(
      'http://127.0.0.1:3000/missions/m-1',
    );
    expect(
      within(flight).getByRole('link', { name: 'Show team of Search index' }).getAttribute('href'),
    ).toBe('/agents#mission-m-1');
    // Its line says how far along it is; a bar would squeeze its name.
    expect(within(flight).getByText('3 of 7 agents done')).toBeDefined();
    expect(within(flight).queryByRole('img', { name: /percent done/ })).toBeNull();
    // Their line is set to wrap rather than cut, and "Show team" sits with it, not beside the age
    // where it took the words' width; it is hidden at no width. The e2e test checks the layout.
    const words = within(flight).getByText('3 of 7 agents done');
    expect(words.className).toContain('break-words');
    expect(words.className).not.toMatch(/truncate|line-clamp|nowrap|overflow-hidden/);
    const team = within(flight).getByRole('link', { name: 'Show team of Search index' });
    expect(words.parentElement?.contains(team)).toBe(true);
    expect(team.className).not.toMatch(/hidden/);
    // Only the running team turns: a held one goes nowhere.
    const [running, held] = within(flight).getAllByRole('listitem');
    expect(running?.querySelector('.bg-run-bg')).not.toBeNull();
    expect(held?.querySelector('.bg-run-bg')).toBeNull();
    expect(within(flight).getByRole('link', { name: 'Show team of Docs pass' })).toBeDefined();
  });

  it('draws the missions Conductor finished as bricks of their own, with a key', async () => {
    server({
      ...FULL,
      week: WEEK.map((day, index) => ({ ...day, mission: index === 1 ? 2 : 0 })),
    });
    renderPage(<OverviewPage />);
    await loaded();
    const finished = lane('Done this week');
    expect(
      within(finished).getByLabelText(
        'Since Monday: 12 commits, 2 pull requests merged, 2 missions finished, 1 review, 0 problems cleared.',
      ),
    ).toBeDefined();
    // A diamond: a square turned on its corner, in the stack and in the key.
    expect(finished.querySelectorAll('rect[transform^="rotate(45"]')).toHaveLength(2 + 1);
    expect(within(finished).getByText('2 missions')).toBeDefined();
  });

  it('draws the week as bricks, lists the latest things done and links to the rest', async () => {
    server();
    renderPage(<OverviewPage />);
    await loaded();
    const finished = lane('Done this week');
    expect(
      within(finished).getByLabelText(
        'Since Monday: 12 commits, 2 pull requests merged, 1 review, 0 problems cleared.',
      ),
    ).toBeDefined();
    expect(finished.querySelectorAll('rect.fill-ok\\/40')).toHaveLength(12 + 1);
    expect(within(finished).getAllByRole('link', { name: /^Done 90/ })).toHaveLength(6);
    expect(
      within(finished).getByRole('link', { name: 'All 8 this week' }).getAttribute('href'),
    ).toBe('/activity?me=1');
  });

  it('draws a release round and counts it with what was cleared, as the review does', async () => {
    server({
      ...FULL,
      week: WEEK.map((day, index) => (index === 1 ? { ...day, released: 1 } : day)),
    });
    renderPage(<OverviewPage />);
    await loaded();
    const finished = lane('Done this week');
    const bricks = within(finished).getByLabelText(
      'Since Monday: 12 commits, 2 pull requests merged, 1 review, 0 problems cleared, 1 release.',
    );
    expect(bricks.querySelectorAll('rect.fill-ok[rx="5"]')).toHaveLength(1);
    expect(bricks.querySelectorAll('rect.fill-ok[rx="2"]')).toHaveLength(2);
    expect(within(finished).getByText('2 merged')).toBeDefined();
    // The key's glyph for it is round too, so the shape and its count agree.
    const key = within(finished).getByText('1 cleared or released');
    expect(key.querySelector('rect')?.getAttribute('rx')).toBe('5');
  });

  it('draws twelve weeks of commits under the lanes', async () => {
    server();
    renderPage(<OverviewPage />);
    await loaded();
    const river = await screen.findByRole('region', { name: 'Twelve weeks' });
    expect(
      within(river).getByText('28 commits of yours. Each dot is one of 1 merge.'),
    ).toBeDefined();
    expect(within(river).getByRole('img').querySelectorAll('path')).toHaveLength(1);
  });
});

describe('the fleet', () => {
  it('names a tile by what is written on it, then its state in words', () => {
    expect(tileLabel({ name: 'infra', state: 'quiet', needs: 0 })).toBe('infra, nothing to do');
    expect(tileLabel({ name: 'atlas-cli', state: 'soon', needs: 1 })).toBe(
      'atlas-cli, needs you soon',
    );
    // A tile with several things shows their count, so its name says the count where it is seen.
    expect(tileLabel({ name: 'harbor-web', state: 'now', needs: 2 })).toBe(
      'harbor-web 2 things need you now',
    );
    expect(tileLabel({ name: 'quillmark', state: 'soon', needs: 3 })).toBe(
      'quillmark 3 things need you soon',
    );
    expect(tileLabel({ name: 'homelab', state: 'later', needs: 2 })).toBe(
      'homelab 2 things can wait',
    );
    // The agents of Conductor's teams at work there, when there are any.
    expect(tileLabel({ name: 'harbor-api', state: 'moving', needs: 0, agents: 3 })).toBe(
      'harbor-api, moving, 3 agents at work',
    );
    expect(tileLabel({ name: 'harbor-api', state: 'now', needs: 2, agents: 1 })).toBe(
      'harbor-api 2 things need you now, 1 agent at work',
    );
    expect(tileLabel({ name: 'infra', state: 'quiet', needs: 0, agents: 0 })).toBe(
      'infra, nothing to do',
    );
    // A project set aside says until when, and its agents still count.
    expect(
      tileLabel({
        name: 'homelab',
        state: 'aside',
        needs: 0,
        agents: 2,
        aside: { reason: 'Later', until: '2027-01-12' },
      }),
    ).toBe('homelab, set aside until 12 Jan, 2 agents at work');
    expect(tileLabel({ name: 'homelab', state: 'aside', needs: 0 })).toBe('homelab, set aside');
  });

  it('gives a tile that shows a count the name that says it', async () => {
    server({ ...FULL, fleet: [tile('tidewater/harbor-web', 'now', 2), ...FULL.fleet.slice(1)] });
    renderPage(<OverviewPage />);
    await loaded();
    expect(screen.getByRole('button', { name: 'harbor-web 2 things need you now' })).toBeDefined();
  });

  it("says on a tile and in its hover text how many of Conductor's agents are at work there", async () => {
    server({
      ...FULL,
      fleet: FULL.fleet.map((entry) =>
        entry.repo === 'tidewater/harbor-api' ? { ...entry, agents: 3 } : entry,
      ),
    });
    renderPage(<OverviewPage />);
    await loaded();
    const button = screen.getByRole('button', { name: 'harbor-api, moving, 3 agents at work' });
    expect(button.getAttribute('title')).toBe('tidewater/harbor-api: moving, 3 agents at work');
  });

  it('has one tile per repository, saying its state in words', async () => {
    server();
    renderPage(<OverviewPage />);
    await loaded();
    const fleet = screen.getByRole('list', { name: 'Repositories, most urgent first' });
    expect(
      within(fleet)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual([
      'harbor-web, needs you now',
      'quillmark, needs you soon',
      'ledger-lite, can wait',
      'harbor-api, moving',
      'dotfiles, nothing to do',
    ]);
  });

  it('filters the page to a repository, keeps the fleet whole, and clears on Escape', async () => {
    const calls = server();
    renderPage(<OverviewPage />);
    await loaded();
    await userEvent.click(screen.getByRole('button', { name: 'quillmark, needs you soon' }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('1 thing needs you.');
    });
    expect(calls.map((call) => call.url)).toContain(
      '/api/v1/overview?repo=fernhill-labs%2Fquillmark',
    );
    expect(screen.getByText('fernhill-labs/quillmark')).toBeDefined();
    expect(
      screen
        .getByRole('button', { name: 'quillmark, needs you soon' })
        .getAttribute('aria-pressed'),
    ).toBe('true');
    expect(screen.getAllByRole('button', { name: /, (needs|can|moving|nothing)/ })).toHaveLength(5);
    expect(within(lane('Moving')).getByText('Nothing in flight')).toBeDefined();

    fireEvent.keyDown(document.body, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 }).textContent).toContain(
        "1 thing can't wait.",
      );
    });
  });

  it('starts filtered when the address says so, and has a button to show everything', async () => {
    server();
    renderPage(<OverviewPage />, { at: '/?repo=rowan-vale%2Fledger-lite' });
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('1 thing needs you.');
    });
    await userEvent.click(screen.getByRole('button', { name: 'Show everything' }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 }).textContent).toContain(
        "1 thing can't wait.",
      );
    });
  });
});

describe('the keyboard', () => {
  const selected = () =>
    document.querySelector('[data-selected="true"]')?.getAttribute('data-need') ?? null;

  it('starts on the first item, moves with J and K, and stops at the ends', async () => {
    server();
    renderPage(<OverviewPage />);
    await loaded();
    expect(selected()).toBe('482');
    fireEvent.keyDown(document.body, { key: 'j' });
    expect(selected()).toBe('211');
    fireEvent.keyDown(document.body, { key: 'j' });
    fireEvent.keyDown(document.body, { key: 'j' });
    expect(selected()).toBe('push');
    fireEvent.keyDown(document.body, { key: 'k' });
    fireEvent.keyDown(document.body, { key: 'k' });
    fireEvent.keyDown(document.body, { key: 'k' });
    expect(selected()).toBe('482');
  });

  it('runs the selected item’s action on Enter, but leaves Enter on a button to that button', async () => {
    const open = vi.fn();
    server();
    renderPage(<OverviewPage />);
    await loaded();
    vi.stubGlobal('open', open);

    fireEvent.keyDown(document.body, { key: 'j' });
    fireEvent.keyDown(document.body, { key: 'Enter' });
    expect(open).toHaveBeenCalledWith(
      'https://github.com/tidewater/harbor-web/pull/211/files',
      '_blank',
      'noopener,noreferrer',
    );

    fireEvent.keyDown(screen.getByRole('button', { name: 'Copy push command' }), { key: 'Enter' });
    fireEvent.keyDown(document.body, { key: 'j', ctrlKey: true });
    expect(open).toHaveBeenCalledTimes(1);
    expect(selected()).toBe('211');
  });
});

describe('putting things away', () => {
  it('snoozes an item from its menu, says so, and lists it for bringing back', async () => {
    const calls = server();
    renderPage(
      <>
        <OverviewPage />
        <Toaster />
      </>,
    );
    await loaded();
    await userEvent.click(
      screen.getByRole('button', { name: 'More for Cache compiled templates between renders' }),
    );
    expect(screen.getByRole('menuitem', { name: 'Open pull request' })).toBeDefined();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Until tomorrow' }));

    await waitFor(() => {
      expect(screen.queryByText('Cache compiled templates between renders')).toBeNull();
    });
    const sent = calls.find((call) => call.url === '/api/v1/needs/snooze');
    expect(sent?.body).toMatchObject({ id: '211' });
    expect(new Date((sent?.body as { until: string }).until).getHours()).toBe(9);
    expect(screen.getByRole('status').textContent).toContain('Snoozed until tomorrow');

    await userEvent.click(
      await screen.findByRole('button', { name: '1 thing is snoozed or dismissed' }),
    );
    // Under the lane, with the time it comes back; the toast says the same in fewer words.
    expect(await within(lane('Need you')).findByText(/Snoozed until .*\d/)).toBeDefined();
    await userEvent.click(screen.getByRole('button', { name: 'Bring back' }));
    await waitFor(() => {
      expect(screen.getByText('Cache compiled templates between renders')).toBeDefined();
    });
    expect(screen.queryByRole('button', { name: /snoozed or dismissed/ })).toBeNull();
  });

  it('dismisses an item, and undoes it from the toast', async () => {
    const calls = server();
    renderPage(
      <>
        <OverviewPage />
        <Toaster />
      </>,
    );
    await loaded();
    await userEvent.click(screen.getByRole('button', { name: 'More for 1 branch never pushed' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Dismiss until it changes' }));
    await waitFor(() => {
      expect(screen.queryByText('1 branch never pushed')).toBeNull();
    });
    expect(calls.find((call) => call.url === '/api/v1/needs/dismiss')?.body).toEqual({
      id: 'push',
    });

    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => {
      expect(screen.getByText('1 branch never pushed')).toBeDefined();
    });
  });
});

describe('setting a project aside', () => {
  const page = () =>
    renderPage(
      <>
        <OverviewPage />
        <SetAsideDialog />
        <Toaster />
      </>,
    );
  const setAside = async () => {
    await userEvent.click(
      screen.getByRole('button', { name: 'More for Cache compiled templates between renders' }),
    );
    await userEvent.click(screen.getByRole('menuitem', { name: 'Set aside this project…' }));
    return screen.findByRole('dialog', { name: 'Set aside quillmark' });
  };

  it('asks why and until when from any need, then hides what the project needs and undoes it', async () => {
    const calls = server();
    page();
    await loaded();
    const dialog = await setAside();
    expect(within(dialog).getByRole('heading', { name: 'Set aside quillmark' })).toBeDefined();
    const submit = within(dialog).getByRole('button', { name: 'Set aside' });
    expect(submit).toHaveProperty('disabled', true);
    const until = within(dialog).getByLabelText('Until');
    // Two weeks ahead to begin with, from tomorrow to a year ahead.
    expect(until).toMatchObject({ value: '2026-03-26', min: '2026-03-13', max: '2027-03-12' });
    const early = within(dialog).getByRole('checkbox', {
      name: 'End early when I work on it again',
    });
    expect(early).toHaveProperty('checked', true);

    await userEvent.type(within(dialog).getByLabelText('Why'), 'Waiting for the API freeze');
    expect(within(dialog).getByText('26 of 200 characters')).toBeDefined();
    fireEvent.change(until, { target: { value: '2026-04-02' } });
    await userEvent.click(early);
    await userEvent.click(submit);

    await waitFor(() => {
      expect(screen.queryByText('Cache compiled templates between renders')).toBeNull();
    });
    expect(screen.queryByLabelText('Why')).toBeNull();
    // The need left with its project, and its menu with it: the keyboard is on the lane.
    await waitFor(() => {
      expect(document.activeElement?.id).toBe('lane-needs');
    });
    expect(calls.find((call) => call.url === '/api/v1/projects/set-aside')?.body).toEqual({
      repo: 'fernhill-labs/quillmark',
      reason: 'Waiting for the API freeze',
      until: '2026-04-02',
      endsOnActivity: false,
    });
    expect(screen.getByRole('status').textContent).toContain('Set aside quillmark until 2 Apr');
    expect(
      await screen.findByRole('button', { name: 'quillmark, set aside until 2 Apr' }),
    ).toBeDefined();

    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => {
      expect(screen.getByText('Cache compiled templates between renders')).toBeDefined();
    });
    expect(calls.find((call) => call.url === '/api/v1/projects/resume')?.body).toEqual({
      repo: 'fernhill-labs/quillmark',
    });
  });

  it('lists the projects set aside under the lane, each to take up again', async () => {
    server();
    page();
    await loaded();
    const dialog = await setAside();
    await userEvent.type(within(dialog).getByLabelText('Why'), 'Waiting for the API freeze');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Set aside' }));

    await userEvent.click(await screen.findByRole('button', { name: '1 project is set aside' }));
    const needs = lane('Need you');
    expect(within(needs).getByText('Waiting for the API freeze')).toBeDefined();
    expect(
      within(needs).getByText('Set aside until 26 Mar, or until you work on it'),
    ).toBeDefined();
    await userEvent.click(within(needs).getByRole('button', { name: 'Resume project quillmark' }));
    await waitFor(() => {
      expect(screen.getByText('Cache compiled templates between renders')).toBeDefined();
    });
    expect(screen.queryByRole('button', { name: /set aside$/ })).toBeNull();
    expect(screen.getByRole('status').textContent).toContain('Resumed quillmark');
    // The list left with the last project; the keyboard is on the lane.
    expect(document.activeElement?.id).toBe('lane-needs');
  });

  /** Answers a request to set a project aside with `answer`; every other request as before. */
  const answerSetAside = (answer: Promise<Response>) => {
    const served = globalThis.fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) =>
        url === '/api/v1/projects/set-aside' ? answer : served(url, init),
      ),
    );
  };

  it('shows the project set aside at once, before the server answers', async () => {
    server();
    answerSetAside(new Promise<Response>(() => undefined));
    page();
    await loaded();
    const dialog = await setAside();
    await userEvent.type(within(dialog).getByLabelText('Why'), 'Waiting for the API freeze');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Set aside' }));
    expect(screen.queryByText('Cache compiled templates between renders')).toBeNull();
    expect(screen.getByRole('button', { name: 'quillmark, set aside until 26 Mar' })).toBeDefined();
  });

  it('says so when repo-pulse does not know the project, and brings back what it needs', async () => {
    server();
    answerSetAside(Promise.resolve(new Response('{"error":"not_found"}', { status: 404 })));
    page();
    await loaded();
    const dialog = await setAside();
    await userEvent.type(within(dialog).getByLabelText('Why'), 'Waiting for the API freeze');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Set aside' }));
    expect(
      await screen.findByText('Could not set quillmark aside: repo-pulse does not know it.'),
    ).toBeDefined();
    await waitFor(() => {
      expect(screen.getByText('Cache compiled templates between renders')).toBeDefined();
    });
  });

  it('closes on Cancel and changes nothing', async () => {
    const calls = server();
    page();
    await loaded();
    const dialog = await setAside();
    await userEvent.type(within(dialog).getByLabelText('Why'), 'Later');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByLabelText('Why')).toBeNull();
    expect(screen.getByText('Cache compiled templates between renders')).toBeDefined();
    // The menu item that opened it is gone; the keyboard is back on the button that opened the menu.
    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'More for Cache compiled templates between renders' }),
      );
    });
    expect(calls.some((call) => call.url.startsWith('/api/v1/projects/'))).toBe(false);
  });

  it('gives the keyboard back to a need a break keeps, after it moved from a row to a card', async () => {
    const quillmark = { repo: 'fernhill-labs/quillmark' };
    server({
      ...FULL,
      needs: [
        need('211', { ...quillmark, urgency: 'now', title: 'Cache compiled templates' }),
        need('key', { ...quillmark, kind: 'secret', title: 'A key about to be committed' }),
      ],
    });
    answerSetAside(new Promise<Response>(() => undefined));
    page();
    await loaded();
    const more = () => screen.getByRole('button', { name: 'More for A key about to be committed' });
    expect(more().closest('li')?.querySelector('h3')).toBeNull();
    await userEvent.click(more());
    await userEvent.click(screen.getByRole('menuitem', { name: 'Set aside this project…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Set aside quillmark' });
    await userEvent.type(within(dialog).getByLabelText('Why'), 'Waiting for the API freeze');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Set aside' }));

    // The only urgent need left, so the secret is now the card, with a menu button of its own.
    await waitFor(() => {
      expect(screen.queryByText('Cache compiled templates')).toBeNull();
    });
    expect(more().closest('li')?.querySelector('h3')?.textContent).toBe(
      'A key about to be committed',
    );
    await waitFor(() => {
      expect(document.activeElement).toBe(more());
    });
  });
});

describe('what changes while the page is open', () => {
  const tinted = () =>
    [...document.querySelectorAll('.fresh')].map((row) => row.getAttribute('data-need'));

  it('tints an item that comes in, and nothing that was there when the page opened', async () => {
    server();
    renderPage(
      <>
        <OverviewPage />
        <Toaster />
      </>,
    );
    await loaded();
    expect(tinted()).toEqual([]);

    await userEvent.click(screen.getByRole('button', { name: 'More for 1 branch never pushed' }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Dismiss until it changes' }));
    await waitFor(() => {
      expect(screen.queryByText('1 branch never pushed')).toBeNull();
    });
    // Something left: nothing is new.
    expect(tinted()).toEqual([]);

    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => {
      expect(tinted()).toEqual(['push']);
    });
  });

  it('tints nothing that a filter brings in or takes away', async () => {
    server();
    renderPage(<OverviewPage />);
    await loaded();
    await userEvent.click(screen.getByRole('button', { name: 'quillmark, needs you soon' }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('1 thing needs you.');
    });
    expect(tinted()).toEqual([]);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    await waitFor(() => {
      expect(within(lane('Need you')).getAllByRole('listitem')).toHaveLength(3);
    });
    expect(tinted()).toEqual([]);
  });
});

describe('when there is little to show', () => {
  it('turns the first zone calm when nothing needs the user, and says when that was checked', async () => {
    server({
      ...FULL,
      needs: [],
      fleet: FULL.fleet.map((entry) => ({ ...entry, state: 'quiet', needs: 0 })),
    });
    renderPage(<OverviewPage />);
    expect((await loaded()).textContent).toBe('Nothing needs you. 2 are moving. 8 done this week.');
    const needs = lane('Need you');
    expect(within(needs).getByText('All clear.')).toBeDefined();
    expect(within(needs).getByText(/Checked 3 minutes ago\./)).toBeDefined();
    expect(lane('Moving')).toBeDefined();
  });

  it('leaves the zeros out of the sentence and draws nothing for an empty week', async () => {
    server({
      ...FULL,
      moving: [],
      done: [],
      week: WEEK.map((day) => ({ ...day, commits: 0, merged: 0, reviewed: 0 })),
    });
    renderPage(<OverviewPage />);
    expect((await loaded()).textContent).toBe("1 thing can't wait.");
    expect(within(lane('Moving')).getByText('Nothing in flight')).toBeDefined();
    expect(within(lane('Done this week')).getByText('The week has just begun')).toBeDefined();
    // No brick is drawn for a day on which nothing happened, and no key to bricks that are not there.
    expect(lane('Done this week').querySelectorAll('rect')).toHaveLength(0);
  });

  it('says that the first sync is running instead of claiming that nothing needs the user', async () => {
    server(
      { ...FULL, needs: [], moving: [], done: [], fleet: [] },
      { ...STATUS, state: 'syncing', lastSyncAt: null },
    );
    renderPage(<OverviewPage />);
    expect((await loaded()).textContent).toBe('No repositories yet');
    expect(screen.getByText(/The first sync is running/)).toBeDefined();
    expect(screen.queryByText('Nothing needs you.')).toBeNull();
  });

  it('passes on what the sync says is wrong', async () => {
    server(
      { ...FULL, needs: [], moving: [], done: [], fleet: [] },
      {
        ...STATUS,
        state: 'signed-out',
        lastSyncAt: null,
        problem: 'Not signed in to GitHub. Run "gh auth login".',
      },
    );
    renderPage(<OverviewPage />);
    await loaded();
    expect(screen.getByText('Not signed in to GitHub. Run "gh auth login".')).toBeDefined();
  });

  it('shows the shape of the page while the first answer is on its way', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => undefined)),
    );
    renderPage(<OverviewPage />);
    expect(screen.getByLabelText('Loading the overview').getAttribute('aria-busy')).toBe('true');
  });

  it('says so when the local server does not answer', async () => {
    fakeServer({});
    renderPage(<OverviewPage />);
    expect((await loaded()).textContent).toBe('repo-pulse is not answering');
  });
});

describe('movingSummary', () => {
  it('says what the count is made of', () => {
    expect(
      movingSummary([
        moving('a', { kind: 'agent-working' }),
        moving('b', { kind: 'ci-running' }),
        moving('c', { kind: 'ci-running' }),
        moving('d', { kind: 'ready-to-merge' }),
        moving('e', { kind: 'draft' }),
        moving('f', { kind: 'branch' }),
      ]),
    ).toBe('1 agent, 2 CI runs, 1 with other people, 2 of your own');
    expect(
      movingSummary([
        moving('a', { kind: 'mission-running' }),
        moving('b', { kind: 'mission-held' }),
        moving('c', { kind: 'agent-working' }),
      ]),
    ).toBe('2 missions, 1 agent');
    expect(movingSummary([])).toBe('Nothing in flight');
  });
});
