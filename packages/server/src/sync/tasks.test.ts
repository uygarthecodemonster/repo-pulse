import path from 'node:path';
import type { Config } from '@repo-pulse/shared';
import { afterAll, describe, expect, it } from 'vitest';
import { at, ClaudeDir, prompt } from '../claude/claude.test-support.js';
import { listSessions, saveSession } from '../claude/session-store.js';
import { emptyTally } from '../claude/tally.js';
import { listMarks, takeMarks } from '../conductor/marks.js';
import { readConductorStatus } from '../conductor/status.js';
import { defaultConfig } from '../config/schema.js';
import { openDatabase } from '../db/open.js';
import { listClones } from '../git/clone-store.js';
import { TempRepos } from '../git/temp-repo.test-support.js';
import { listRuns, mapRun, saveRuns } from '../github/ci-runs.js';
import { runNode } from '../github/ci.test-support.js';
import { listCommits } from '../github/commit-store.js';
import { listEvents, saveEvents } from '../github/events.js';
import { fakeGitHub, type GraphqlCall, type RestCall } from '../github/github.test-support.js';
import { listRepos } from '../github/repo-store.js';
import { repoNode } from '../github/repos.test-support.js';
import { GitHubSession } from '../github/session.js';
import { Secret } from '../github/token.js';
import { listPullRequests } from '../github/work-store.js';
import { prNode } from '../github/work.test-support.js';
import { activeRepos, createSyncTasks, MAX_ACTIVE_REPOS } from './tasks.js';

const NOW = new Date('2026-03-09T10:00:00.000Z');
const now = () => NOW;
const DAY = 24 * 60 * 60 * 1000;
const repos = new TempRepos();
const empty = path.join(repos.root, 'projects');
afterAll(() => repos.remove());

const repo = (nameWithOwner: string, pushedAt: string | null) => {
  const [owner = '', name = ''] = nameWithOwner.split('/');
  return repoNode({ nameWithOwner, name, owner: { login: owner, __typename: 'User' }, pushedAt });
};
const page = <T>(nodes: T[]) => ({ pageInfo: { hasNextPage: false, endCursor: null }, nodes });

/** A GitHub that knows three repositories, one open pull request, one run, one event and one commit. */
function world() {
  const graphql = (call: GraphqlCall) => {
    if (call.query.includes('ViewerRepos')) {
      return {
        viewer: {
          login: 'rowan-vale',
          repositories: page([
            repo('rowan-vale/atlas-cli', '2026-03-08T10:00:00Z'),
            repo('rowan-vale/tinycron', '2026-01-01T10:00:00Z'),
            repo('rowan-vale/old-notes', '2024-01-01T10:00:00Z'),
          ]),
        },
      };
    }
    if (call.query.includes('WorkSearch')) {
      const q = call.variables['q'] as string;
      if (q.includes('is:open is:pr author:@me')) {
        return {
          search: page([
            prNode({ id: 'open', repository: { nameWithOwner: 'rowan-vale/tinycron' } }),
          ]),
        };
      }
      if (q.includes('is:merged')) {
        return {
          search: page([
            prNode({ id: 'merged', state: 'MERGED', mergedAt: '2026-03-08T09:00:00Z' }),
          ]),
        };
      }
      return { search: page([]) };
    }
    if (call.query.includes('ViewerId')) return { viewer: { id: 'U_synthetic' } };
    if (call.query.includes('RepoCommits')) {
      const nodes = [
        {
          oid: `c-${String(call.variables['name'])}`,
          committedDate: '2026-03-01T10:00:00Z',
          additions: 1,
          deletions: 1,
        },
      ];
      return { repository: { defaultBranchRef: { target: { history: page(nodes) } } } };
    }
    throw new Error(`unexpected query: ${call.query}`);
  };
  const rest = (call: RestCall) =>
    call.path.includes('/actions/runs')
      ? Response.json({ workflow_runs: [runNode({ id: call.path.length })] })
      : Response.json([
          {
            id: `e-${call.path}`,
            type: 'PushEvent',
            created_at: '2026-03-09T09:00:00Z',
            payload: { ref: 'refs/heads/main' },
          },
        ]);
  return fakeGitHub(graphql, rest);
}

function setup(
  fake = world(),
  changes: Partial<Config['sync']> = {},
  claude: Config['claude'] = {
    enabled: true,
    dir: path.join(repos.root, 'no-claude'),
    titles: false,
  },
) {
  const db = openDatabase(':memory:');
  const config = defaultConfig();
  config.scan.roots = [empty];
  config.sync = { ...config.sync, ...changes };
  config.claude = claude;
  const session = new GitHubSession(
    () =>
      Promise.resolve({ token: new Secret('synthetic-value-for-tests'), source: 'gh' as const }),
    () => fake.github,
  );
  const tasks = createSyncTasks({ db, config, session, now });
  const run = (name: string) =>
    tasks.find((task) => task.name === name)?.run() ?? Promise.reject(new Error(name));
  return { db, tasks, run, fake };
}

describe('activeRepos', () => {
  it('lists repositories pushed to lately, newest first, after the ones with the user’s open pull requests', async () => {
    const { db, run } = setup();
    await run('repositories');
    expect(activeRepos(db, NOW)).toEqual(['rowan-vale/atlas-cli']);
    await run('needs');
    expect(activeRepos(db, NOW)).toEqual(['rowan-vale/tinycron', 'rowan-vale/atlas-cli']);
  });

  it('is bounded', async () => {
    const many = Array.from({ length: MAX_ACTIVE_REPOS + 10 }, (_, index) =>
      repo(`rowan-vale/repo-${String(index)}`, '2026-03-08T10:00:00Z'),
    );
    const fake = fakeGitHub(() => ({ viewer: { login: 'rowan-vale', repositories: page(many) } }));
    const { db, run } = setup(fake);
    await run('repositories');
    expect(activeRepos(db, NOW)).toHaveLength(MAX_ACTIVE_REPOS);
  });
});

describe('createSyncTasks', () => {
  it('takes its intervals from the configuration, and marks what needs GitHub', () => {
    const { tasks } = setup(world(), { local: 5, needs: 30, activity: 60, stats: 300 });
    expect(tasks.map((task) => [task.name, task.intervalMs, task.github])).toEqual([
      ['local', 5_000, false],
      ['agents', 15_000, false],
      ['preflight', 60_000, false],
      ['repositories', 60_000, true],
      ['needs', 30_000, true],
      ['activity', 60_000, true],
      ['statistics', 300_000, true],
    ]);
  });

  it('reads agent sessions and reports them only when a transcript changed', async () => {
    const claude = new ClaudeDir();
    try {
      const { db, tasks } = setup(world(), {}, { enabled: true, dir: claude.root, titles: false });
      const run = () => tasks.find((task) => task.name === 'agents')?.run();
      expect(await run()).toEqual([]);
      claude.write([prompt({ at: at(0) })]);
      expect(await run()).toEqual(['agents']);
      expect(await run()).toEqual([]);
      expect(listSessions(db, new Date(0)).map((session) => session.tally.turns)).toEqual([1]);
    } finally {
      claude.remove();
    }
  });

  it('marks the sessions that work in Conductor’s worktrees with their team', async () => {
    const claude = new ClaudeDir();
    try {
      const db = openDatabase(':memory:');
      const config = defaultConfig();
      config.scan.roots = [empty];
      config.claude = { enabled: true, dir: claude.root, titles: false };
      config.conductor.home = '/home/rowan/.conductor';
      const session = new GitHubSession(() => Promise.resolve(null));
      const agents = createSyncTasks({ db, config, session, now }).find(
        (task) => task.name === 'agents',
      );
      const cwd = '/home/rowan/.conductor/worktrees/harbor-web/m-7f3a/lead';
      claude.write([prompt({ at: at(0), cwd })]);
      claude.write([prompt({ at: at(0), session: 'own' })], 'own', '-work-harbor-web-own');
      expect(await agents?.run()).toEqual(['agents']);
      expect([...listMarks(db).values()]).toEqual([
        expect.objectContaining({ source: 'folder', mission: 'm-7f3a', name: 'lead' }),
      ]);
    } finally {
      claude.remove();
    }
  });

  it('marks the sessions kept from before on its first round, and only the recent ones after', async () => {
    const claude = new ClaudeDir();
    try {
      const db = openDatabase(':memory:');
      const config = defaultConfig();
      config.scan.roots = [empty];
      config.claude = { enabled: true, dir: claude.root, titles: false };
      config.conductor.home = '/home/rowan/.conductor';
      const session = new GitHubSession(() => Promise.resolve(null));
      const agents = createSyncTasks({ db, config, session, now }).find(
        (task) => task.name === 'agents',
      );
      const old = (id: string, days: number) => {
        const lastAt = new Date(NOW.getTime() - days * DAY).toISOString();
        saveSession(db, {
          file: `/claude/projects/x/${id}.jsonl`,
          id,
          size: 1,
          modifiedMs: 1,
          readTo: 1,
          withTitles: false,
          tally: {
            ...emptyTally(),
            lastAt,
            cwd: `/home/rowan/.conductor/worktrees/harbor-web/m-${id}/lead`,
          },
        });
      };
      old('0a01', 30);
      expect(await agents?.run()).toEqual(['agents']);
      expect([...listMarks(db).keys()]).toEqual(['0a01']);
      expect(await agents?.run()).toEqual([]);
      old('0a02', 30);
      expect(await agents?.run()).toEqual([]);
      expect([...listMarks(db).keys()]).toEqual(['0a01']);
    } finally {
      claude.remove();
    }
  });

  it('has a task for Telegram only when that is turned on', () => {
    const db = openDatabase(':memory:');
    const config = defaultConfig();
    const session = new GitHubSession(() => Promise.resolve(null));
    const names = () => createSyncTasks({ db, config, session, now }).map((task) => task.name);
    expect(names()).not.toContain('telegram');
    config.telegram.enabled = true;
    // Last: a message says what this round found.
    expect(names().at(-1)).toBe('telegram');
  });

  it('has a task for Conductor only once its address is set, after the local ones', async () => {
    const db = openDatabase(':memory:');
    const config = defaultConfig();
    const session = new GitHubSession(() => Promise.resolve(null));
    const asked: string[] = [];
    const tasks = () =>
      createSyncTasks({
        db,
        config,
        session,
        now,
        conductor: {
          tokens: { read: () => Promise.resolve(null), forget: () => undefined },
          fetch: (url) => {
            asked.push(url);
            return Promise.resolve(new Response('', { status: 404 }));
          },
        },
      });
    expect(tasks().map((task) => task.name)).not.toContain('conductor');
    config.conductor.url = 'http://127.0.0.1:3999';
    const names = tasks().map((task) => task.name);
    expect(names.indexOf('conductor')).toBe(names.indexOf('preflight') + 1);
    const conductor = tasks().find((task) => task.name === 'conductor');
    expect([conductor?.intervalMs, conductor?.github]).toEqual([15_000, false]);
    // Never a failed sync: how it stands is said in the cache.
    expect(await conductor?.run()).toEqual(['conductor']);
    expect(asked).toEqual(['http://127.0.0.1:3999/api/status/v1/meta']);
    expect(readConductorStatus(db, config.conductor.url).state).toBe('no-api');
  });

  it('leaves Claude Code alone when that is turned off', () => {
    const { tasks } = setup(world(), {}, { enabled: false, dir: 'nowhere', titles: false });
    expect(tasks.map((task) => task.name)).not.toContain('agents');
  });

  it('scans local folders and reports clones only when something changed', async () => {
    const { run } = setup();
    expect(await run('local')).toEqual([]);
    repos.init('projects/sample');
    expect(await run('local')).toEqual(['clones']);
    expect(await run('local')).toEqual([]);
  });

  it('leaves the worktrees of Conductor’s agents out of the scan', async () => {
    const db = openDatabase(':memory:');
    const config = defaultConfig();
    config.scan.roots = [path.join(repos.root, 'crew-root')];
    config.conductor.home = path.join(repos.root, 'crew-root', 'conductor');
    repos.init('crew-root/own-project');
    repos.init('crew-root/conductor/worktrees/m-7');
    const session = new GitHubSession(() => Promise.resolve(null));
    const local = createSyncTasks({ db, config, session, now }).find(
      (task) => task.name === 'local',
    );
    expect(await local?.run()).toEqual(['clones']);
    expect(listClones(db).map((clone) => clone.path)).toEqual([
      path.join(repos.root, 'crew-root', 'own-project'),
    ]);
  });

  it('syncs repositories, and reports them once', async () => {
    const { db, run } = setup();
    expect(await run('repositories')).toEqual(['repos']);
    expect(await run('repositories')).toEqual([]);
    expect(listRepos(db)).toHaveLength(3);
  });

  it('syncs what needs the user: open work, then the runs of active repositories', async () => {
    const { db, run, fake } = setup();
    await run('repositories');
    expect(await run('needs')).toEqual(['work', 'ci']);
    expect(listPullRequests(db, { state: 'open' }).map((pr) => pr.id)).toEqual(['open']);
    expect(fake.restCalls.map((call) => call.path)).toEqual([
      '/repos/rowan-vale/tinycron/actions/runs?per_page=30',
      '/repos/rowan-vale/atlas-cli/actions/runs?per_page=30',
    ]);
    expect(await run('needs')).toEqual([]);
  });

  it('syncs recent activity: what ended this week, then the events', async () => {
    const { db, run, fake } = setup();
    await run('repositories');
    expect(await run('activity')).toEqual(['work', 'feed']);
    const searches = fake.calls.filter((call) => call.query.includes('WorkSearch'));
    expect(searches[0]?.variables['q']).toContain('>=2026-03-01');
    expect(listEvents(db)).toHaveLength(1);
    expect(await run('activity')).toEqual([]);
  });

  it('syncs the statistics for a season of work and a year of commits, then drops what is too old', async () => {
    const { db, run, fake } = setup();
    await run('repositories');
    saveRuns(db, [
      mapRun(runNode({ id: 1 }), 'gone/repo'),
      mapRun(runNode({ id: 2 }), 'rowan-vale/atlas-cli'),
    ]);
    saveEvents(db, [
      {
        id: 'old',
        kind: 'push',
        repo: 'a/b',
        actor: 'x',
        at: '2026-01-01T00:00:00.000Z',
        title: 'main',
        number: null,
        detail: null,
        url: 'u',
      },
    ]);

    const mark = { contract: 1, mission: 'm-1', agent: null, parent: null, depth: null };
    takeMarks(
      db,
      {
        event: 'active',
        session: 'old',
        cwd: null,
        conductor: { ...mark, name: null, project: null },
      },
      '',
      new Date('2025-01-01T00:00:00.000Z'),
    );

    expect(await run('statistics')).toEqual(['stats']);
    // The marks of a session forgotten long ago go with it.
    expect(listMarks(db).size).toBe(0);
    const searches = fake.calls.filter((call) => call.query.includes('WorkSearch'));
    expect(searches[0]?.variables['q']).toContain('>=2025-12-09');
    expect(listCommits(db, new Date(0)).map((commit) => commit.oid)).toEqual([
      'c-atlas-cli',
      'c-tinycron',
    ]);
    expect(listRuns(db).map((entry) => entry.id)).toEqual([2]);
    expect(listEvents(db)).toEqual([]);
    expect(await run('statistics')).toEqual([]);
  });

  it('fails as "unauthorized" when there is no token', async () => {
    const db = openDatabase(':memory:');
    const session = new GitHubSession(() => Promise.resolve(null));
    const tasks = createSyncTasks({ db, config: defaultConfig(), session });
    for (const task of tasks.filter((entry) => entry.github)) {
      await expect(task.run()).rejects.toMatchObject({ failure: 'unauthorized' });
    }
  });
});
