import type { FakeCoppicerState } from './fake.js';

/*
 * A Coppicer's state, invented and the same on every run for the same
 * "now". It is what the stand-in serves in the demo and in tests, and it
 * names only the demo's own invented repositories. It is written as
 * Coppicer would send it (contract §5.2), links as paths, so it can be
 * served at any address.
 */

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

type Fields = Record<string, unknown>;

/**
 * The Claude Code session an agent of one of the two teams at work runs
 * in. The demo seeds these sessions too, so the ids are made from the
 * agent's and the mission's, the same on every run, in a session's shape.
 */
export function demoSessionId(mission: string, agentId: string): string {
  const hex = (id: string) => id.slice(2);
  return `d${hex(agentId)}5e5-${hex(mission)}-4a7b-8c9d-0e1f2a3b${hex(agentId)}`;
}

/** One agent of a tree, as Coppicer sends it. */
function agent(
  mission: string,
  id: string,
  parent: string | null,
  name: string,
  depth: number,
  state: string,
  startedAt: string,
  extra: Fields = {},
): Fields {
  return {
    id,
    parent,
    name,
    depth,
    sessionId: null,
    state,
    role: depth === 1 ? 'lead' : depth === 2 ? 'specialist' : 'worker',
    startedAt,
    endedAt: null,
    lastProgressAt: null,
    spendUsd: null,
    link: `/missions/${mission}/agents/${id}`,
    ...extra,
  };
}

/** The state of a made-up Coppicer at `now`: seven missions on the demo's repositories, five items waiting. */
export function fakeCoppicerState(now: Date): FakeCoppicerState {
  const at = (ms: number): string => new Date(now.getTime() + ms).toISOString();
  const minutes = (count: number): number => count * MINUTE;
  const nextHour = Math.ceil(now.getTime() / (60 * MINUTE)) * 60 * MINUTE;

  const missions: Fields[] = [
    {
      id: 'm-4c1e',
      project: 'tidewater/harbor-api',
      name: 'Payments retry',
      formation: 'lead-and-specialists',
      state: 'running',
      stalled: false,
      startedAt: at(-minutes(48)),
      endedAt: null,
      lastProgressAt: at(-minutes(1)),
      progress: { agentsDone: 1, agentsTotal: 7, stepsDone: 9, stepsTotal: 20 },
      needsOperator: 2,
      budgets: {
        spendUsd: { used: 2.4, limit: 10, estimated: true },
        tokens: { used: 1_200_000, limit: 3_000_000 },
        minutes: { used: 48, limit: 90 },
        agents: { used: 7, limit: 12 },
        // Two working, one waiting for an approval and one stuck hold every live slot,
        // which is why webhook-replay is queued for one.
        liveAgents: { used: 4, limit: 4 },
        depth: { used: 3, limit: 4 },
      },
      result: null,
      link: '/missions/m-4c1e',
    },
    {
      id: 'm-5d20',
      project: 'rowan-vale/notes-engine',
      name: 'Search index',
      formation: 'lead-and-workers',
      state: 'running',
      stalled: false,
      startedAt: at(-minutes(34)),
      endedAt: null,
      lastProgressAt: at(-minutes(2)),
      progress: { agentsDone: 3, agentsTotal: 5, stepsDone: 12, stepsTotal: 18 },
      needsOperator: 0,
      budgets: {
        spendUsd: { used: 1.1, limit: 6, estimated: true },
        minutes: { used: 34, limit: 60 },
        agents: { used: 5, limit: 6 },
        liveAgents: { used: 2, limit: 6 },
      },
      result: null,
      link: '/missions/m-5d20',
    },
    {
      id: 'm-61b7',
      project: 'rowan-vale/tinycron',
      name: 'Timezone fixes',
      formation: 'pair',
      state: 'running',
      stalled: true,
      startedAt: at(-minutes(70)),
      endedAt: null,
      lastProgressAt: at(-minutes(25)),
      progress: { agentsDone: 0, agentsTotal: 2, stepsDone: 3, stepsTotal: 8 },
      needsOperator: 0,
      budgets: {
        spendUsd: { used: 0.8, limit: 5, estimated: true },
        liveAgents: { used: 2, limit: 4 },
      },
      result: null,
      link: '/missions/m-61b7',
    },
    {
      id: 'm-6a90',
      project: 'fernhill-labs/docs-site',
      name: 'Docs pass',
      formation: 'pair',
      state: 'review',
      stalled: false,
      startedAt: at(-minutes(95)),
      endedAt: null,
      lastProgressAt: at(-minutes(20)),
      // The writer is done; the lead waits for the operator's review, so it is not.
      progress: { agentsDone: 1, agentsTotal: 2, stepsDone: 6, stepsTotal: 6 },
      needsOperator: 1,
      budgets: { spendUsd: { used: 3.1, limit: 8, estimated: true } },
      result: {
        outcome: 'ready_to_review',
        reason: null,
        gaps: 0,
        branch: 'coppicer/m-6a90/team',
        base: 'main',
        filesChanged: 9,
        additions: 340,
        deletions: 52,
        checks: { passed: 12, failed: 0 },
        spendUsd: 3.1,
        endedAt: at(-minutes(20)),
        link: '/missions/m-6a90/result',
      },
      link: '/missions/m-6a90',
    },
    {
      id: 'm-7e02',
      project: 'fernhill-labs/quillmark',
      name: 'Fixture cleanup',
      formation: 'lead-and-workers',
      state: 'capped',
      stalled: false,
      startedAt: at(-minutes(120)),
      endedAt: null,
      lastProgressAt: at(-minutes(11)),
      progress: { agentsDone: 1, agentsTotal: 3, stepsDone: 7, stepsTotal: 11 },
      needsOperator: 1,
      budgets: {
        spendUsd: { used: 10, limit: 10, estimated: true },
        liveAgents: { used: 0, limit: 4 },
      },
      result: null,
      link: '/missions/m-7e02',
    },
    {
      id: 'm-3b55',
      project: 'rowan-vale/atlas-cli',
      name: 'Lint rules',
      formation: 'pair',
      state: 'completed',
      stalled: false,
      startedAt: at(-2 * DAY - minutes(70)),
      endedAt: at(-2 * DAY),
      lastProgressAt: at(-2 * DAY - minutes(5)),
      progress: { agentsDone: 2, agentsTotal: 2, stepsDone: 5, stepsTotal: 5 },
      needsOperator: 0,
      budgets: { spendUsd: { used: 1.9, limit: 5, estimated: true } },
      result: {
        outcome: 'merged',
        reason: null,
        gaps: 0,
        branch: 'coppicer/m-3b55/team',
        base: 'main',
        filesChanged: 14,
        additions: 120,
        deletions: 87,
        checks: { passed: 9, failed: 0 },
        spendUsd: 1.9,
        endedAt: at(-2 * DAY),
        link: '/missions/m-3b55/result',
      },
      link: '/missions/m-3b55',
    },
    {
      id: 'm-2f19',
      project: 'tidewater/harbor-web',
      name: 'Cache warmup',
      formation: 'lead-and-workers',
      state: 'failed',
      stalled: false,
      startedAt: at(-3 * DAY - minutes(40)),
      endedAt: at(-3 * DAY),
      lastProgressAt: at(-3 * DAY - minutes(12)),
      progress: { agentsDone: 1, agentsTotal: 3, stepsDone: 4, stepsTotal: 9 },
      needsOperator: 1,
      budgets: { spendUsd: { used: 2.2, limit: 6, estimated: true } },
      result: {
        outcome: 'failed',
        reason: 'lead_failed',
        gaps: 2,
        branch: 'coppicer/m-2f19/team',
        base: 'main',
        filesChanged: null,
        additions: null,
        deletions: null,
        checks: null,
        spendUsd: 2.2,
        endedAt: at(-3 * DAY),
        link: '/missions/m-2f19/result',
      },
      link: '/missions/m-2f19',
    },
  ];

  const payments = 'm-4c1e';
  const search = 'm-5d20';
  const timezone = 'm-61b7';
  const docs = 'm-6a90';
  const fixtures = 'm-7e02';
  const lint = 'm-3b55';
  const cache = 'm-2f19';
  const trees: Record<string, Fields[]> = {
    [payments]: [
      agent(payments, 'a-09be', null, 'lead', 1, 'working', at(-minutes(48))),
      agent(payments, 'a-0b77', 'a-09be', 'refunds', 2, 'waiting', at(-minutes(44))),
      agent(payments, 'a-0b81', 'a-09be', 'ledger', 2, 'stuck', at(-minutes(43))),
      agent(payments, 'a-0c41', 'a-0b77', 'adapter-refunds', 3, 'approval', at(-minutes(30))),
      agent(payments, 'a-0c52', 'a-0b77', 'retry-policy', 3, 'done', at(-minutes(29)), {
        endedAt: at(-minutes(9)),
      }),
      agent(payments, 'a-0c66', 'a-0b81', 'ledger-tests', 3, 'working', at(-minutes(21))),
      agent(payments, 'a-0c70', 'a-0b81', 'webhook-replay', 3, 'queued', at(-minutes(4))),
    ],
    [search]: [
      agent(search, 'a-1a02', null, 'lead', 1, 'working', at(-minutes(34))),
      agent(search, 'a-1a13', 'a-1a02', 'tokenizer', 2, 'done', at(-minutes(30)), {
        endedAt: at(-minutes(18)),
      }),
      agent(search, 'a-1a24', 'a-1a02', 'ranking', 2, 'done', at(-minutes(30)), {
        endedAt: at(-minutes(12)),
      }),
      agent(search, 'a-1a35', 'a-1a02', 'snippets', 2, 'done', at(-minutes(26)), {
        endedAt: at(-minutes(6)),
      }),
      agent(search, 'a-1a46', 'a-1a02', 'index-tests', 2, 'working', at(-minutes(5))),
    ],
    [timezone]: [
      agent(timezone, 'a-2b01', null, 'lead', 1, 'working', at(-minutes(70))),
      agent(timezone, 'a-2b12', 'a-2b01', 'dst-cases', 2, 'stuck', at(-minutes(60))),
    ],
    [docs]: [
      agent(docs, 'a-3c01', null, 'lead', 1, 'review', at(-minutes(95))),
      agent(docs, 'a-3c12', 'a-3c01', 'writer', 2, 'done', at(-minutes(90)), {
        endedAt: at(-minutes(22)),
      }),
    ],
    [fixtures]: [
      agent(fixtures, 'a-4d01', null, 'lead', 1, 'capped', at(-minutes(120))),
      agent(fixtures, 'a-4d12', 'a-4d01', 'snapshots', 2, 'done', at(-minutes(110)), {
        endedAt: at(-minutes(40)),
      }),
      agent(fixtures, 'a-4d23', 'a-4d01', 'golden-files', 2, 'held', at(-minutes(80))),
    ],
    [lint]: [
      agent(lint, 'a-5e01', null, 'lead', 1, 'done', at(-2 * DAY - minutes(70)), {
        endedAt: at(-2 * DAY),
      }),
      agent(lint, 'a-5e12', 'a-5e01', 'rules', 2, 'done', at(-2 * DAY - minutes(65)), {
        endedAt: at(-2 * DAY - minutes(10)),
      }),
    ],
    [cache]: [
      agent(cache, 'a-6f01', null, 'lead', 1, 'failed', at(-3 * DAY - minutes(40)), {
        endedAt: at(-3 * DAY),
      }),
      agent(cache, 'a-6f12', 'a-6f01', 'warmers', 2, 'done', at(-3 * DAY - minutes(35)), {
        endedAt: at(-3 * DAY - minutes(15)),
      }),
      agent(cache, 'a-6f23', 'a-6f01', 'cache-keys', 2, 'stopped', at(-3 * DAY - minutes(35)), {
        endedAt: at(-3 * DAY),
      }),
    ],
  };

  // The two teams at work run in sessions the demo has as well; an agent still queued has none yet.
  for (const mission of [payments, search]) {
    trees[mission] = (trees[mission] ?? []).map((one) =>
      one['state'] === 'queued'
        ? one
        : { ...one, sessionId: demoSessionId(mission, String(one['id'])) },
    );
  }

  const attention: Fields[] = [
    {
      id: 'ap-118',
      kind: 'approval',
      mission: payments,
      project: 'tidewater/harbor-api',
      agent: 'a-0c41',
      askedBy: 'a-09be',
      riskClass: 'outside-worktree',
      since: at(-minutes(3)),
      expiresAt: at(minutes(14)),
      title: 'Approval: a shell command that reaches outside the worktree',
      link: '/attention/ap-118',
    },
    {
      id: 'qu-042',
      kind: 'question',
      mission: payments,
      project: 'tidewater/harbor-api',
      agent: 'a-0b81',
      askedBy: 'a-09be',
      riskClass: null,
      since: at(-minutes(6)),
      expiresAt: null,
      title: 'Question: the team needs a decision to go on',
      link: '/attention/qu-042',
    },
    {
      id: 'rv-031',
      kind: 'review',
      mission: docs,
      project: 'fernhill-labs/docs-site',
      agent: null,
      askedBy: 'a-3c01',
      riskClass: null,
      since: at(-minutes(20)),
      expiresAt: null,
      title: 'Result ready to review',
      link: '/attention/rv-031',
    },
    {
      id: 'cp-012',
      kind: 'capped',
      mission: fixtures,
      project: 'fernhill-labs/quillmark',
      agent: null,
      askedBy: 'a-4d01',
      riskClass: null,
      since: at(-minutes(11)),
      expiresAt: null,
      title: 'Budget reached: the team is held',
      link: '/attention/cp-012',
    },
    {
      id: 'fl-009',
      kind: 'failed',
      mission: cache,
      project: 'tidewater/harbor-web',
      agent: 'a-6f01',
      askedBy: 'a-6f01',
      riskClass: null,
      since: at(-3 * DAY),
      expiresAt: null,
      title: 'Mission failed',
      link: '/attention/fl-009',
    },
  ];

  return {
    meta: {
      name: 'coppicer',
      onHold: false,
      killSwitch: false,
      budgets: {
        // The global spend in meta (contract §5.1), which Coppicer keeps per day against its
        // daily cap (SAFETY.md, limit 3): what every mission spent today. The five open teams
        // started within the last two hours and the other two ended days ago, so it is the
        // five added up, still under the default daily cap of $25.
        spendUsd: { used: 17.4, limit: 25, estimated: true },
        tokens: { used: 2_400_000, limit: 10_000_000 },
        // The live agents of every team, added up.
        liveAgents: { used: 8, limit: 16 },
      },
      usage: [
        {
          name: 'Claude plan',
          usedShare: 0.62,
          resetsAt: new Date(nextHour + 60 * MINUTE).toISOString(),
        },
      ],
      waiting: attention.length,
    },
    missions,
    trees,
    attention,
  };
}
