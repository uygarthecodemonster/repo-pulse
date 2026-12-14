import type { Agents, LiveEvent } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { listAgentEvents } from '../claude/live-store.js';
import { listMarks } from '../coppicer/marks.js';
import { readCoppicerStatus } from '../coppicer/status.js';
import { saveSession } from '../claude/session-store.js';
import { emptyTally } from '../claude/tally.js';
import { NOW } from '../data/data.test-support.js';
import { openDatabase } from '../db/open.js';
import { saveCommits } from '../github/commit-store.js';
import { createApp } from './app.js';
import { appWithData, LOCAL } from './data.test-support.js';
import { quietLive } from './live.test-support.js';

const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();
const HOME = 'C:\\Users\\rowan\\.conductor';
/** Coppicer's marks on one of its agents, as the hook sends them. Invented values. */
const MARK = {
  contract: 1,
  mission: 'm-7f3a',
  agent: 'a-0c41',
  parent: 'a-09be',
  depth: 3,
  name: 'adapter-refunds',
  project: 'fernhill-labs/ledger-api',
};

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

  it('takes what a hook says, tells the open pages, and shows the session as waiting', async () => {
    const { db, live, get, post } = appWithData();
    const events: LiveEvent[] = [];
    live.bus.subscribe((event) => events.push(event));
    const response = await post('/api/v1/agent-events', {
      event: 'waiting',
      session: '11111111-2222-4333-8444-555555555555',
      cwd: 'C:\\code\\atlas-cli',
    });
    expect(response.status).toBe(204);
    expect(listAgentEvents(db)).toEqual([
      {
        event: 'waiting',
        session: '11111111-2222-4333-8444-555555555555',
        cwd: 'C:\\code\\atlas-cli',
        at: NOW.toISOString(),
      },
    ]);
    expect(events).toContainEqual({ type: 'changed', topics: ['agents', 'needs'] });

    const agents = (await (await get('/api/v1/agents')).json()) as Agents;
    expect(agents.sessions).toMatchObject([
      { state: 'waiting', repo: 'rowan-vale/atlas-cli', waitingSince: NOW.toISOString() },
    ]);
  });

  it('refuses anything a hook has no business sending', async () => {
    const { db, post } = appWithData();
    for (const body of [
      null,
      'text',
      {},
      { event: 'waiting' },
      { event: 'deleted', session: 'one', cwd: null },
      { event: 'waiting', session: 'has spaces', cwd: null },
      { event: 'waiting', session: 'x'.repeat(101), cwd: null },
      { event: 'waiting', session: 'one', cwd: 'x'.repeat(1001) },
      { event: 'waiting', session: 'one', cwd: null, message: 'what the agent asked' },
      { event: 'waiting', session: 'one', cwd: null, prompt: 'text' },
      { event: 'waiting', session: 'one', cwd: null, coppicer: 'm-1' },
      { event: 'waiting', session: 'one', cwd: null, coppicer: { ...MARK, goal: 'text' } },
      { event: 'waiting', session: 'one', cwd: null, coppicer: { ...MARK, contract: '1' } },
      { event: 'waiting', session: 'one', cwd: null, coppicer: { ...MARK, mission: 'm 1' } },
      { event: 'waiting', session: 'one', cwd: null, coppicer: { ...MARK, depth: 11 } },
      { event: 'waiting', session: 'one', cwd: null, coppicer: { ...MARK, name: 'Lead' } },
      { event: 'waiting', session: 'one', cwd: null, coppicer: { ...MARK, project: 'x' } },
      { event: 'waiting', session: 'one', cwd: null, coppicer: { mission: 'm-1' } },
      // The key the marks were sent under before the rename: refused like any other.
      { event: 'waiting', session: 'one', cwd: null, conductor: MARK },
    ]) {
      expect((await post('/api/v1/agent-events', body)).status, JSON.stringify(body)).toBe(400);
    }
    expect(listAgentEvents(db)).toEqual([]);
    expect(
      (await post('/api/v1/agent-events', { event: 'started', session: 'one', cwd: null })).status,
    ).toBe(204);
  });

  it('keeps Coppicer’s marks, and places the session in the project they name', async () => {
    const { db, get, post } = appWithData({ coppicerHome: HOME });
    const response = await post('/api/v1/agent-events', {
      event: 'active',
      session: 'marked',
      cwd: `${HOME}/worktrees/atlas-cli/m-7f3a/adapter-refunds`,
      coppicer: { ...MARK, project: 'Rowan-Vale/atlas-cli' },
    });
    expect(response.status).toBe(204);
    expect(listMarks(db).get('marked')).toMatchObject({ source: 'hook', slug: 'atlas-cli' });
    // A session the hook did not mark, in one of Coppicer's worktrees: the path says its team.
    await post('/api/v1/agent-events', {
      event: 'active',
      session: 'pathed',
      cwd: `${HOME}\\worktrees\\harbor-web\\m-9b20\\lead`,
    });
    // Another contract's marks are not kept, and are counted for the settings.
    await post('/api/v1/agent-events', {
      event: 'active',
      session: 'foreign',
      cwd: `${HOME}/worktrees/harbor-web/m-9b20/helper`,
      coppicer: { ...MARK, contract: 2 },
    });
    expect(readCoppicerStatus(db, '').foreignMarks).toBe(1);

    const agents = (await (await get('/api/v1/agents')).json()) as Agents;
    // A marked session is shown with its team; the one whose marks were not kept is the user's own.
    expect(agents.sessions.map((session) => session.id)).toEqual(['foreign']);
    expect(agents.swarms.map((swarm) => [swarm.id, swarm.source])).toEqual([
      ['m-7f3a', 'sessions'],
      ['m-9b20', 'sessions'],
    ]);
    const byId = new Map(
      [...agents.sessions, ...agents.swarms.flatMap((swarm) => swarm.sessions)].map((session) => [
        session.id,
        session,
      ]),
    );
    expect(byId.get('marked')).toMatchObject({
      repo: 'rowan-vale/atlas-cli',
      name: 'atlas-cli',
      mission: {
        id: 'm-7f3a',
        agent: 'a-0c41',
        parent: 'a-09be',
        name: 'adapter-refunds',
        depth: 3,
      },
    });
    expect(byId.get('pathed')).toMatchObject({
      repo: 'tidewater/harbor-web',
      mission: { id: 'm-9b20', agent: null, name: 'lead' },
    });
    expect(byId.get('foreign')).toMatchObject({ repo: null, mission: null });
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
