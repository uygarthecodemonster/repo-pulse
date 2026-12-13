import type { DatabaseSync } from 'node:sqlite';
import { beforeAll, describe, expect, it } from 'vitest';
import { saveAgentEvent } from '../claude/live-store.js';
import { saveSession } from '../claude/session-store.js';
import { emptyTally } from '../claude/tally.js';
import { clone, issue, pr, repo, run, VIEWER } from '../data/data.test-support.js';
import { openDatabase } from '../db/open.js';
import { writeSyncState } from '../db/sync-state.js';
import { saveClone } from '../git/clone-store.js';
import { saveRuns } from '../github/ci-runs.js';
import { saveCommits } from '../github/commit-store.js';
import { saveEvents } from '../github/events.js';
import { replaceRepos } from '../github/repo-store.js';
import { VIEWER_KEY } from '../github/sync-repos.js';
import { saveWork } from '../github/work-store.js';
import { createApp } from './app.js';
import { LOCAL } from './data.test-support.js';
import { quietLive } from './live.test-support.js';

/*
 * The promise: the first paint comes from the cache in under a second.
 * These tests fill a cache with far more than one person's work and time
 * every answer a page is built from, start to finish, as the browser gets
 * it.
 *
 * The budget is the promise itself, a second, and the real program is far
 * inside it: on a laptop the slowest answer here takes about 160 ms. The
 * room is for where this runs: with coverage being measured, beside forty
 * other test files, on a shared machine, where everything takes three
 * times as long or more. What it catches is an answer that grows faster
 * than the cache, which is how the statistics once took a second and a half.
 */

const NOW = new Date('2026-03-12T15:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();

/**
 * How much is in the cache: several times a busy developer's year. The
 * commits are the user's own, so 40,000 is over a hundred on every day of
 * the year, which is more than anyone makes with a team of agents.
 */
const SIZE = {
  repos: 400,
  clones: 80,
  openWork: 1_500,
  endedWork: 6_000,
  commits: 40_000,
  events: 5_000,
  runs: 3_000,
  sessions: 600,
};

/** How long an answer may take, in milliseconds. */
const BUDGET_MS = 1000;

function fill(db: DatabaseSync): void {
  writeSyncState(db, VIEWER_KEY, VIEWER, NOW);
  const name = (index: number) =>
    `${index % 3 === 0 ? 'tidewater' : VIEWER}/project-${String(index)}`;
  replaceRepos(
    db,
    Array.from({ length: SIZE.repos }, (_, index) =>
      repo(name(index), { pushedAt: ago((index % 400) * DAY) }),
    ),
  );
  for (let index = 0; index < SIZE.clones; index++) {
    saveClone(
      db,
      clone({
        path: `/code/project-${String(index)}`,
        name: `project-${String(index)}`,
        repoId: name(index),
        ahead: index % 5 === 0 ? 2 : 0,
        changed: index % 4 === 0 ? 3 : 0,
        dirtySince: index % 4 === 0 ? ago(3 * DAY) : null,
        unpushedSince: index % 5 === 0 ? ago(2 * DAY) : null,
      }),
    );
  }
  const repository = (index: number) => ({ nameWithOwner: name(index % SIZE.repos) });
  saveWork(db, [
    ...Array.from({ length: SIZE.openWork }, (_, index) =>
      index % 3 === 0
        ? {
            kind: 'issue' as const,
            item: issue({ id: `I_open_${String(index)}`, repository: repository(index) }),
          }
        : {
            kind: 'pr' as const,
            item: pr(
              {
                id: `PR_open_${String(index)}`,
                repository: repository(index),
                mergeable: index % 7 === 0 ? 'CONFLICTING' : 'MERGEABLE',
                createdAt: ago((index % 60) * DAY),
              },
              index % 2 === 0 ? { mine: true } : { reviewRequested: true },
            ),
          },
    ),
    ...Array.from({ length: SIZE.endedWork }, (_, index) => ({
      kind: 'pr' as const,
      item: pr({
        id: `PR_done_${String(index)}`,
        repository: repository(index),
        state: 'MERGED',
        createdAt: ago((index % 360) * DAY + DAY),
        mergedAt: ago((index % 360) * DAY),
      }),
    })),
  ]);
  saveCommits(
    db,
    Array.from({ length: SIZE.commits }, (_, index) => ({
      repo: name(index % SIZE.repos),
      oid: `c${String(index)}`,
      at: ago((index / SIZE.commits) * 365 * DAY),
      additions: index % 90,
      deletions: index % 40,
    })),
  );
  saveEvents(
    db,
    Array.from({ length: SIZE.events }, (_, index) => ({
      id: `e${String(index)}`,
      kind: (['push', 'pr-opened', 'comment', 'review', 'ci'] as const)[index % 5] ?? 'push',
      repo: name(index % SIZE.repos),
      actor: index % 2 === 0 ? VIEWER : 'imani-o',
      at: ago((index / SIZE.events) * 30 * DAY),
      title: `Change number ${String(index)}`,
      number: index,
      detail: null,
      url: `https://github.com/${name(index % SIZE.repos)}/pull/${String(index)}`,
    })),
  );
  saveRuns(
    db,
    Array.from({ length: SIZE.runs }, (_, index) =>
      run(
        {
          id: index,
          conclusion: index % 9 === 0 ? 'failure' : 'success',
          run_started_at: ago((index / SIZE.runs) * 30 * DAY),
        },
        name(index % 150),
      ),
    ),
  );
  for (let index = 0; index < SIZE.sessions; index++) {
    const from = ago((index / SIZE.sessions) * 300 * DAY + 60 * 60_000);
    const to = ago((index / SIZE.sessions) * 300 * DAY);
    const cwd = `/code/project-${String(index % SIZE.clones)}`;
    saveSession(db, {
      file: `/claude/projects/x/s${String(index)}.jsonl`,
      id: `s${String(index)}`,
      size: 1,
      modifiedMs: 1,
      readTo: 1,
      withTitles: false,
      tally: {
        ...emptyTally(),
        cwd,
        startedAt: from,
        lastAt: to,
        last: 'answer',
        tools: { Bash: 20, Edit: 12 },
        spans: [{ from, to, cwd }],
      },
    });
  }
  saveAgentEvent(db, { event: 'waiting', session: 's0', cwd: '/code/project-0' }, NOW);
}

describe('answers from a large cache', () => {
  let db: DatabaseSync;
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    db = openDatabase(':memory:');
    fill(db);
    app = createApp({
      db,
      port: 4242,
      version: '1.2.3',
      live: quietLive(),
      now: () => NOW,
      timeZone: 'UTC',
    });
  }, 120_000);

  /** Asks four times and takes the fastest: the others say more about the machine's other work than about the answer. */
  const timed = async (path: string): Promise<{ ms: number; bytes: number }> => {
    let fastest = Infinity;
    let bytes = 0;
    for (let round = 0; round < 4; round++) {
      const started = performance.now();
      const response = await app.request(path, { headers: LOCAL });
      const body = await response.text();
      fastest = Math.min(fastest, performance.now() - started);
      expect(response.status, path).toBe(200);
      bytes = body.length;
    }
    return { ms: fastest, bytes };
  };

  it('holds what it says it holds', () => {
    const count = (table: string) =>
      Number(db.prepare(`SELECT count(*) AS n FROM ${table}`).get()?.['n']);
    expect(count('repos')).toBe(SIZE.repos);
    expect(count('commits')).toBe(SIZE.commits);
    expect(count('clones')).toBe(SIZE.clones);
  });

  it.each([
    ['the overview', '/api/v1/overview'],
    ['what needs the user', '/api/v1/needs'],
    ['the repositories', '/api/v1/repos'],
    ['one repository', `/api/v1/repos/${VIEWER}/project-1`],
    ['the pull requests of the palette', '/api/v1/pulls'],
    ['the agents', '/api/v1/agents'],
    ['the activity', '/api/v1/activity'],
    ['the statistics', '/api/v1/stats'],
    ['the weekly review', '/api/v1/review'],
  ])('%s is answered within the budget', async (_, path) => {
    const { ms, bytes } = await timed(path);
    expect(ms, `${path} took ${ms.toFixed(0)} ms for ${String(bytes)} bytes`).toBeLessThan(
      BUDGET_MS,
    );
  });

  it('does not grow an answer with the whole cache: the overview stays small', async () => {
    const { bytes } = await timed('/api/v1/overview');
    // 1,500 open items are in the cache; the page gets what it shows, not all of it.
    expect(bytes).toBeLessThan(2_000_000);
  });
});
