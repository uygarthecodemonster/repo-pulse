import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { saveAgentEvent } from '../claude/live-store.js';
import { saveSession } from '../claude/session-store.js';
import { emptyTally } from '../claude/tally.js';
import { fakeIo, type FakeIo } from '../cli/cli.test-support.js';
import { attentionItem, mission, seedConductor } from '../conductor/conductor.test-support.js';
import { repo } from '../data/data.test-support.js';
import { loadAgents } from '../data/load-agents.js';
import { databaseFile, openDatabase } from '../db/open.js';
import { setPause } from '../db/project-pauses.js';
import { seedDemo } from '../demo/seed.js';
import { listClones } from '../git/clone-store.js';
import { saveCommits } from '../github/commit-store.js';
import { replaceRepos } from '../github/repo-store.js';
import { writeStatus } from '../preflight/store.js';
import { mcp } from './run.js';
import { createMcpServer, type McpSource } from './tools.js';

const NOW = new Date('2026-03-04T12:00:00.000Z');
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();

let db: DatabaseSync;
let cloned: string;
const clients: Client[] = [];

beforeAll(() => {
  db = openDatabase(':memory:');
  seedDemo(db, NOW, 'UTC');
  // Two agent sessions in a clone where the demo has none: one that waits for the user, one that finished.
  const clone = listClones(db).find((entry) => entry.repoId === 'rowan-vale/dotfiles');
  if (clone?.repoId == null) throw new Error('the demo has no clone of that repository');
  cloned = clone.repoId;
  const session = (id: string, last: 'tool-use' | 'end-turn', lastAt: string) => {
    saveSession(db, {
      file: `/claude/projects/x/${id}.jsonl`,
      id,
      size: 1,
      modifiedMs: 1,
      readTo: 1,
      withTitles: false,
      tally: {
        ...emptyTally(),
        cwd: clone.path,
        branch: 'feature/search',
        startedAt: ago(90),
        lastAt,
        last,
        turns: 3,
        tools: { Bash: 4, Read: 6 },
        spans: [{ from: ago(90), to: lastAt, cwd: clone.path }],
      },
    });
  };
  session('asking', 'tool-use', ago(12));
  session('finished', 'end-turn', ago(40));
  saveAgentEvent(db, { event: 'waiting', session: 'asking', cwd: clone.path }, new Date(ago(11)));
});
afterEach(async () => {
  await Promise.all(clients.splice(0).map((client) => client.close()));
});
afterAll(() => {
  db.close();
});

/** A client connected to the server inside this process, the way an agent is connected over a pipe. */
async function connect(changes: Partial<McpSource> = {}): Promise<Client> {
  const server = createMcpServer({
    open: () => ({ db, close: () => undefined }),
    now: () => NOW,
    timeZone: 'UTC',
    dashboard: 'http://127.0.0.1:4242',
    version: '1.2.3',
    ...changes,
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '1' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  clients.push(client);
  return client;
}

interface Called {
  isError: boolean;
  text: string;
  data: Record<string, unknown>;
}

async function call(
  client: Client,
  name: string,
  args: Record<string, unknown> = {},
): Promise<Called> {
  const result = await client.callTool({ name, arguments: args });
  const [first] = result.content as { type: string; text: string }[];
  const text = first?.text ?? '';
  let data: Record<string, unknown> = {};
  try {
    data = JSON.parse(text) as Record<string, unknown>;
  } catch {
    // An error is a sentence, not JSON.
  }
  return { isError: result.isError === true, text, data };
}

const list = (value: unknown) => value as Record<string, unknown>[];

describe('the MCP server', () => {
  it('introduces itself and lists its tools, every one read-only with a description and a schema', async () => {
    const client = await connect();
    expect(client.getServerVersion()).toMatchObject({ name: 'repo-pulse', version: '1.2.3' });
    expect(client.getInstructions()).toContain('never call GitHub');
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name)).toEqual([
      'needs_you',
      'list_repos',
      'repo_status',
      'unpushed_work',
      'ci_failures',
      'open_prs',
      'recent_activity',
      'agent_activity',
      'preflight_findings',
      'weekly_summary',
    ]);
    for (const tool of tools) {
      expect(tool.description?.length, tool.name).toBeGreaterThan(60);
      expect(tool.inputSchema.type).toBe('object');
      expect(tool.annotations).toMatchObject({
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: false,
      });
    }
  });

  it('needs_you lists what waits for the user, a secret first, with a next step and a link each', async () => {
    const client = await connect();
    const { data, text } = await call(client, 'needs_you');
    expect(data).toMatchObject({ as_of: expect.any(String) as string, total: 16, now: 5 });
    const needs = list(data['needs']);
    expect(needs).toHaveLength(16);
    // What preflight found comes before an agent that waits, and names no value.
    expect(needs[0]).toMatchObject({
      urgency: 'now',
      kind: 'secret',
      repo: 'rowan-vale/homelab',
      title: 'Secret in ansible/group_vars/all.yml',
    });
    expect(needs[1]).toMatchObject({ urgency: 'now', kind: 'agent-waiting' });
    expect(needs.find((need) => need['repo'] === cloned)).toMatchObject({
      urgency: 'now',
      kind: 'agent-waiting',
      since: ago(11),
      next_step: 'Open in editor',
      link: `http://127.0.0.1:4242/repos/${cloned}`,
    });
    for (const need of needs) {
      expect(need['link']).toMatch(/^https?:\/\//);
      expect(need['why']).toEqual(expect.any(String));
      expect(need['next_step']).toEqual(expect.any(String));
    }
    // Compact: one line, and nothing spent on what is not known.
    expect(text).not.toContain('\n');
    expect(text).not.toContain('null');

    const few = await call(client, 'needs_you', { limit: 2 });
    expect(list(few.data['needs'])).toHaveLength(2);
    expect(few.data['total']).toBe(16);

    const here = await call(client, 'needs_you', { repo: cloned.split('/')[1] });
    expect(list(here.data['needs']).every((need) => need['repo'] === cloned)).toBe(true);
  });

  it('needs_you says what Conductor waits for, but gives no way to answer it', async () => {
    const conductor = openDatabase(':memory:');
    seedConductor(conductor, {
      readAt: NOW.toISOString(),
      missions: [
        mission('m-1', NOW.toISOString(), { name: 'Payments retry' }),
        mission('m-2', NOW.toISOString(), { name: 'Timezone fixes', stalled: true }),
      ],
      attention: [attentionItem('ap-1', ago(3), { expiresAt: ago(-14) })],
    });
    replaceRepos(conductor, [repo('tidewater/harbor-api'), repo('rowan-vale/atlas-cli')]);
    saveCommits(conductor, [
      {
        repo: 'rowan-vale/atlas-cli',
        oid: 'a1',
        at: ago(30 * 24 * 60),
        additions: 1,
        deletions: 0,
      },
    ]);
    const client = await connect({ open: () => ({ db: conductor, close: () => undefined }) });
    const { data } = await call(client, 'needs_you');
    const [waiting, stalled, quiet] = list(data['needs']);
    expect(waiting).toEqual({
      urgency: 'now',
      kind: 'mission-waiting',
      repo: 'tidewater/harbor-api',
      title: 'Approval waiting in Payments retry',
      evidence: 'Approval: a shell command.',
      why: 'Denied at 12:14 if unanswered.',
      since: ago(3),
      next_step: 'Answer it in Conductor. Only the user can.',
    });
    expect(JSON.stringify(waiting)).not.toContain('/attention/');
    expect(stalled).toMatchObject({
      kind: 'mission-stalled',
      next_step: 'Open mission',
      link: 'http://127.0.0.1:3000/missions/m-2',
    });
    // Sending a team is the user's to choose: an agent is not given the way to start one.
    expect(quiet).toMatchObject({
      kind: 'project-quiet',
      title: 'atlas-cli has been quiet for 4 weeks',
      next_step: 'Open on GitHub',
      link: 'https://github.com/rowan-vale/atlas-cli',
    });
    expect(JSON.stringify(data)).not.toContain('/missions/new');
    conductor.close();
  });

  it('leaves out what a project set aside needs, and never says why it was set aside', async () => {
    const paused = openDatabase(':memory:');
    seedDemo(paused, NOW, 'UTC');
    const reason = 'Waiting for the vendor contract';
    setPause(
      paused,
      { repo: 'tidewater/harbor-web', reason, until: '2026-03-20', endsOnActivity: false },
      NOW,
    );
    const client = await connect({ open: () => ({ db: paused, close: () => undefined }) });
    const needs = await call(client, 'needs_you', { limit: 100 });
    expect(list(needs.data['needs']).some((need) => need['repo'] === 'tidewater/harbor-web')).toBe(
      false,
    );
    const answers = [
      needs,
      await call(client, 'repo_status', { repo: 'tidewater/harbor-web' }),
      await call(client, 'list_repos', { limit: 200 }),
      await call(client, 'weekly_summary'),
    ];
    for (const { isError, text } of answers) {
      expect(isError).toBe(false);
      // Nor why the demo's own project was set aside.
      expect(text).not.toContain(reason);
      expect(text).not.toContain('Waiting for the API freeze');
      expect(text).not.toMatch(/set aside/i);
    }
    paused.close();
  });

  it('list_repos filters by name and by what is going on', async () => {
    const client = await connect();
    const all = await call(client, 'list_repos', { limit: 200 });
    const repos = list(all.data['repos']);
    expect(all.data['total']).toBe(repos.length);
    expect(repos.length).toBeGreaterThan(5);
    expect(repos[0]).toMatchObject({
      repo: expect.any(String) as string,
      health: expect.any(Number) as number,
      dashboard: expect.stringMatching(/^http:\/\/127\.0\.0\.1:4242\/repos\//) as string,
    });

    const needing = list((await call(client, 'list_repos', { only: 'needs-you' })).data['repos']);
    expect(needing.length).toBeGreaterThan(0);
    expect(needing.every((repo) => (repo['needs_you'] as number) > 0)).toBe(true);

    const unpushed = list((await call(client, 'list_repos', { only: 'unpushed' })).data['repos']);
    expect(unpushed).toHaveLength(2);
    const failing = list((await call(client, 'list_repos', { only: 'failing-ci' })).data['repos']);
    expect(failing.every((repo) => repo['ci'] === 'failing')).toBe(true);
    const clonedRepos = list((await call(client, 'list_repos', { only: 'cloned' })).data['repos']);
    expect(clonedRepos.every((repo) => repo['local'] !== undefined)).toBe(true);
    const dirty = list((await call(client, 'list_repos', { only: 'local-changes' })).data['repos']);
    expect(dirty.length).toBeLessThanOrEqual(clonedRepos.length);

    const named = await call(client, 'list_repos', { query: 'HARBOR' });
    expect(list(named.data['repos']).map((repo) => repo['repo'])).toContain('tidewater/harbor-web');
    expect((await call(client, 'list_repos', { query: 'no-such-thing' })).data['total']).toBe(0);
  });

  it('repo_status shows one repository in full, by its name alone', async () => {
    const client = await connect();
    const { data } = await call(client, 'repo_status', { repo: cloned.split('/')[1] });
    expect(data).toMatchObject({ repo: cloned, health: expect.any(Number) as number });
    expect(list(data['clones'])[0]).toMatchObject({ folder: expect.any(String) as string });
    expect(list(data['agent_sessions'])).toEqual([
      { state: 'waiting', branch: 'feature/search', last_active: ago(12), waiting_since: ago(11) },
      { state: 'done', branch: 'feature/search', last_active: ago(40) },
    ]);
    expect(list(data['needs'])[0]).toMatchObject({ kind: 'agent-waiting' });
    expect(data['health_reasons']).toEqual(expect.any(Array));
  });

  it('says so in words when a repository is unknown or a name fits several', async () => {
    const client = await connect();
    const unknown = await call(client, 'repo_status', { repo: 'no-such-thing' });
    expect(unknown.isError).toBe(true);
    expect(unknown.text).toBe(
      'repo-pulse knows no repository called "no-such-thing". Use list_repos to see the ones it knows.',
    );
    const several = await call(client, 'needs_you', { repo: 'a' });
    expect(several.isError).toBe(true);
    expect(several.text).toMatch(/^"a" fits several repositories: .+\. Say which\.$/);
  });

  it('unpushed_work and ci_failures say where work is at risk and where builds fail', async () => {
    const client = await connect();
    const unpushed = await call(client, 'unpushed_work');
    expect(unpushed.data['total']).toBe(2);
    expect(list(unpushed.data['clones'])[0]).toMatchObject({
      repo: expect.any(String) as string,
      folder: expect.any(String) as string,
      dashboard: expect.stringContaining('/repos/') as string,
    });

    const failures = await call(client, 'ci_failures');
    const kinds = list(failures.data['failures']).map((failure) => failure['kind']);
    expect(kinds.length).toBeGreaterThan(0);
    expect(kinds.every((kind) => kind === 'checks-failing' || kind === 'ci-failing')).toBe(true);
    expect(failures.data['total']).toBe(kinds.length);
    const elsewhere = await call(client, 'ci_failures', { repo: cloned });
    expect(elsewhere.data['total']).toBeLessThanOrEqual(kinds.length);
  });

  it('open_prs lists the pull requests that involve the user, by role', async () => {
    const client = await connect();
    const any = list((await call(client, 'open_prs')).data['pull_requests']);
    expect(any.length).toBeGreaterThan(2);
    expect(any[0]).toMatchObject({
      repo: expect.any(String) as string,
      number: expect.any(Number) as number,
      title: expect.any(String) as string,
      url: expect.stringMatching(/^https:\/\/github\.com\//) as string,
    });
    const mine = list((await call(client, 'open_prs', { role: 'author' })).data['pull_requests']);
    expect(mine.length).toBeGreaterThan(0);
    expect(mine.every((pr) => pr['mine'] === true)).toBe(true);
    const reviews = list(
      (await call(client, 'open_prs', { role: 'reviewer' })).data['pull_requests'],
    );
    expect(reviews.every((pr) => pr['review_requested_from_you'] === true)).toBe(true);
    expect(mine.length + reviews.length).toBeLessThanOrEqual(any.length + reviews.length);
    const one = await call(client, 'open_prs', { repo: 'tidewater/harbor-web', limit: 1 });
    expect(list(one.data['pull_requests'])).toHaveLength(1);
  });

  it('recent_activity lists what happened, newest first, within the days asked for', async () => {
    const client = await connect();
    const week = await call(client, 'recent_activity');
    const events = list(week.data['events']);
    expect(events.length).toBeGreaterThan(3);
    const times = events.map((event) => event['at'] as string);
    expect([...times].sort().reverse()).toEqual(times);
    expect(times.every((at) => at >= new Date(NOW.getTime() - 7 * 86_400_000).toISOString())).toBe(
      true,
    );
    expect(events[0]).toMatchObject({ url: expect.stringMatching(/^https:\/\//) as string });

    const day = await call(client, 'recent_activity', { days: 1, limit: 200 });
    expect(day.data['total'] as number).toBeLessThanOrEqual(week.data['total'] as number);
    const mine = await call(client, 'recent_activity', {
      involving_me: true,
      repo: 'tidewater/harbor-web',
    });
    expect(
      list(mine.data['events']).every((event) => event['repo'] === 'tidewater/harbor-web'),
    ).toBe(true);
  });

  it('preflight_findings lists what preflight found, secrets first, and never a line of a file', async () => {
    const client = await connect();
    const { data, text } = await call(client, 'preflight_findings');
    expect(data).toMatchObject({
      preflight: 'ready',
      version: '0.1.0',
      secrets: 1,
      other_findings: 5,
      dashboard: 'http://127.0.0.1:4242/repos',
    });
    expect(data['hint']).toBeUndefined();
    const clones = list(data['clones']);
    expect(clones.map((clone) => clone['repo'])).toEqual([
      'rowan-vale/homelab',
      'rowan-vale/notes-engine',
    ]);
    expect(list(clones[0]?.['findings'])[0]).toEqual({
      rule: 'PF002',
      name: 'secret-assignment',
      severity: 'error',
      secret: true,
      file: 'ansible/group_vars/all.yml',
      line: 12,
      message: "Hardcoded credential assigned to 'backup_password'",
      fix: 'Remove the value and load it from the environment or a secret manager.',
    });
    expect(text).not.toContain('snippet');

    const one = await call(client, 'preflight_findings', { repo: 'notes-engine' });
    expect(one.data).toMatchObject({
      secrets: 0,
      other_findings: 3,
      dashboard: 'http://127.0.0.1:4242/repos/rowan-vale/notes-engine',
    });
    expect(list(one.data['clones'])).toHaveLength(1);
  });

  it('preflight_findings says so when preflight is not installed, or turned off', async () => {
    const other = openDatabase(':memory:');
    const source = { open: () => ({ db: other, close: () => undefined }) };
    writeStatus(other, { state: 'not-installed', version: null }, NOW);
    const { data } = await call(await connect(source), 'preflight_findings');
    expect(data).toMatchObject({ preflight: 'not-installed', secrets: 0, other_findings: 0 });
    expect(data['hint']).toContain('pipx install git-preflight');
    expect(data['note']).toBeUndefined();

    writeStatus(other, { state: 'off', version: null }, NOW);
    const off = await call(await connect(source), 'preflight_findings');
    expect(off.data['hint']).toContain('turned off');
    other.close();
  });

  it('agent_activity lists the sessions, the waiting one first, with metadata only', async () => {
    const client = await connect();
    const { data } = await call(client, 'agent_activity', { repo: cloned });
    expect(data).toMatchObject({ waiting_for_user: 1, working: 0 });
    expect(data['this_week']).toBeUndefined();
    expect(list(data['sessions'])).toEqual([
      {
        state: 'waiting',
        repo: cloned,
        branch: 'feature/search',
        started: ago(90),
        last_active: ago(12),
        waiting_since: ago(11),
        active_minutes: 78,
        prompts: 3,
        tool_calls: 10,
        resume: 'claude --resume asking',
      },
      {
        state: 'done',
        repo: cloned,
        branch: 'feature/search',
        started: ago(90),
        last_active: ago(40),
        active_minutes: 50,
        prompts: 3,
        tool_calls: 10,
        resume: 'claude --resume finished',
      },
    ]);
    // With the demo's own sessions: one more that waits, and one at work.
    const all = await call(client, 'agent_activity');
    expect(all.data).toMatchObject({ waiting_for_user: 2, working: 1 });
    expect(
      list(all.data['sessions'])
        .slice(0, 3)
        .map((session) => session['state']),
    ).toEqual(['waiting', 'waiting', 'working']);
    expect(all.data['this_week']).toMatchObject({
      agent_hours: expect.any(Number) as number,
      commits_likely_by_an_agent: expect.any(Number) as number,
      note: expect.stringContaining('estimate') as string,
    });
  });

  it('agent_activity leaves out the sessions of a team at work, which the page shows as the team', async () => {
    const teams = openDatabase(':memory:');
    try {
      seedDemo(teams, NOW, 'UTC', 'http://127.0.0.1:4400');
      const ids = loadAgents(teams, NOW, 'UTC').swarms.flatMap((swarm) =>
        swarm.sessions.map((session) => session.id),
      );
      expect(ids).toHaveLength(11);
      const client = await connect({ open: () => ({ db: teams, close: () => undefined }) });
      const { data } = await call(client, 'agent_activity');
      const resumes = list(data['sessions']).map((session) => session['resume']);
      expect(resumes.length).toBeGreaterThan(0);
      for (const id of ids) expect(resumes).not.toContain(`claude --resume ${id}`);
    } finally {
      teams.close();
    }
  });

  it('weekly_summary adds the week up', async () => {
    const client = await connect();
    const { data } = await call(client, 'weekly_summary');
    expect(data).toMatchObject({
      week_starts: '2026-03-02',
      commits: expect.any(Number) as number,
      pull_requests_merged: expect.any(Number) as number,
      still_needs_you: 16,
      agent_hours: expect.any(Number) as number,
    });
    expect(list(data['by_day'])).toHaveLength(7);
    expect(list(data['finished']).length).toBeGreaterThan(0);
  });

  it('weekly_summary counts the missions Conductor finished, as finished work of their day', async () => {
    const conductor = openDatabase(':memory:');
    seedConductor(conductor, {
      readAt: NOW.toISOString(),
      missions: [
        mission('m-1', NOW.toISOString(), {
          name: 'Lint rules',
          state: 'completed',
          endedAt: ago(60),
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
            endedAt: ago(60),
            link: 'http://127.0.0.1:3000/missions/m-1/result',
          },
        }),
      ],
    });
    const client = await connect({ open: () => ({ db: conductor, close: () => undefined }) });
    const { data } = await call(client, 'weekly_summary');
    expect(data).toMatchObject({ missions_finished: 1, pull_requests_merged: 0 });
    // Wednesday 4 March, the third day of the week.
    expect(list(data['by_day']).map((day) => day['finished'])).toEqual([0, 0, 1, 0, 0, 0, 0]);
    expect(list(data['finished'])).toEqual([
      {
        kind: 'mission',
        repo: 'tidewater/harbor-api',
        title: 'Lint rules',
        at: ago(60),
        url: 'http://127.0.0.1:3000/missions/m-1/result',
      },
    ]);
    conductor.close();
  });

  it('refuses arguments that are not what a tool takes', async () => {
    const client = await connect();
    for (const [name, args] of [
      ['needs_you', { limit: 0 }],
      ['needs_you', { limit: 'many' }],
      ['list_repos', { only: 'everything' }],
      ['recent_activity', { days: 400 }],
      ['repo_status', {}],
    ] as const) {
      const result = await call(client, name, args);
      expect(result.isError, `${name} ${JSON.stringify(args)}`).toBe(true);
    }
  });

  it('says what is wrong when there is no cache, and never why it could not be read', async () => {
    const none = await connect({
      open: () => ({
        problem: 'repo-pulse has not run on this machine yet. Start it with: repo-pulse start',
      }),
    });
    const result = await call(none, 'needs_you');
    expect(result).toMatchObject({
      isError: true,
      text: 'repo-pulse has not run on this machine yet. Start it with: repo-pulse start',
    });

    let closed = 0;
    const broken = openDatabase(':memory:');
    broken.exec('DROP TABLE work_items');
    const failing = await connect({
      open: () => ({
        db: broken,
        close: () => {
          closed++;
        },
      }),
    });
    const failed = await call(failing, 'needs_you');
    expect(failed).toMatchObject({ isError: true, text: 'repo-pulse could not read its cache.' });
    expect(closed).toBe(1);
    broken.close();
  });
});

describe('repo-pulse mcp', () => {
  let io: FakeIo;
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'repo-pulse-mcp-'));
  });
  afterAll(async () => {
    await io.remove();
    rmSync(dir, { recursive: true, force: true });
  });

  it('serves the cache on this machine until the agent closes the connection', async () => {
    const data = path.join(dir, 'data');
    const seeded = openDatabase(databaseFile(data));
    seedDemo(seeded, NOW, 'UTC');
    seeded.close();
    io = fakeIo({ env: { REPO_PULSE_DATA_DIR: data, REPO_PULSE_PORT: '5151' }, now: NOW });

    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    const done = mcp(io, serverSide, new Promise(() => undefined));
    const client = new Client({ name: 'test', version: '1' });
    await client.connect(clientSide);

    const needs = await call(client, 'needs_you', { limit: 1 });
    expect(needs.data).toMatchObject({ total: 15, dashboard: 'http://127.0.0.1:5151/' });
    // The cache is opened for each call and closed again, so the file is free in between.
    expect((await call(client, 'unpushed_work')).data['total']).toBe(2);

    await client.close();
    expect(await done).toBe(0);
    expect(io.lines).toEqual([]);
    expect(io.errors).toEqual([]);
  });

  it('ends when the program that started it goes away, and says when repo-pulse never ran', async () => {
    const empty = fakeIo({
      env: { REPO_PULSE_DATA_DIR: path.join(dir, 'nothing-here') },
      now: NOW,
    });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    let end: () => void = () => undefined;
    const done = mcp(empty, serverSide, new Promise((resolve) => (end = resolve)));
    const client = new Client({ name: 'test', version: '1' });
    await client.connect(clientSide);
    const result = await call(client, 'needs_you');
    expect(result.isError).toBe(true);
    expect(result.text).toContain('repo-pulse has not run on this machine yet');
    end();
    expect(await done).toBe(0);
    await empty.remove();
  });
});
