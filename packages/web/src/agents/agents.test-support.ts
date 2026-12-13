import type {
  Agents,
  AgentsConductor,
  AgentSession,
  NeedItem,
  Swarm,
  SwarmAgent,
} from '@repo-pulse/shared';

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
    swarms: [],
    conductor: null,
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

/** The address of the Conductor of the tests. */
export const CONDUCTOR = 'http://127.0.0.1:3000';

/** One agent of the team `m-1`, at work. Every name in it is invented. */
export function teamAgent(id: string, changes: Partial<SwarmAgent> = {}): SwarmAgent {
  return {
    id,
    name: id,
    depth: 1,
    parent: null,
    state: 'working',
    word: 'Working',
    startedAt: ago(34),
    endedAt: null,
    spendUsd: null,
    session: null,
    link: `${CONDUCTOR}/missions/m-1/agents/${id}`,
    linkTo: 'agent',
    ...changes,
  };
}

/**
 * A team of Conductor's, as it was read a moment ago: "Payments retry" on
 * harbor-api, a lead with a specialist and a worker under it, the worker
 * waiting for the user.
 */
export function swarm(changes: Partial<Swarm> = {}): Swarm {
  return {
    id: 'm-1',
    repo: 'tidewater/harbor-api',
    name: 'Payments retry',
    state: 'running',
    stalled: false,
    budgets: {
      spendUsd: { used: 2.4, limit: 10 },
      tokens: { used: 1_200_000, limit: 3_000_000 },
      minutes: { used: 34, limit: 90 },
      agents: { used: 7, limit: 12 },
      liveAgents: null,
      depth: null,
      spendEstimated: true,
    },
    progress: { agentsDone: 3, agentsTotal: 7, stepsDone: 0, stepsTotal: 0 },
    needsOperator: 1,
    waiting: {
      count: 3,
      link: `${CONDUCTOR}/attention/i-1`,
      title: '3 approvals waiting in Payments retry',
      since: ago(4),
      expiresAt: null,
    },
    turn: null,
    link: `${CONDUCTOR}/missions/m-1`,
    source: 'conductor',
    readAt: ago(0),
    live: true,
    claimed: true,
    agents: [
      teamAgent('lead', { startedAt: ago(60), spendUsd: 1.2 }),
      teamAgent('specialist', { parent: 'lead', depth: 2 }),
      teamAgent('worker', {
        parent: 'specialist',
        depth: 3,
        state: 'waiting',
        word: 'Waiting for you',
      }),
    ],
    sessions: [],
    ...changes,
  };
}

/**
 * What a team waits for the user with, apart from what it asks, as the
 * server words its need: "Docs pass", of mission `m-2`, ready to review.
 */
export function teamNeed(changes: Partial<NeedItem> = {}): NeedItem {
  return {
    id: 'mission-review:m-2',
    kind: 'mission-review',
    urgency: 'soon',
    repo: 'fernhill-labs/docs-site',
    title: 'Docs pass is ready to review',
    evidence: '9 files changed, +340 −52, checks passed.',
    risk: 'Nothing of it is merged until you review it in Conductor.',
    since: ago(20),
    primary: { label: 'Review result', method: 'link', target: `${CONDUCTOR}/missions/m-2/result` },
    more: [{ label: 'Open mission', method: 'link', target: `${CONDUCTOR}/missions/m-2` }],
    ...changes,
  };
}

/** Conductor as the Agents view hears of it: connected, read a moment ago. */
export function conductor(changes: Partial<AgentsConductor> = {}): AgentsConductor {
  return {
    state: 'connected',
    readAt: ago(0),
    live: true,
    onHold: false,
    killed: false,
    budgets: [{ name: 'spendUsd', used: 4.2, limit: 25, estimated: true }],
    usage: [{ name: 'Claude plan', usedShare: 0.62, resetsAt: ago(-60) }],
    link: `${CONDUCTOR}/`,
    ...changes,
  };
}
