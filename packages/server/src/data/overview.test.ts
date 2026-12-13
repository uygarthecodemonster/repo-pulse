import { describe, expect, it } from 'vitest';
import { saveAgentEvent } from '../claude/live-store.js';
import { saveSession } from '../claude/session-store.js';
import { emptyTally } from '../claude/tally.js';
import { CONDUCTOR_URL, mission, seedConductor } from '../conductor/conductor.test-support.js';
import { takeMarks } from '../conductor/marks.js';
import { setItemState } from '../db/item-state.js';
import { openDatabase } from '../db/open.js';
import { writeSyncState } from '../db/sync-state.js';
import { saveClone } from '../git/clone-store.js';
import { saveRuns } from '../github/ci-runs.js';
import { saveCommits } from '../github/commit-store.js';
import { replaceRepos } from '../github/repo-store.js';
import { VIEWER_KEY } from '../github/sync-repos.js';
import { saveWork } from '../github/work-store.js';
import { clone, daysAgo, issue, NOW, pr, repo, run, VIEWER } from './data.test-support.js';
import { MAX_SESSIONS } from './agent-sessions.js';
import { loadAgents } from './load-agents.js';
import { recordNeeds } from './need-log.js';
import { cachedViewer, loadNeeds, loadOverview } from './overview.js';

const options = { now: NOW, timeZone: 'UTC' };

/** A cache with one repository of each kind of state. */
function cache() {
  const db = openDatabase(':memory:');
  writeSyncState(db, VIEWER_KEY, VIEWER, NOW);
  replaceRepos(db, [
    repo('tidewater/harbor-web'),
    repo('rowan-vale/atlas-cli'),
    repo('rowan-vale/tinycron', { pushedAt: daysAgo(200) }),
  ]);
  saveWork(db, [
    { kind: 'pr', item: pr({ id: 'conflict', mergeable: 'CONFLICTING' }) },
    {
      kind: 'pr',
      item: pr({ id: 'review', repository: { nameWithOwner: 'rowan-vale/atlas-cli' } }),
    },
    {
      kind: 'pr',
      item: pr({
        id: 'merged',
        state: 'MERGED',
        mergedAt: NOW.toISOString(),
        repository: { nameWithOwner: 'rowan-vale/atlas-cli' },
      }),
    },
    {
      kind: 'issue',
      item: issue({
        id: 'closed',
        state: 'CLOSED',
        closedAt: NOW.toISOString(),
        repository: { nameWithOwner: 'tidewater/harbor-web' },
      }),
    },
  ]);
  saveClone(db, clone({ path: '/code/scratch', name: 'scratch', repoId: null, hasRemote: false }));
  saveRuns(db, [
    run({ id: 1, status: 'in_progress', conclusion: null, run_started_at: NOW.toISOString() }),
  ]);
  saveCommits(db, [
    { repo: 'rowan-vale/atlas-cli', oid: 'c1', at: NOW.toISOString(), additions: 1, deletions: 1 },
    { repo: 'tidewater/harbor-web', oid: 'c2', at: NOW.toISOString(), additions: 1, deletions: 1 },
    { repo: 'rowan-vale/atlas-cli', oid: 'old', at: daysAgo(20), additions: 1, deletions: 1 },
  ]);
  return db;
}

describe('cachedViewer', () => {
  it('is null before the first sync', () => {
    const db = openDatabase(':memory:');
    expect(cachedViewer(db)).toBeNull();
    writeSyncState(db, VIEWER_KEY, '', NOW);
    expect(cachedViewer(db)).toBeNull();
  });
});

describe('loadOverview', () => {
  it('is empty, with a full week and no tiles, for an empty cache', () => {
    const overview = loadOverview(openDatabase(':memory:'), options);
    expect(overview).toMatchObject({ needs: [], moving: [], done: [], fleet: [], hidden: 0 });
    expect(overview.week).toHaveLength(7);
  });

  it('puts every item in exactly one of the three states', () => {
    const overview = loadOverview(cache(), options);
    expect(overview.needs.map((need) => need.id)).toEqual(['conflict:conflict']);
    expect(overview.moving.map((item) => item.id)).toEqual(['ci-running:1', 'pr:review']);
    expect(overview.done.map((item) => item.id).sort()).toEqual(['closed:closed', 'merged:merged']);
    expect(overview.week[0]).toMatchObject({ day: '2026-03-09', commits: 2, merged: 1, closed: 1 });
    expect(overview.fleet.map((tile) => [tile.name, tile.state])).toEqual([
      ['harbor-web', 'soon'],
      ['atlas-cli', 'moving'],
      ['scratch', 'quiet'],
      ['tinycron', 'asleep'],
    ]);
  });

  it('shows an agent that waits under needs, and one at work under moving', () => {
    const db = openDatabase(':memory:');
    saveClone(db, clone({ path: '/work/atlas-cli' }));
    const minutesAgo = (minutes: number) =>
      new Date(NOW.getTime() - minutes * 60_000).toISOString();
    const session = (id: string, lastAt: string) => {
      saveSession(db, {
        file: `/claude/projects/x/${id}.jsonl`,
        id,
        size: 1,
        modifiedMs: 1,
        readTo: 1,
        withTitles: false,
        tally: {
          ...emptyTally(),
          cwd: '/work/atlas-cli/src',
          startedAt: minutesAgo(60),
          lastAt,
          last: 'tool-use',
          tools: { Bash: 2 },
          spans: [{ from: minutesAgo(60), to: lastAt, cwd: '/work/atlas-cli/src' }],
        },
      });
    };
    session('asking', minutesAgo(10));
    session('busy', minutesAgo(1));
    session('quiet', minutesAgo(45));
    saveAgentEvent(
      db,
      { event: 'waiting', session: 'asking', cwd: '/work/atlas-cli/src' },
      new Date(minutesAgo(9)),
    );
    // A hook that spoke long ago of a session that has moved on since.
    saveAgentEvent(
      db,
      { event: 'waiting', session: 'busy', cwd: '/work/atlas-cli/src' },
      new Date(minutesAgo(30)),
    );

    const overview = loadOverview(db, { now: NOW, timeZone: 'UTC' });
    expect(overview.needs.map((need) => [need.id, need.repo, need.since])).toEqual([
      ['agent-waiting:asking', 'rowan-vale/atlas-cli', minutesAgo(9)],
    ]);
    expect(overview.moving.map((item) => [item.id, item.detail])).toEqual([
      ['agent-working:busy', '2 tool calls so far'],
    ]);
    expect(overview.fleet.find((tile) => tile.repo === 'rowan-vale/atlas-cli')).toMatchObject({
      state: 'now',
      needs: 1,
    });
  });

  it('leaves the sessions of a team Conductor is live for to the team', () => {
    const minutesAgo = (minutes: number) =>
      new Date(NOW.getTime() - minutes * 60_000).toISOString();
    const seeded = (readAt: string) => {
      const db = openDatabase(':memory:');
      saveClone(db, clone({ path: '/work/atlas-cli' }));
      for (const [id, lastAt, mission] of [
        ['asking', minutesAgo(10), 'm-1'],
        ['busy', minutesAgo(1), 'm-1'],
        ['elsewhere', minutesAgo(1), 'm-unknown'],
      ] as const) {
        saveSession(db, {
          file: `/claude/projects/x/${id}.jsonl`,
          id,
          size: 1,
          modifiedMs: 1,
          readTo: 1,
          withTitles: false,
          tally: {
            ...emptyTally(),
            cwd: '/work/atlas-cli/src',
            startedAt: minutesAgo(60),
            lastAt,
            last: 'tool-use',
            tools: { Bash: 2 },
            spans: [{ from: minutesAgo(60), to: lastAt, cwd: '/work/atlas-cli/src' }],
          },
        });
        const mark = { contract: 1, mission, agent: null, parent: null, depth: null, name: null };
        takeMarks(
          db,
          { event: 'active', session: id, cwd: null, conductor: { ...mark, project: null } },
          '',
          new Date(lastAt),
        );
      }
      saveAgentEvent(
        db,
        { event: 'waiting', session: 'asking', cwd: '/work/atlas-cli/src' },
        new Date(minutesAgo(9)),
      );
      seedConductor(db, {
        readAt,
        missions: [
          mission('m-1', readAt, {
            repo: 'rowan-vale/atlas-cli',
            link: `${CONDUCTOR_URL}/missions/m-1?tab=team`,
          }),
        ],
      });
      return loadOverview(db, options);
    };

    // Live, the team's own items say what it does; a session of a mission it does not know is any agent.
    const live = seeded(NOW.toISOString());
    expect(live.needs.map((need) => need.id)).toEqual([]);
    expect(live.moving.map((item) => item.id).sort()).toEqual([
      'agent-working:elsewhere',
      'mission-running:m-1',
    ]);
    // Not live, nothing says what the team waits for: its sessions speak for themselves.
    const stale = seeded(minutesAgo(10));
    expect(stale.needs.map((need) => need.id)).toEqual(['agent-waiting:asking']);
    expect(stale.moving.map((item) => item.id).sort()).toEqual([
      'agent-working:busy',
      'agent-working:elsewhere',
    ]);
    // Each still leads to its mission in Conductor: by the link Conductor gave it, else its fixed page.
    expect(stale.needs[0]?.more).toContainEqual({
      label: 'Open mission',
      method: 'link',
      target: `${CONDUCTOR_URL}/missions/m-1?tab=team`,
    });
    expect(
      stale.moving
        .map((item) => [item.id, item.url])
        .sort(([a], [b]) => String(a).localeCompare(String(b))),
    ).toEqual([
      ['agent-working:busy', `${CONDUCTOR_URL}/missions/m-1?tab=team`],
      ['agent-working:elsewhere', `${CONDUCTOR_URL}/missions/m-unknown`],
    ]);
  });

  it('never lets a team’s sessions take the place of the user’s own', () => {
    const minutesAgo = (minutes: number) =>
      new Date(NOW.getTime() - minutes * 60_000).toISOString();
    const db = openDatabase(':memory:');
    saveClone(db, clone({ path: '/work/atlas-cli' }));
    const team = Array.from({ length: MAX_SESSIONS + 1 }, (_, index) => `team-${String(index)}`);
    for (const id of [...team, 'own', 'asking']) {
      const lastAt = minutesAgo(id === 'own' ? 2 : 1);
      saveSession(db, {
        file: `/claude/projects/x/${id}.jsonl`,
        id,
        size: 1,
        modifiedMs: 1,
        readTo: 1,
        withTitles: false,
        tally: {
          ...emptyTally(),
          cwd: '/work/atlas-cli',
          startedAt: minutesAgo(60),
          lastAt,
          last: 'tool-use',
          spans: [{ from: minutesAgo(60), to: lastAt, cwd: '/work/atlas-cli' }],
        },
      });
      if (id === 'own') continue;
      const mark = { contract: 1, mission: 'm-1', agent: null, parent: null, depth: null };
      takeMarks(
        db,
        {
          event: 'active',
          session: id,
          cwd: null,
          conductor: { ...mark, name: null, project: null },
        },
        '',
        new Date(lastAt),
      );
    }
    saveAgentEvent(db, { event: 'waiting', session: 'asking', cwd: null }, new Date(minutesAgo(1)));
    const readAt = NOW.toISOString();
    seedConductor(db, {
      readAt,
      missions: [mission('m-1', readAt, { repo: 'rowan-vale/atlas-cli' })],
    });

    const overview = loadOverview(db, options);
    expect(overview.needs.map((need) => need.id)).toEqual([]);
    expect(overview.moving.map((item) => item.id).sort()).toEqual([
      'agent-working:own',
      'mission-running:m-1',
    ]);
    // The Agents view, and the tools that read it, say the same.
    expect(loadAgents(db, NOW, 'UTC').sessions.map((session) => session.id)).toEqual(['own']);
  });

  it('hides what the user put away, without letting it reappear as moving', () => {
    const db = cache();
    setItemState(db, 'conflict:conflict', null, NOW);
    const overview = loadOverview(db, options);
    expect(overview.needs).toEqual([]);
    expect(overview.hidden).toBe(1);
    expect(overview.moving.map((item) => item.id)).not.toContain('pr:conflict');
    expect(overview.fleet.find((tile) => tile.name === 'harbor-web')?.state).toBe('quiet');
    expect(loadNeeds(db, NOW, 'UTC')).toHaveLength(1);
  });

  it('shows cleared problems as done', () => {
    const db = cache();
    recordNeeds(db, loadNeeds(db, NOW, 'UTC'), new Date(NOW.getTime() - 3_600_000));
    saveWork(db, [{ kind: 'pr', item: pr({ id: 'conflict' }) }]);
    recordNeeds(db, loadNeeds(db, NOW, 'UTC'), NOW);
    const overview = loadOverview(db, options);
    expect(overview.done.map((item) => item.kind)).toContain('resolved');
    expect(overview.week[0]?.resolved).toBe(1);
  });

  it('filters the lanes to one repository and keeps the fleet whole', () => {
    const overview = loadOverview(cache(), { ...options, repo: 'rowan-vale/atlas-cli' });
    expect(overview.needs).toEqual([]);
    expect(overview.moving.map((item) => item.id)).toEqual(['ci-running:1', 'pr:review']);
    expect(overview.done.map((item) => item.id)).toEqual(['merged:merged']);
    expect(overview.week[0]).toMatchObject({ commits: 1, merged: 1, closed: 0 });
    expect(overview.fleet).toHaveLength(4);
  });

  it("moves Conductor's teams while it is live, and keeps what they finished as history", () => {
    const minutesAgo = (minutes: number) =>
      new Date(NOW.getTime() - minutes * 60_000).toISOString();
    const harbor = { repo: 'tidewater/harbor-web', project: 'tidewater/harbor-web' };
    const seeded = (readAt: string) => {
      const db = cache();
      const budgets = mission('x', readAt).budgets;
      seedConductor(db, {
        readAt,
        missions: [
          mission('m-run', readAt, {
            ...harbor,
            name: 'Search index',
            budgets: { ...budgets, liveAgents: { used: 3, limit: 12 } },
          }),
          mission('m-stalled', readAt, {
            ...harbor,
            stalled: true,
            lastProgressAt: minutesAgo(30),
          }),
          mission('m-done', readAt, {
            ...harbor,
            name: 'Lint rules',
            state: 'completed',
            endedAt: minutesAgo(60),
            result: {
              outcome: 'merged',
              reason: null,
              gaps: 0,
              branch: null,
              base: null,
              filesChanged: null,
              additions: null,
              deletions: null,
              checks: null,
              spendUsd: null,
              endedAt: minutesAgo(50),
              link: `${CONDUCTOR_URL}/missions/m-done/result`,
            },
          }),
        ],
      });
      return db;
    };

    const live = loadOverview(seeded(minutesAgo(0)), options);
    // The stalled team needs the user, so it is not also moving.
    expect(live.needs.map((need) => need.id)).toContain('mission-stalled:m-stalled');
    expect(live.moving.map((item) => item.id)).toEqual([
      'mission-running:m-run',
      'ci-running:1',
      'pr:review',
    ]);
    expect(live.moving[0]).toMatchObject({ title: 'Search index', team: '/agents#mission-m-run' });
    expect(live.done.map((item) => item.id)).toContain('mission:m-done');
    expect(live.week[0]?.mission).toBe(1);
    expect(live.fleet.find((tile) => tile.name === 'harbor-web')?.agents).toBe(3);

    // Read ten minutes ago: no team moves and no agent is counted, but what was finished stays done.
    const old = loadOverview(seeded(minutesAgo(10)), options);
    expect(old.moving.map((item) => item.kind)).not.toContain('mission-running');
    expect(old.done.map((item) => item.id)).toContain('mission:m-done');
    expect(old.fleet.find((tile) => tile.name === 'harbor-web')?.agents).toBe(0);
  });

  it('shows every team as held while everything is on hold, with no agents at work', () => {
    const db = cache();
    const readAt = NOW.toISOString();
    const budgets = mission('x', readAt).budgets;
    seedConductor(db, {
      readAt,
      onHold: true,
      missions: [
        mission('m-run', readAt, {
          repo: 'tidewater/harbor-web',
          project: 'tidewater/harbor-web',
          budgets: { ...budgets, liveAgents: { used: 3, limit: 12 } },
        }),
      ],
    });
    const overview = loadOverview(db, options);
    expect(overview.moving.find((item) => item.id === 'mission-held:m-run')).toMatchObject({
      detail: 'Everything is on hold in Conductor',
      progress: null,
    });
    expect(overview.moving.map((item) => item.kind)).not.toContain('mission-running');
    expect(overview.fleet.find((tile) => tile.name === 'harbor-web')?.agents).toBe(0);
  });

  it('uses the current time and the machine’s time zone by default', () => {
    expect(loadOverview(cache()).week).toHaveLength(7);
  });
});
