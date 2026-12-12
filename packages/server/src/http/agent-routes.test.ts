import type { Agents } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { saveSession } from '../claude/session-store.js';
import { emptyTally } from '../claude/tally.js';
import { NOW } from '../data/data.test-support.js';
import { openDatabase } from '../db/open.js';
import { saveCommits } from '../github/commit-store.js';
import { createApp } from './app.js';
import { appWithData, LOCAL } from './data.test-support.js';
import { quietLive } from './live.test-support.js';

const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();

describe('GET /api/v1/agents', () => {
  it('answers with the sessions in the cache, in the repositories they belong to', async () => {
    const { db, get } = appWithData();
    saveSession(db, {
      file: '/claude/projects/x/one.jsonl',
      id: 'one',
      size: 1,
      modifiedMs: 1,
      readTo: 1,
      withTitles: false,
      tally: {
        ...emptyTally(),
        cwd: 'C:\\code\\atlas-cli\\src',
        startedAt: ago(30),
        lastAt: ago(1),
        last: 'tool-use',
        turns: 2,
        tools: { Bash: 3 },
        spans: [{ from: ago(30), to: ago(1), cwd: 'C:\\code\\atlas-cli\\src' }],
        commits: [ago(10)],
      },
    });
    saveSession(db, {
      file: '/claude/projects/x/future.jsonl',
      id: 'future',
      size: 9,
      modifiedMs: 1,
      readTo: 9,
      withTitles: false,
      tally: emptyTally(),
    });
    saveCommits(db, [
      { repo: 'rowan-vale/atlas-cli', oid: 'c1', at: ago(9.5), additions: 1, deletions: 0 },
      { repo: 'tidewater/harbor-web', oid: 'c2', at: ago(9.5), additions: 1, deletions: 0 },
    ]);

    const response = await get('/api/v1/agents');
    expect(response.status).toBe(200);
    const agents = (await response.json()) as Agents;
    expect(agents).toMatchObject({ enabled: true, unrecognised: 1 });
    expect(agents.sessions).toMatchObject([
      {
        id: 'one',
        state: 'working',
        repo: 'rowan-vale/atlas-cli',
        name: 'atlas-cli',
        toolCalls: 3,
      },
    ]);
    expect(agents.weeks.at(-1)).toMatchObject({
      hours: 0.5,
      sessions: 1,
      agentCommits: 1,
      otherCommits: 1,
    });
    expect(agents.timeline.rows.map((row) => row.name)).toEqual(['atlas-cli']);
  });

  it('says when reading sessions is turned off', async () => {
    const app = createApp({
      db: openDatabase(':memory:'),
      port: 4242,
      version: '1',
      live: quietLive(),
      agents: false,
      now: () => NOW,
      timeZone: 'UTC',
    });
    const agents = (await (
      await app.request('/api/v1/agents', { headers: LOCAL })
    ).json()) as Agents;
    expect(agents).toMatchObject({ enabled: false, sessions: [], unrecognised: 0 });
    expect(agents.weeks).toHaveLength(12);
  });
});
