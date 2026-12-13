import { describe, expect, it } from 'vitest';
import { unclaimedSessions } from '@repo-pulse/shared';
import type { StoredSession } from '../claude/session-store.js';
import { emptyTally, type Tally } from '../claude/tally.js';
import {
  buildAgents,
  cloneOfFolder,
  folderName,
  isAgentCommit,
  MAX_SESSIONS,
  sessionState,
  type AgentsInput,
} from './agents.js';
import type { SessionMark } from '../conductor/marks.js';
import { isClaimed, knownRepos, sessionPlacer } from './agent-sessions.js';
import { agent, clone, NOW, repo } from './data.test-support.js';

const MINUTE = 60_000;
/** Minutes before the moment the tests happen at: Monday 9 March 2026, 10:00 UTC. */
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * MINUTE).toISOString();
const DAY = 24 * 60;

function session(id: string, tally: Partial<Tally>): StoredSession {
  const spans = tally.spans ?? [];
  return {
    file: `/claude/projects/x/${id}.jsonl`,
    id,
    size: 1,
    modifiedMs: 1,
    readTo: 1,
    withTitles: false,
    tally: {
      ...emptyTally(),
      cwd: spans.at(-1)?.cwd ?? '/work/harbor-web',
      startedAt: spans[0]?.from ?? ago(10),
      lastAt: spans.at(-1)?.to ?? ago(10),
      last: 'end-turn',
      ...tally,
    },
  };
}

const HARBOR = clone({
  path: '/work/harbor-web',
  name: 'harbor-web',
  repoId: 'tidewater/harbor-web',
});
const NOTES = clone({ path: '/work/notes', name: 'notes', repoId: null });

function build(changes: Partial<AgentsInput>) {
  return buildAgents({
    enabled: true,
    unrecognised: 0,
    sessions: [],
    clones: [HARBOR, NOTES],
    commits: [],
    now: NOW,
    timeZone: 'UTC',
    ...changes,
  });
}

describe('sessionState', () => {
  it('reads the state from what the transcript says, and never takes silence for done', () => {
    expect(sessionState({ last: 'end-turn', lastAt: ago(600) }, NOW)).toBe('done');
    expect(sessionState({ last: 'error', lastAt: ago(1) }, NOW)).toBe('failed');
    expect(sessionState({ last: 'tool-use', lastAt: ago(1) }, NOW)).toBe('working');
    expect(sessionState({ last: 'prompt', lastAt: ago(3) }, NOW)).toBe('working');
    expect(sessionState({ last: 'tool-use', lastAt: ago(4) }, NOW)).toBe('unknown');
    expect(sessionState({ last: 'answer', lastAt: ago(90) }, NOW)).toBe('unknown');
    expect(sessionState({ last: null, lastAt: null }, NOW)).toBe('unknown');
  });
});

describe('sessionState with a hook', () => {
  const quiet = { last: 'tool-use' as const, lastAt: ago(30) };

  it('believes a hook until the transcript shows the session moved on', () => {
    expect(sessionState(quiet, NOW, { event: 'waiting', at: ago(29) })).toBe('waiting');
    // The hook and the entry it follows are written within the same moment.
    expect(sessionState(quiet, NOW, { event: 'waiting', at: ago(30.02) })).toBe('waiting');
    // The user answered, and the session wrote on.
    expect(
      sessionState({ last: 'tool-result', lastAt: ago(1) }, NOW, { event: 'waiting', at: ago(29) }),
    ).toBe('working');
    expect(
      sessionState({ last: 'end-turn', lastAt: ago(1) }, NOW, { event: 'waiting', at: ago(29) }),
    ).toBe('done');
  });

  it('stops taking a session to be waiting when it was never heard of again', () => {
    expect(
      sessionState({ last: 'tool-use', lastAt: ago(800) }, NOW, { event: 'waiting', at: ago(719) }),
    ).toBe('waiting');
    expect(
      sessionState({ last: 'tool-use', lastAt: ago(800) }, NOW, { event: 'waiting', at: ago(721) }),
    ).toBe('unknown');
  });

  it('knows a session stopped or ran a command before the transcript says so', () => {
    expect(sessionState(quiet, NOW, { event: 'stopped', at: ago(20) })).toBe('done');
    expect(
      sessionState({ last: 'error', lastAt: ago(30) }, NOW, { event: 'stopped', at: ago(20) }),
    ).toBe('failed');
    expect(sessionState(quiet, NOW, { event: 'active', at: ago(2) })).toBe('working');
    expect(sessionState(quiet, NOW, { event: 'active', at: ago(20) })).toBe('unknown');
    expect(sessionState(quiet, NOW, { event: 'started', at: ago(1) })).toBe('unknown');
    expect(sessionState({ last: null, lastAt: null }, NOW, { event: 'waiting', at: ago(1) })).toBe(
      'waiting',
    );
  });
});

describe('cloneOfFolder', () => {
  const windows = clone({ path: 'C:\\Code\\Atlas-CLI', repoId: 'rowan-vale/atlas-cli' });
  const inner = clone({ path: '/work/harbor-web/vendor/tide', repoId: 'tidewater/tide' });

  it('finds the clone a folder is, or lies inside', () => {
    expect(cloneOfFolder([HARBOR], '/work/harbor-web')).toBe(HARBOR);
    expect(cloneOfFolder([HARBOR], '/work/harbor-web/src/search/')).toBe(HARBOR);
    expect(cloneOfFolder([HARBOR], '/work/harbor-web/.claude/worktrees/fix-search')).toBe(HARBOR);
    expect(cloneOfFolder([HARBOR], '/work/harbor-web-old')).toBeNull();
    expect(cloneOfFolder([HARBOR], '/work')).toBeNull();
    expect(cloneOfFolder([HARBOR], null)).toBeNull();
  });

  it('takes the innermost clone, and does not mind how a Windows path is spelled', () => {
    expect(cloneOfFolder([HARBOR, inner], '/work/harbor-web/vendor/tide/src')).toBe(inner);
    expect(cloneOfFolder([inner, HARBOR], '/work/harbor-web/vendor')).toBe(HARBOR);
    expect(cloneOfFolder([windows], 'c:/code/atlas-cli/docs')).toBe(windows);
    expect(cloneOfFolder([windows], 'C:\\Code\\atlas-cli')).toBe(windows);
    // Elsewhere, case matters.
    expect(cloneOfFolder([HARBOR], '/work/Harbor-Web')).toBeNull();
  });

  it('names a folder by its last part', () => {
    expect(folderName('C:\\Code\\Atlas-CLI\\')).toBe('atlas-cli');
    expect(folderName('/work/harbor-web')).toBe('harbor-web');
  });
});

describe('buildAgents', () => {
  it('describes a session with metadata only', () => {
    const agents = build({
      sessions: [
        session('one', {
          spans: [
            { from: ago(60), to: ago(50), cwd: '/work/harbor-web' },
            { from: ago(30), to: ago(10), cwd: '/work/harbor-web/src' },
          ],
          branch: 'feature/search',
          turns: 4,
          tools: { Bash: 9, Read: 12, Edit: 3, Grep: 3, Write: 1, Glob: 1 },
          tokens: { input: 100, output: 50, cacheRead: 1000, cacheWrite: 200 },
          pending: { id: 'm', tokens: { input: 1, output: 2, cacheRead: 0, cacheWrite: 0 } },
          commits: [ago(20), ago(12)],
        }),
      ],
    });
    expect(agents.sessions).toEqual([
      {
        id: 'one',
        state: 'done',
        repo: 'tidewater/harbor-web',
        name: 'harbor-web',
        folder: '/work/harbor-web/src',
        branch: 'feature/search',
        startedAt: ago(60),
        lastAt: ago(10),
        waitingSince: null,
        activeSince: ago(30),
        activeMs: 30 * MINUTE,
        turns: 4,
        toolCalls: 29,
        tools: [
          { name: 'Read', count: 12 },
          { name: 'Bash', count: 9 },
          { name: 'Edit', count: 3 },
          { name: 'Grep', count: 3 },
          { name: 'Glob', count: 1 },
        ],
        tokens: { input: 1301, output: 52 },
        commits: 2,
        title: null,
        resume: 'claude --resume one',
        editor: 'vscode://file//work/harbor-web/src',
        mission: null,
      },
    ]);
    expect(agents).toMatchObject({ enabled: true, unrecognised: 0 });
  });

  it('names a session by its folder when it is in no known clone', () => {
    const agents = build({
      sessions: [
        session('local', { spans: [{ from: ago(9), to: ago(8), cwd: '/work/notes/drafts' }] }),
        session('lost', { spans: [{ from: ago(7), to: ago(6), cwd: '/tmp/scratch' }] }),
        session('nowhere', { cwd: null, spans: [{ from: ago(5), to: ago(4), cwd: null }] }),
      ],
    });
    expect(
      agents.sessions.map((entry) => [entry.id, entry.repo, entry.name, entry.tokens]),
    ).toEqual([
      ['nowhere', null, 'Unknown folder', null],
      ['lost', null, 'scratch', null],
      ['local', 'local:/work/notes', 'notes', null],
    ]);
  });

  it('lists the sessions at work first, then the rest by time, and only the last week', () => {
    const agents = build({
      sessions: [
        session('done-now', { lastAt: ago(1), last: 'end-turn' }),
        session('working', { lastAt: ago(2), last: 'tool-use' }),
        session('failed', { lastAt: ago(30), last: 'error' }),
        session('quiet', { lastAt: ago(90), last: 'tool-use' }),
        session('old', { lastAt: ago(8 * DAY) }),
        session('empty', { startedAt: null, lastAt: null }),
      ],
    });
    expect(agents.sessions.map((entry) => [entry.id, entry.state])).toEqual([
      ['working', 'working'],
      ['done-now', 'done'],
      ['failed', 'failed'],
      ['quiet', 'unknown'],
    ]);
    const many = Array.from({ length: MAX_SESSIONS + 5 }, (_, index) =>
      session(`s${String(index)}`, { lastAt: ago(index + 10) }),
    );
    expect(build({ sessions: many }).sessions).toHaveLength(MAX_SESSIONS);
  });

  it('puts a session that waits for the user on top, with since when', () => {
    const agents = build({
      sessions: [
        session('working', { lastAt: ago(1), last: 'tool-use' }),
        session('asking', { lastAt: ago(40), last: 'tool-use' }),
      ],
      live: [
        { event: 'waiting', session: 'asking', at: ago(39), cwd: '/work/harbor-web' },
        // A session whose transcript has not been read yet.
        { event: 'waiting', session: 'brand-new', at: ago(5), cwd: '/work/notes/drafts' },
        { event: 'stopped', session: 'working', at: ago(50), cwd: '/work/harbor-web' },
      ],
    });
    expect(
      agents.sessions.map((entry) => [entry.id, entry.state, entry.waitingSince, entry.name]),
    ).toEqual([
      ['brand-new', 'waiting', ago(5), 'notes'],
      ['asking', 'waiting', ago(39), 'harbor-web'],
      ['working', 'working', null, 'harbor-web'],
    ]);
    expect(agents.sessions[0]).toMatchObject({ turns: 0, toolCalls: 0, activeMs: 0, tokens: null });
  });

  it('adds up agent hours and sessions per week of the user’s calendar', () => {
    const agents = build({
      sessions: [
        session('a', {
          spans: [
            // Monday 9 March, this week.
            { from: ago(120), to: ago(30), cwd: '/work/harbor-web' },
            // Sunday 8 March, last week.
            { from: ago(DAY + 60), to: ago(DAY + 30), cwd: '/work/harbor-web' },
          ],
        }),
        session('b', { spans: [{ from: ago(DAY + 600), to: ago(DAY + 540), cwd: '/work/notes' }] }),
        session('ancient', {
          spans: [{ from: ago(100 * DAY), to: ago(100 * DAY - 60), cwd: null }],
        }),
      ],
    });
    expect(agents.weeks).toHaveLength(12);
    expect(agents.weeks.at(-1)).toMatchObject({ week: '2026-03-09', hours: 1.5, sessions: 1 });
    expect(agents.weeks.at(-2)).toMatchObject({ week: '2026-03-02', hours: 1.5, sessions: 2 });
    expect(agents.weeks[0]).toMatchObject({ week: '2025-12-22', hours: 0, sessions: 0 });

    // The same moment is Tuesday in Auckland, so Sunday evening's work is in this week there.
    const auckland = build({
      timeZone: 'Pacific/Auckland',
      sessions: [session('late', { spans: [{ from: ago(13 * 60), to: ago(12 * 60), cwd: null }] })],
    });
    expect(auckland.weeks.at(-1)).toMatchObject({ week: '2026-03-09', hours: 1 });
  });

  it('splits the user’s commits into likely agent-made and other', () => {
    const commit = (repo: string, minutes: number) => ({
      repo,
      oid: `${repo}-${String(minutes)}`,
      at: ago(minutes),
      additions: 1,
      deletions: 0,
    });
    const agents = build({
      sessions: [
        session('a', {
          spans: [
            { from: ago(300), to: ago(240), cwd: '/work/harbor-web' },
            { from: ago(100), to: ago(90), cwd: '/work/notes' },
          ],
          commits: [ago(95)],
        }),
        // It ran git commit, and the answer of the tool came long after: outside every span.
        session('b', {
          spans: [{ from: ago(60), to: ago(50), cwd: '/work/harbor-web' }],
          commits: [ago(20)],
        }),
      ],
      commits: [
        commit('tidewater/harbor-web', 250), // while the agent was active there
        commit('tidewater/harbor-web', 238.5), // a moment after it stopped
        commit('tidewater/harbor-web', 200), // by hand
        commit('tidewater/harbor-web', 19), // right after its git commit
        commit('tidewater/harbor-web', 95), // the agent was in another repository then
        commit('local:/work/notes', 94.5), // the commit the agent made there
        commit('rowan-vale/atlas-cli', 250), // no agent ever worked there
        commit('tidewater/harbor-web', 100 * DAY), // before the twelve weeks
      ],
    });
    expect(agents.weeks.at(-1)).toMatchObject({ agentCommits: 4, otherCommits: 3 });
    expect(isAgentCommit(undefined, ago(1))).toBe(false);
  });

  it('draws a row per place on the timeline of the last week, most active first', () => {
    const agents = build({
      sessions: [
        session('a', {
          spans: [
            { from: ago(8 * DAY), to: ago(8 * DAY - 30), cwd: '/work/harbor-web' },
            { from: ago(7 * DAY + 30), to: ago(7 * DAY - 30), cwd: '/work/harbor-web' },
            { from: ago(120), to: ago(60), cwd: '/work/harbor-web/src' },
            { from: ago(50), to: ago(20), cwd: '/tmp/scratch' },
          ],
        }),
        session('b', { spans: [{ from: ago(200), to: ago(140), cwd: '/work/harbor-web' }] }),
        session('c', { spans: [{ from: ago(15), to: ago(5), cwd: '/tmp/other' }] }),
      ],
    });
    expect(agents.timeline).toEqual({
      from: ago(7 * DAY),
      to: NOW.toISOString(),
      rows: [
        {
          repo: 'tidewater/harbor-web',
          name: 'harbor-web',
          hours: 2.5,
          sessions: 2,
          lastAt: ago(60),
          spans: [
            { from: ago(7 * DAY), to: ago(7 * DAY - 30) },
            { from: ago(200), to: ago(140) },
            { from: ago(120), to: ago(60) },
          ],
        },
        {
          repo: null,
          name: 'scratch',
          hours: 0.5,
          sessions: 1,
          lastAt: ago(20),
          spans: [{ from: ago(50), to: ago(20) }],
        },
        {
          repo: null,
          name: 'other',
          hours: 0.2,
          sessions: 1,
          lastAt: ago(5),
          spans: [{ from: ago(15), to: ago(5) }],
        },
      ],
    });
  });
});

const WORKTREE = '/home/rowan/.conductor/worktrees/harbor-web/m-7f3a/lead';

/** Conductor's marks on a session, as the cache keeps them. Invented values. */
function mark(session: string, changes: Partial<SessionMark> = {}): SessionMark {
  return {
    session,
    source: 'hook',
    mission: 'm-7f3a',
    agent: 'a-1',
    parent: null,
    depth: 1,
    name: 'lead',
    project: 'tidewater/harbor-web',
    slug: 'harbor-web',
    at: ago(5),
    ...changes,
  };
}

describe('placing Conductor’s sessions', () => {
  const repos = knownRepos(
    [repo('tidewater/harbor-web'), repo('fernhill-labs/notes'), repo('rowan-vale/notes')],
    [HARBOR, NOTES, clone({ path: '/work/lantern', repoId: 'rowan-vale/lantern' })],
  );

  it('knows each repository once, from GitHub and from clones', () => {
    expect(repos.map((known) => known.id)).toEqual([
      'tidewater/harbor-web',
      'fernhill-labs/notes',
      'rowan-vale/notes',
      'rowan-vale/lantern',
    ]);
    expect(repos.at(-1)).toEqual({ id: 'rowan-vale/lantern', name: 'lantern' });
  });

  it('places a marked session by its project, then by its worktree’s name, then by its folder', () => {
    const marks = new Map([
      ['by-project', mark('by-project', { project: 'TideWater/Harbor-Web', slug: null })],
      ['by-slug', mark('by-slug', { project: 'tidewater/elsewhere', slug: 'Lantern' })],
      ['two-named', mark('two-named', { project: null, slug: 'notes' })],
      ['nothing', mark('nothing', { project: null, slug: null })],
    ]);
    const placeOf = sessionPlacer({ clones: [HARBOR, NOTES], repos, marks });
    expect(placeOf('by-project', WORKTREE)).toEqual({
      repo: 'tidewater/harbor-web',
      name: 'harbor-web',
    });
    expect(placeOf('by-slug', WORKTREE)).toEqual({ repo: 'rowan-vale/lantern', name: 'lantern' });
    // Two repositories share the name: the folder decides, as for any session.
    expect(placeOf('two-named', '/work/notes/src')).toEqual({
      repo: 'local:/work/notes',
      name: 'notes',
    });
    expect(placeOf('nothing', WORKTREE)).toEqual({ repo: null, name: 'lead' });
    // A session without marks is placed by its folder.
    expect(placeOf('plain', '/work/harbor-web')).toEqual({
      repo: 'tidewater/harbor-web',
      name: 'harbor-web',
    });
  });

  it('counts a team’s session for its project on the timeline, and says its mission', () => {
    const agents = build({
      sessions: [session('m', { spans: [{ from: ago(60), to: ago(30), cwd: WORKTREE }] })],
      repos,
      marks: new Map([['m', mark('m', { parent: 'a-0', depth: 2 })]]),
    });
    expect(agents.timeline.rows.map((row) => row.repo)).toEqual(['tidewater/harbor-web']);
    // It is shown with its team, not with the user's own.
    expect(agents.sessions).toEqual([]);
    expect(agents.swarms.flatMap((swarm) => swarm.sessions)).toMatchObject([
      {
        id: 'm',
        repo: 'tidewater/harbor-web',
        mission: { id: 'm-7f3a', agent: 'a-1', parent: 'a-0', name: 'lead', depth: 2 },
      },
    ]);
  });

  it('lists a team’s sessions with the team, and never lets them take the place of the user’s', () => {
    const team = Array.from({ length: MAX_SESSIONS + 5 }, (_, index) =>
      session(`t${String(index)}`, { lastAt: ago(1), last: 'tool-use' }),
    );
    const sessions = [
      ...team,
      session('claimed', { lastAt: ago(1), last: 'tool-use' }),
      session('own', { lastAt: ago(2), last: 'tool-use' }),
    ];
    const marks = new Map([
      ...team.map(({ id }) => [id, mark(id, { mission: 'm-9b20' })] as const),
      ['claimed', mark('claimed')],
    ]);
    const agents = build({ sessions, repos, marks, claiming: new Set(['m-7f3a']) });
    expect(agents.sessions.map((entry) => entry.id)).toEqual(['own']);
    const teams = new Map(agents.swarms.map((swarm) => [swarm.id, swarm]));
    expect(teams.get('m-9b20')?.sessions).toHaveLength(MAX_SESSIONS);
    expect(teams.get('m-9b20')?.claimed).toBe(false);
    expect(teams.get('m-7f3a')).toMatchObject({ claimed: true, sessions: [{ id: 'claimed' }] });
    // What speaks for itself: the user's own, and a team's that its team does not speak for.
    const unclaimed = unclaimedSessions(agents).map((entry) => entry.id);
    expect(unclaimed).toContain('own');
    expect(unclaimed).not.toContain('claimed');
    // Working, the user's own session comes after the team's newer ones, as any session would.
    expect(unclaimed.at(-1)).toBe('own');
  });

  it('takes a session as its team’s only while its mission claims it', () => {
    const marked = agent({
      mission: { id: 'm-7f3a', agent: null, parent: null, name: null, depth: null },
    });
    expect(isClaimed(marked, new Set(['m-7f3a']))).toBe(true);
    expect(isClaimed(marked, new Set(['m-9b20']))).toBe(false);
    expect(isClaimed(marked, new Set())).toBe(false);
    expect(isClaimed(agent(), new Set(['m-7f3a']))).toBe(false);
  });
});
