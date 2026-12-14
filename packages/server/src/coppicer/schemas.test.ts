import { describe, expect, it } from 'vitest';
import {
  LIMITS,
  parseAttention,
  parseMeta,
  parseMission,
  parseMissions,
  parseTree,
  toTreeAgent,
} from './schemas.js';

const BASE = 'http://127.0.0.1:3000';
const READ_AT = '2026-12-12T14:32:30.000Z';
const GENERATED = '2026-12-12T14:32:10Z';

const envelope = (key: string, items: unknown[], extra: Record<string, unknown> = {}) => ({
  contract: 1,
  generatedAt: GENERATED,
  [key]: items,
  ...extra,
});

const MISSION = {
  id: 'm-7f3a',
  project: 'Northwind/Ledger-API',
  name: 'Payments migration',
  formation: 'lead-and-specialists',
  state: 'running',
  stalled: false,
  startedAt: '2026-12-12T13:54:00Z',
  endedAt: null,
  lastProgressAt: '2026-12-12T15:30:00+01:00',
  progress: { agentsDone: 3, agentsTotal: 7, stepsDone: 9, stepsTotal: 20 },
  needsOperator: 2,
  budgets: {
    spendUsd: { used: 2.4, limit: 10, estimated: true },
    tokens: { used: 1_200_000, limit: null },
    minutes: { used: 34, limit: 90 },
    agents: { used: 7, limit: 12 },
    liveAgents: { used: 5, limit: 8 },
    depth: { used: 3, limit: 4 },
  },
  result: null,
  link: 'http://127.0.0.1:3000/missions/m-7f3a',
};

const ITEM = {
  id: 'ap-118',
  kind: 'approval',
  mission: 'm-7f3a',
  project: 'northwind/ledger-api',
  agent: 'a-0c41',
  askedBy: 'a-09be',
  riskClass: 'outside-worktree',
  since: '2026-12-12T14:29:08Z',
  expiresAt: '2026-12-12T14:44:08Z',
  title: 'Approval: a shell command that reaches outside the worktree',
  link: 'http://127.0.0.1:3000/attention/ap-118',
};

const AGENT = {
  id: 'a-09be',
  parent: null,
  name: 'lead',
  depth: 1,
  sessionId: '6f1d2c3b-0a9e-4c4f-9d51-2b7e8a1c0f42',
  worktree: '/home/sam/.coppicer/worktrees/ledger-api/m-7f3a/lead',
  branch: 'coppicer/m-7f3a/team',
  state: 'working',
  role: 'lead',
  startedAt: '2026-12-12T13:54:00Z',
  endedAt: null,
  lastProgressAt: '2026-12-12T14:30:00Z',
  progress: { done: 3, total: 5 },
  spendUsd: 0.9,
  link: '/missions/m-7f3a/agents/a-09be',
};

/** The value of an answer that has to be one, so a test fails plainly when it is not. */
function valueOf<T>(parsed: { kind: string; value?: T }): T {
  if (parsed.kind !== 'ok' || parsed.value === undefined) {
    throw new Error(`expected an answer, got ${parsed.kind}`);
  }
  return parsed.value;
}

describe('the envelope', () => {
  it('is not understood when it is not an object with a version, a time and the list', () => {
    const bodies: unknown[] = [
      null,
      'missions',
      42,
      [MISSION],
      {},
      { generatedAt: GENERATED, missions: [] },
      { contract: '1', generatedAt: GENERATED, missions: [] },
      { contract: 1.5, generatedAt: GENERATED, missions: [] },
      { contract: 1, missions: [] },
      { contract: 1, generatedAt: 'yesterday', missions: [] },
      { contract: 1, generatedAt: '2026-12-12T14:32:10', missions: [] },
      { contract: 1, generatedAt: GENERATED },
      { contract: 1, generatedAt: GENERATED, missions: { 'm-1': MISSION } },
    ];
    for (const body of bodies) {
      expect(parseMissions(body, BASE, READ_AT), JSON.stringify(body)).toEqual({
        kind: 'unexpected',
      });
    }
  });

  it('says which contract a Coppicer speaks when it is another one', () => {
    expect(parseMissions({ contract: 2, missions: 'anything' }, BASE, READ_AT)).toEqual({
      kind: 'mismatch',
      contract: 2,
    });
    expect(parseAttention({ contract: 0 }, BASE)).toEqual({ kind: 'mismatch', contract: 0 });
    expect(parseTree({ contract: 3, generatedAt: GENERATED, agents: [] }, BASE, 'm-1')).toEqual({
      kind: 'mismatch',
      contract: 3,
    });
    expect(parseMission({ contract: 2, mission: MISSION }, BASE, READ_AT)).toEqual({
      kind: 'mismatch',
      contract: 2,
    });
  });

  it('reads an empty list as nothing, and says when the answer was made', () => {
    expect(parseMissions(envelope('missions', []), BASE, READ_AT)).toEqual({
      kind: 'ok',
      value: [],
      generatedAt: '2026-12-12T14:32:10.000Z',
      skipped: 0,
    });
  });
});

describe('parseMissions', () => {
  it('turns a mission into repo-pulse’s own shape', () => {
    expect(valueOf(parseMissions(envelope('missions', [MISSION]), BASE, READ_AT))).toEqual([
      {
        id: 'm-7f3a',
        project: 'Northwind/Ledger-API',
        repo: 'northwind/ledger-api',
        name: 'Payments migration',
        formation: 'lead-and-specialists',
        state: 'running',
        stalled: false,
        startedAt: '2026-12-12T13:54:00.000Z',
        endedAt: null,
        lastProgressAt: '2026-12-12T14:30:00.000Z',
        progress: { agentsDone: 3, agentsTotal: 7, stepsDone: 9, stepsTotal: 20 },
        needsOperator: 2,
        budgets: {
          spendUsd: { used: 2.4, limit: 10 },
          tokens: { used: 1_200_000, limit: null },
          minutes: { used: 34, limit: 90 },
          agents: { used: 7, limit: 12 },
          liveAgents: { used: 5, limit: 8 },
          depth: { used: 3, limit: 4 },
          spendEstimated: true,
        },
        result: null,
        link: 'http://127.0.0.1:3000/missions/m-7f3a',
        readAt: READ_AT,
      },
    ]);
  });

  it('also finds the list under items', () => {
    expect(valueOf(parseMissions(envelope('items', [MISSION]), BASE, READ_AT))).toHaveLength(1);
  });

  it('skips the missions that are not right, counts them, and keeps the others', () => {
    const broken = [
      { ...MISSION, id: 'has spaces' },
      { ...MISSION, id: 'x'.repeat(65) },
      { ...MISSION, id: 42 },
      { ...MISSION, project: 'local:/home/sam/code/ledger' },
      { ...MISSION, project: 'just-a-name' },
      { ...MISSION, project: '../../etc/passwd' },
      { ...MISSION, project: '../x' },
      { ...MISSION, project: './x' },
      { ...MISSION, project: 'x/..' },
      { ...MISSION, project: 'x/.' },
      { ...MISSION, startedAt: '9999-12-31T23:59:59-23:59' },
      { ...MISSION, startedAt: '0000-01-01T00:00:00+23:59' },
      { ...MISSION, startedAt: 'a while ago' },
      { ...MISSION, startedAt: undefined },
      'not a mission',
      null,
    ];
    const parsed = parseMissions(envelope('missions', [...broken, MISSION]), BASE, READ_AT);
    expect(parsed.kind === 'ok' && parsed.skipped).toBe(broken.length);
    expect(valueOf(parsed).map((mission) => mission.id)).toEqual(['m-7f3a']);
  });

  it('keeps the first of two missions with one id, and counts the second as skipped', () => {
    const parsed = parseMissions(
      envelope('missions', [MISSION, { ...MISSION, name: 'Again' }]),
      BASE,
      READ_AT,
    );
    expect(parsed.kind === 'ok' && parsed.skipped).toBe(1);
    expect(valueOf(parsed).map((mission) => mission.name)).toEqual(['Payments migration']);
  });

  it('cuts a number that is too large down to the largest kept, rather than dropping it', () => {
    const [mission] = valueOf(
      parseMissions(
        envelope('missions', [
          {
            ...MISSION,
            needsOperator: 2e12,
            progress: { agentsDone: 3, agentsTotal: 7, stepsDone: 9, stepsTotal: 2e12 },
          },
        ]),
        BASE,
        READ_AT,
      ),
    );
    expect(mission?.needsOperator).toBe(1e12);
    expect(mission?.progress).toEqual({
      agentsDone: 3,
      agentsTotal: 7,
      stepsDone: 9,
      stepsTotal: 1e12,
    });
  });

  it('keeps a mission in a state it does not know as unknown', () => {
    for (const state of ['paused-by-policy', 'RUNNING', 7, null, undefined, 'stalled']) {
      const [mission] = valueOf(
        parseMissions(envelope('missions', [{ ...MISSION, state }]), BASE, READ_AT),
      );
      expect(mission?.state, String(state)).toBe('unknown');
    }
  });

  it('reads details that are missing or not right as absent', () => {
    const [mission] = valueOf(
      parseMissions(
        envelope('missions', [
          {
            id: 'm-1',
            project: 'northwind/ledger-api',
            startedAt: '2026-12-12T13:54:00Z',
            name: 42,
            formation: 'Has Capitals',
            stalled: 'yes',
            endedAt: 'soon',
            progress: { agentsDone: -1 },
            needsOperator: 2.5,
            budgets: 'lots',
            result: 'ok',
            link: 'http://example.com/missions/m-1',
          },
        ]),
        BASE,
        READ_AT,
      ),
    );
    expect(mission).toMatchObject({
      name: 'm-1',
      formation: null,
      state: 'unknown',
      stalled: false,
      endedAt: null,
      lastProgressAt: null,
      progress: null,
      needsOperator: 0,
      budgets: {
        spendUsd: null,
        tokens: null,
        minutes: null,
        agents: null,
        liveAgents: null,
        depth: null,
        spendEstimated: false,
      },
      result: null,
      link: 'http://127.0.0.1:3000/missions/m-1',
    });
  });

  it('cleans its name, and names it by its id when nothing is left', () => {
    const named = (name: unknown) =>
      valueOf(parseMissions(envelope('missions', [{ ...MISSION, name }]), BASE, READ_AT))[0]?.name;
    expect(named('Pay\u202Ements\nretry\u0000')).toBe('Payments retry');
    expect(named(' \u200b ')).toBe('m-7f3a');
    expect(named('n'.repeat(400))).toHaveLength(120);
  });

  it('takes budgets by known name only, and ignores the rest', () => {
    const body = JSON.parse(
      JSON.stringify(
        envelope('missions', [
          {
            ...MISSION,
            budgets: {
              spendUsd: { used: 1e15, limit: 10 },
              tokens: { used: -5, limit: 10 },
              minutes: { used: 3 },
              gpuHours: { used: 1, limit: 2 },
              spendEstimated: true,
            },
          },
        ]),
      ).replace('"gpuHours"', '"__proto__"'),
    ) as unknown;
    const [mission] = valueOf(parseMissions(body, BASE, READ_AT));
    expect(mission?.budgets).toEqual({
      spendUsd: { used: 1e12, limit: 10 },
      tokens: null,
      minutes: { used: 3, limit: null },
      agents: null,
      liveAgents: null,
      depth: null,
      spendEstimated: true,
    });
    expect(Object.keys(mission?.budgets ?? {})).not.toContain('gpuHours');
    expect(({} as Record<string, unknown>)['used']).toBeUndefined();
  });

  it('reads a result, with codes it does not know as none', () => {
    const result = {
      outcome: 'ready_to_review',
      reason: null,
      gaps: 1,
      branch: 'coppicer/m-7f3a/team',
      base: 'main',
      filesChanged: 9,
      additions: 340,
      deletions: 52,
      checks: { passed: 12, failed: 0 },
      spendUsd: 3.1,
      endedAt: '2026-12-12T14:00:00Z',
      link: '/missions/m-7f3a/result',
    };
    const read = (given: Record<string, unknown>) =>
      valueOf(
        parseMissions(
          envelope('missions', [{ ...MISSION, state: 'review', result: given }]),
          BASE,
          READ_AT,
        ),
      )[0]?.result;
    expect(read(result)).toEqual({
      ...result,
      endedAt: '2026-12-12T14:00:00.000Z',
      link: 'http://127.0.0.1:3000/missions/m-7f3a/result',
    });
    expect(
      read({ outcome: 'abandoned', reason: 'Lead Failed!', link: 'http://example.com/r' }),
    ).toEqual({
      outcome: null,
      reason: null,
      gaps: 0,
      branch: null,
      base: null,
      filesChanged: null,
      additions: null,
      deletions: null,
      checks: null,
      spendUsd: null,
      endedAt: null,
      link: 'http://127.0.0.1:3000/missions/m-7f3a/result',
    });
    expect(read({ outcome: 'failed', reason: 'out_of_coffee' })?.reason).toBe('out_of_coffee');
  });

  it(`keeps at most ${String(LIMITS.missions)} missions of one answer`, () => {
    const many = Array.from({ length: LIMITS.missions + 20 }, (_, index) => ({
      ...MISSION,
      id: `m-${String(index)}`,
    }));
    const parsed = parseMissions(envelope('missions', many), BASE, READ_AT);
    expect(valueOf(parsed)).toHaveLength(LIMITS.missions);
    expect(parsed.kind === 'ok' && parsed.skipped).toBe(20);
  });
});

describe('parseMission', () => {
  it('reads one mission, under mission or as the answer itself', () => {
    const under = valueOf(
      parseMission({ contract: 1, generatedAt: GENERATED, mission: MISSION }, BASE, READ_AT),
    );
    const flat = valueOf(
      parseMission({ ...MISSION, contract: 1, generatedAt: GENERATED }, BASE, READ_AT),
    );
    expect(under?.id).toBe('m-7f3a');
    expect(flat).toEqual(under);
  });

  it('gives no mission when it is not right, and is not understood without an envelope', () => {
    expect(
      parseMission({ contract: 1, generatedAt: GENERATED, mission: { id: 'm-1' } }, BASE, READ_AT),
    ).toEqual({ kind: 'ok', value: null, generatedAt: '2026-12-12T14:32:10.000Z', skipped: 1 });
    expect(parseMission({ contract: 1, mission: MISSION }, BASE, READ_AT)).toEqual({
      kind: 'unexpected',
    });
    expect(parseMission([MISSION], BASE, READ_AT)).toEqual({ kind: 'unexpected' });
    expect(parseMission({ mission: MISSION }, BASE, READ_AT)).toEqual({ kind: 'unexpected' });
  });
});

describe('parseAttention', () => {
  it('turns an item into repo-pulse’s own shape', () => {
    expect(valueOf(parseAttention(envelope('items', [ITEM]), BASE))).toEqual([
      {
        ...ITEM,
        repo: 'northwind/ledger-api',
        since: '2026-12-12T14:29:08.000Z',
        expiresAt: '2026-12-12T14:44:08.000Z',
      },
    ]);
  });

  it('keeps an item of a kind it does not know, as other', () => {
    for (const kind of ['nudge', 'Approval', 3, null]) {
      expect(valueOf(parseAttention(envelope('items', [{ ...ITEM, kind }]), BASE))[0]?.kind).toBe(
        'other',
      );
    }
    for (const kind of ['approval', 'question', 'failed', 'review', 'capped']) {
      expect(valueOf(parseAttention(envelope('items', [{ ...ITEM, kind }]), BASE))[0]?.kind).toBe(
        kind,
      );
    }
  });

  it('reads details that are missing or not right as absent, and still links to the item', () => {
    const [item] = valueOf(
      parseAttention(
        envelope('items', [
          {
            id: 'qu-1',
            mission: 'm-7f3a',
            project: 'northwind/ledger-api',
            since: '2026-12-12T14:29:08Z',
            agent: 'not an id',
            askedBy: ['a-1'],
            riskClass: 'Very Risky',
            expiresAt: 'in a minute',
            title: 'Question:\u200b\u202e which\n\nretry limit',
            link: 'http://evil.example/attention/qu-1',
          },
        ]),
        BASE,
      ),
    );
    expect(item).toEqual({
      id: 'qu-1',
      kind: 'other',
      mission: 'm-7f3a',
      project: 'northwind/ledger-api',
      repo: 'northwind/ledger-api',
      agent: null,
      askedBy: null,
      riskClass: null,
      since: '2026-12-12T14:29:08.000Z',
      expiresAt: null,
      title: 'Question: which retry limit',
      link: 'http://127.0.0.1:3000/attention/qu-1',
    });
    const untitled = valueOf(
      parseAttention(envelope('items', [{ ...ITEM, title: undefined }]), BASE),
    );
    expect(untitled[0]?.title).toBe('');
  });

  it('skips the items that are not right, and keeps at most 200', () => {
    const broken = [
      { ...ITEM, mission: undefined },
      { ...ITEM, since: null },
      { ...ITEM, project: 'nobody' },
    ];
    const parsed = parseAttention(envelope('items', [...broken, ITEM]), BASE);
    expect(parsed.kind === 'ok' && parsed.skipped).toBe(3);
    const many = Array.from({ length: 230 }, (_, index) => ({
      ...ITEM,
      id: `ap-${String(index)}`,
    }));
    expect(valueOf(parseAttention(envelope('items', many), BASE))).toHaveLength(LIMITS.attention);
  });

  it('keeps the first of two items with one id', () => {
    const parsed = parseAttention(envelope('items', [ITEM, { ...ITEM, title: 'Again' }]), BASE);
    expect(parsed.kind === 'ok' && parsed.skipped).toBe(1);
    expect(valueOf(parsed).map((item) => item.title)).toEqual([ITEM.title]);
  });
});

describe('parseTree', () => {
  it('turns each agent into repo-pulse’s own shape, leaving out where it works', () => {
    expect(valueOf(parseTree(envelope('agents', [AGENT]), BASE, 'm-7f3a'))).toEqual([
      {
        id: 'a-09be',
        parent: null,
        name: 'lead',
        depth: 1,
        sessionId: '6f1d2c3b-0a9e-4c4f-9d51-2b7e8a1c0f42',
        state: 'working',
        role: 'lead',
        startedAt: '2026-12-12T13:54:00.000Z',
        endedAt: null,
        lastProgressAt: '2026-12-12T14:30:00.000Z',
        spendUsd: 0.9,
        link: 'http://127.0.0.1:3000/missions/m-7f3a/agents/a-09be',
      },
    ]);
  });

  it('keeps a tree whose parents make a loop as it is: placing it safely is for whoever draws it', () => {
    const loop = [
      { ...AGENT, id: 'a-1', parent: 'a-2', depth: 2 },
      { ...AGENT, id: 'a-2', parent: 'a-1', depth: 3 },
      { ...AGENT, id: 'a-3', parent: 'a-3', depth: 2 },
      { ...AGENT, id: 'a-4', parent: 'a-missing', depth: 2 },
    ];
    const agents = valueOf(parseTree(envelope('agents', loop), BASE, 'm-7f3a'));
    expect(agents.map((agent) => [agent.id, agent.parent])).toEqual([
      ['a-1', 'a-2'],
      ['a-2', 'a-1'],
      ['a-3', 'a-3'],
      ['a-4', 'a-missing'],
    ]);
  });

  it('keeps depths from 1 to 10, unknown states as unknown, and a fixed link for an agent without one', () => {
    const odd = [
      { ...AGENT, id: 'a-1', depth: 0, state: 'daydreaming', link: undefined },
      { ...AGENT, id: 'a-2', depth: 99, state: 'stuck', role: 'Boss', sessionId: 'no/slashes' },
      { ...AGENT, id: 'a-3', depth: 2.5, parent: 'a 1', name: '' },
      { ...AGENT, id: 'a-4', depth: undefined, state: 'approval' },
    ];
    expect(
      valueOf(parseTree(envelope('agents', odd), BASE, 'm-7f3a')).map((agent) => [
        agent.id,
        agent.depth,
        agent.state,
        agent.role,
        agent.sessionId,
        agent.parent,
        agent.name,
        agent.link,
      ]),
    ).toEqual([
      [
        'a-1',
        1,
        'unknown',
        'lead',
        AGENT.sessionId,
        null,
        'lead',
        `${BASE}/missions/m-7f3a/agents/a-1`,
      ],
      ['a-2', 10, 'stuck', null, null, null, 'lead', `${BASE}/missions/m-7f3a/agents/a-09be`],
      [
        'a-3',
        1,
        'working',
        'lead',
        AGENT.sessionId,
        null,
        'a-3',
        `${BASE}/missions/m-7f3a/agents/a-09be`,
      ],
      [
        'a-4',
        1,
        'approval',
        'lead',
        AGENT.sessionId,
        null,
        'lead',
        `${BASE}/missions/m-7f3a/agents/a-09be`,
      ],
    ]);
  });

  it('keeps at most 200 agents, and skips those that are not right', () => {
    const many = Array.from({ length: 205 }, (_, index) => ({
      ...AGENT,
      id: `a-${String(index)}`,
    }));
    const parsed = parseTree(envelope('agents', [{ ...AGENT, id: '' }, ...many]), BASE, 'm-7f3a');
    expect(valueOf(parsed)).toHaveLength(LIMITS.agents - 1);
    expect(parsed.kind === 'ok' && parsed.skipped).toBe(7);
  });

  it('keeps the first of two agents with one id', () => {
    const parsed = parseTree(
      envelope('agents', [AGENT, { ...AGENT, name: 'again', parent: 'a-09be' }]),
      BASE,
      'm-7f3a',
    );
    expect(parsed.kind === 'ok' && parsed.skipped).toBe(1);
    expect(valueOf(parsed).map((agent) => agent.name)).toEqual(['lead']);
  });

  it('is not understood for a mission id that is not one, which would go into a link', () => {
    for (const missionId of ['../x', 'm-1?x=1', '', 'm 1']) {
      expect(parseTree(envelope('agents', [AGENT]), BASE, missionId), missionId).toEqual({
        kind: 'unexpected',
      });
      expect(toTreeAgent(AGENT, BASE, missionId), missionId).toBeNull();
    }
  });
});

describe('parseMeta', () => {
  const META = {
    name: 'coppicer',
    contract: 1,
    generatedAt: GENERATED,
    onHold: false,
    killSwitch: true,
    budgets: {
      spendUsd: { used: 4.2, limit: 25, estimated: true },
      liveAgents: { used: 10, limit: 16 },
      depth: { used: 3, limit: 4 },
      constructor: { used: 1, limit: 2 },
    },
    usage: [
      { name: 'Claude plan', usedShare: 0.62, resetsAt: '2026-12-12T16:00:00Z' },
      { source: 'Codex\u202e plan', share: 0.1 },
      { name: 'No share' },
      'not a source',
    ],
    waiting: 5,
  };

  it('reads what Coppicer says of itself', () => {
    expect(parseMeta(META)).toEqual({
      kind: 'ok',
      value: {
        contract: 1,
        onHold: false,
        killed: true,
        budgets: [
          { name: 'spendUsd', used: 4.2, limit: 25, estimated: true },
          { name: 'liveAgents', used: 10, limit: 16, estimated: false },
        ],
        usage: [
          { name: 'Claude plan', usedShare: 0.62, resetsAt: '2026-12-12T16:00:00.000Z' },
          { name: 'Codex plan', usedShare: 0.1, resetsAt: null },
        ],
        waiting: 5,
      },
      generatedAt: '2026-12-12T14:32:10.000Z',
      skipped: 2,
    });
  });

  it('takes the other likely names of its fields, and does without the ones it lacks', () => {
    expect(
      parseMeta({ name: 'coppicer', contract: 1, held: true, killed: true, attention: 3 }),
    ).toEqual({
      kind: 'ok',
      value: { contract: 1, onHold: true, killed: true, budgets: [], usage: [], waiting: 3 },
      generatedAt: null,
      skipped: 0,
    });
    expect(
      parseMeta({ name: 'coppicer', contract: 1, onHold: 'yes', usage: 'lots' }),
    ).toMatchObject({
      kind: 'ok',
      value: { onHold: false, killed: false, usage: [], waiting: null },
    });
  });

  it('keeps at most 20 usage sources', () => {
    const usage = Array.from({ length: 25 }, (_, index) => ({
      name: `plan ${String(index)}`,
      share: 0.5,
    }));
    const parsed = parseMeta({ name: 'coppicer', contract: 1, usage });
    expect(parsed.kind === 'ok' && parsed.value.usage).toHaveLength(LIMITS.usage);
  });

  it('is not understood from anything that does not say it is Coppicer', () => {
    for (const body of [
      null,
      [],
      { contract: 1 },
      { name: 'repo-pulse', contract: 1 },
      { name: 'Coppicer', contract: 1 },
      { name: 'coppicer' },
      { name: 'coppicer', contract: '1' },
      // The name it had before it was renamed.
      { name: 'conductor', contract: 1 },
      { name: 'grafana', contract: 2 },
    ]) {
      expect(parseMeta(body), JSON.stringify(body)).toEqual({ kind: 'unexpected' });
    }
  });

  it('says which contract it speaks when it is another one', () => {
    expect(parseMeta({ name: 'coppicer', contract: 2 })).toEqual({
      kind: 'mismatch',
      contract: 2,
    });
  });
});
