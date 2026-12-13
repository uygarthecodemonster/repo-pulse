import type { Agents, AgentSession } from '@repo-pulse/shared';

/** Friday 13 March 2026, three in the afternoon, on the clock of whoever runs the tests. */
export const NOW = new Date(2026, 2, 13, 15, 0);
export const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();

/** One session, for tests. Every name in it is invented. */
export function session(changes: Partial<AgentSession> = {}): AgentSession {
  const id = changes.id ?? 'session-1';
  return {
    id,
    state: 'done',
    repo: 'tidewater/harbor-api',
    name: 'harbor-api',
    folder: '/home/rowan/code/harbor-api',
    branch: 'main',
    startedAt: ago(200),
    lastAt: ago(120),
    waitingSince: null,
    activeSince: ago(160),
    activeMs: 70 * 60_000,
    turns: 3,
    toolCalls: 120,
    tools: [
      { name: 'Read', count: 60 },
      { name: 'Edit', count: 30 },
      { name: 'Bash', count: 20 },
    ],
    tokens: { input: 1_250_000, output: 48_200 },
    commits: 2,
    title: null,
    resume: `claude --resume ${id}`,
    editor: 'vscode://file//home/rowan/code/harbor-api',
    mission: null,
    ...changes,
  };
}

const WEEKS = ['2026-02-23', '2026-03-02', '2026-03-09'];

/** A small answer of the agents route: one session in each state, three weeks, two rows of timeline. */
export function agents(changes: Partial<Agents> = {}): Agents {
  return {
    enabled: true,
    unrecognised: 0,
    sessions: [
      session({
        id: 'asking',
        state: 'waiting',
        branch: 'feat/idempotency-keys',
        lastAt: ago(6),
        waitingSince: ago(5),
        commits: 0,
      }),
      session({
        id: 'busy',
        state: 'working',
        repo: 'rowan-vale/notes-engine',
        name: 'notes-engine',
        folder: '/home/rowan/code/notes-engine',
        branch: 'feat/sync-engine',
        lastAt: ago(0),
        activeSince: ago(58),
        editor: 'vscode://file//home/rowan/code/notes-engine',
      }),
      session({ id: 'finished' }),
      session({
        id: 'broken',
        state: 'failed',
        repo: 'rowan-vale/tinycron',
        name: 'tinycron',
        lastAt: ago(27 * 60),
        commits: 0,
        tokens: null,
      }),
      session({
        id: 'quiet',
        state: 'unknown',
        repo: null,
        name: 'scratch',
        folder: '',
        branch: null,
        lastAt: ago(50 * 60),
        tools: [],
        toolCalls: 0,
        tokens: null,
        commits: 0,
        editor: null,
      }),
    ],
    weeks: WEEKS.map((week, index) => ({
      week,
      hours: [4.5, 0, 12][index] ?? 0,
      sessions: [3, 0, 7][index] ?? 0,
      agentCommits: [6, 0, 9][index] ?? 0,
      otherCommits: [10, 0, 5][index] ?? 0,
    })),
    timeline: {
      from: ago(7 * 24 * 60),
      to: NOW.toISOString(),
      rows: [
        {
          repo: 'tidewater/harbor-api',
          name: 'harbor-api',
          hours: 3.5,
          sessions: 2,
          lastAt: ago(120),
          spans: [
            { from: ago(6 * 24 * 60), to: ago(6 * 24 * 60 - 150) },
            { from: ago(180), to: ago(120) },
          ],
        },
        {
          repo: null,
          name: 'scratch',
          hours: 0.5,
          sessions: 1,
          lastAt: ago(50 * 60),
          spans: [{ from: ago(50 * 60 + 30), to: ago(50 * 60) }],
        },
      ],
    },
    ...changes,
  };
}
