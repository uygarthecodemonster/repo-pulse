import { describe, expect, it } from 'vitest';
import type { AgentSession, SessionMission, TreeAgent } from '@repo-pulse/shared';
import { saveSession } from '../claude/session-store.js';
import { emptyTally } from '../claude/tally.js';
import {
  attentionItem,
  CONDUCTOR_URL,
  mission,
  seedConductor,
  treeAgent,
} from '../conductor/conductor.test-support.js';
import { takeMarks, type SessionMark } from '../conductor/marks.js';
import { writeStoredMeta } from '../conductor/status.js';
import { saveTree, type StoredTree } from '../conductor/store.js';
import { configView, writeConfigView } from '../config/view.js';
import { defaultConfig } from '../config/schema.js';
import { openDatabase } from '../db/open.js';
import { agent, NOW } from './data.test-support.js';
import { loadAgents } from './load-agents.js';
import { buildMissionNeeds } from './mission-needs.js';
import {
  buildSwarms,
  MAX_SWARMS,
  TEAM_SESSIONS_MAX,
  treeOrder,
  type SwarmsConductor,
  type SwarmsInput,
} from './swarms.js';

/*
 * Every team, mission, agent and session here is invented. The moment is
 * Monday 9 March 2026, 10:00 UTC.
 */

const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();
const READ = NOW.toISOString();

function conductor(changes: Partial<SwarmsConductor> = {}): SwarmsConductor {
  return {
    url: CONDUCTOR_URL,
    live: true,
    missions: [],
    trees: new Map(),
    attention: [],
    readAt: READ,
    ...changes,
  };
}

function trees(...list: StoredTree[]): Map<string, StoredTree> {
  return new Map(list.map((tree) => [tree.mission, tree]));
}

const tree = (agents: TreeAgent[], changes: Partial<StoredTree> = {}, id = 'm-1'): StoredTree => ({
  mission: id,
  source: 'conductor',
  agents,
  readAt: READ,
  ...changes,
});

/** An agent of mission `m-1` in a state, started `startedAt` minutes ago. */
function member(
  id: string,
  parent: string | null,
  state: TreeAgent['state'] = 'working',
  started: number | null = null,
): TreeAgent {
  return {
    ...treeAgent(id, parent),
    state,
    startedAt: started === null ? null : minutesAgo(started),
  };
}

function build(changes: Partial<SwarmsInput> = {}) {
  return buildSwarms({
    enabled: true,
    sessions: [],
    marks: new Map(),
    claiming: new Set(),
    conductor: conductor(),
    now: NOW,
    timeZone: 'UTC',
    ...changes,
  });
}

/** A session of one of Conductor's teams. */
function teamSession(
  id: string,
  marks: Partial<SessionMission> = {},
  changes: Partial<AgentSession> = {},
): AgentSession {
  return agent({
    id,
    resume: `claude --resume ${id}`,
    mission: { id: 'm-1', agent: null, parent: null, name: null, depth: null, ...marks },
    ...changes,
  });
}

/** The marks of a session of mission `m-2`. */
const mission2: SessionMission = { id: 'm-2', agent: null, parent: null, name: null, depth: null };

function mark(session: string, changes: Partial<SessionMark> = {}): SessionMark {
  return {
    session,
    source: 'hook',
    mission: 'm-1',
    agent: null,
    parent: null,
    depth: null,
    name: null,
    project: null,
    slug: null,
    at: minutesAgo(5),
    ...changes,
  };
}

const node = (id: string, parent: string | null, started: number | null = null, name = id) => ({
  id,
  parent,
  name,
  startedAt: started === null ? null : minutesAgo(started),
});
const placed = (nodes: ReturnType<typeof node>[]) =>
  treeOrder(nodes).map((entry) => [entry.node.id, entry.parent, entry.depth]);
const words = (agents: readonly { name: string; state: string; word: string }[]) =>
  Object.fromEntries(agents.map((entry) => [entry.name, `${entry.state}: ${entry.word}`]));

describe('treeOrder', () => {
  it('draws each agent under its parent, the ones started earlier first, then by name', () => {
    expect(
      placed([
        node('w-late', 'spec-a', 5),
        node('spec-b', 'lead', 20),
        node('lead', null, 60),
        node('spec-a', 'lead', 30),
        node('w-early', 'spec-a', 10),
        node('w-unstarted', 'spec-a'),
        node('w-alpha', 'spec-a', 5),
      ]),
    ).toEqual([
      ['lead', null, 1],
      ['spec-a', 'lead', 2],
      ['w-early', 'spec-a', 3],
      ['w-alpha', 'spec-a', 3],
      ['w-late', 'spec-a', 3],
      ['w-unstarted', 'spec-a', 3],
      ['spec-b', 'lead', 2],
    ]);
  });

  it('ends a loop, and draws at the top what has no parent in the team', () => {
    expect(
      placed([
        node('a', 'b'),
        node('b', 'a'),
        node('c', 'a'),
        node('d', 'not-in-the-team'),
        node('e', 'e'),
      ]),
    ).toEqual([
      ['d', null, 1],
      ['e', null, 1],
      ['a', null, 1],
      ['b', 'a', 2],
      ['c', 'a', 2],
    ]);
  });

  it('keeps the first of two agents with one id, at most 200 agents, and 10 levels', () => {
    expect(
      treeOrder([node('x', null, null, 'first'), node('x', null, null, 'second')]).map(
        (entry) => entry.node.name,
      ),
    ).toEqual(['first']);
    const chain = Array.from({ length: 205 }, (_, index) =>
      node(`n${String(index)}`, index === 0 ? null : `n${String(index - 1)}`),
    );
    const order = treeOrder(chain);
    expect(order).toHaveLength(200);
    expect(order.at(-1)).toMatchObject({ parent: 'n198', depth: 10 });
    expect(order.map((entry) => entry.depth).slice(0, 11)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 10,
    ]);
  });
});

describe('buildSwarms', () => {
  it('shows a team as Conductor’s tree, with what each agent does in a word', () => {
    const states = [
      'queued',
      'approval',
      'stuck',
      'review',
      'capped',
      'failed',
      'blocked',
      'waiting',
      'held',
      'done',
      'stopped',
      'unknown',
    ] as const;
    const agents = [
      member('lead', null, 'working', 60),
      ...states.map((state) => ({ ...member(state, 'lead', state, 30), name: `is-${state}` })),
    ];
    const running = mission('m-1', READ, {
      name: 'Payments retry',
      progress: { agentsDone: 3, agentsTotal: 7, stepsDone: 0, stepsTotal: 0 },
      needsOperator: 2,
    });
    const [swarm] = build({
      conductor: conductor({ missions: [running], trees: trees(tree(agents)) }),
      claiming: new Set(['m-1']),
    });
    expect(swarm).toMatchObject({
      id: 'm-1',
      repo: 'tidewater/harbor-api',
      name: 'Payments retry',
      state: 'running',
      stalled: false,
      progress: { agentsDone: 3, agentsTotal: 7 },
      needsOperator: 2,
      waiting: null,
      link: `${CONDUCTOR_URL}/missions/m-1`,
      source: 'conductor',
      readAt: READ,
      live: true,
      claimed: true,
      sessions: [],
    });
    expect(words(swarm?.agents ?? [])).toEqual({
      lead: 'working: Working',
      'is-queued': 'idle: Queued',
      'is-approval': 'idle: Waiting on its team',
      'is-stuck': 'idle: Waiting on its team',
      'is-review': 'idle: Waiting on its team',
      'is-capped': 'idle: Paused',
      'is-failed': 'idle: Failed',
      'is-blocked': 'idle: Waiting on its team',
      'is-waiting': 'idle: Waiting on its team',
      'is-held': 'idle: Paused',
      'is-done': 'done: Done',
      'is-stopped': 'done: Stopped',
      'is-unknown': 'unknown: Unknown',
    });
    expect(swarm?.agents[1]).toMatchObject({ parent: 'lead', depth: 2 });
  });

  it('says which agent waits for the user from the attention list alone, while it is live', () => {
    const agents = [
      member('lead', null, 'working', 60),
      member('spec', 'lead', 'approval', 50),
      member('worker', 'spec', 'approval', 40),
      member('broken', 'lead', 'failed', 30),
      member('fallen', 'lead', 'failed', 20),
      member('checker', 'lead', 'review', 10),
    ];
    const attention = [
      attentionItem('i-1', minutesAgo(9), { agent: 'worker', askedBy: 'lead' }),
      attentionItem('i-2', minutesAgo(4), { kind: 'question', agent: 'ghost', askedBy: 'spec' }),
      attentionItem('i-3', minutesAgo(3), { kind: 'failed', agent: 'broken' }),
      // A review is the user's turn as much as an approval, though no card asks for it.
      attentionItem('i-5', minutesAgo(3), { kind: 'review', agent: 'checker' }),
      // Past its time: Conductor has denied it already.
      attentionItem('i-4', minutesAgo(2), { agent: 'lead', expiresAt: minutesAgo(1) }),
    ];
    const input = {
      missions: [mission('m-1', READ, { name: 'Payments retry' })],
      trees: trees(tree(agents)),
      attention,
    };
    const [live] = build({ conductor: conductor(input) });
    expect(words(live?.agents ?? [])).toEqual({
      lead: 'working: Working',
      spec: 'waiting: Waiting for you',
      worker: 'waiting: Waiting for you',
      broken: 'failed: Failed',
      fallen: 'idle: Failed',
      checker: 'waiting: Waiting for you',
    });
    expect(live?.waiting).toEqual({
      count: 2,
      link: `${CONDUCTOR_URL}/attention/i-1`,
      title: '1 approval and 1 question waiting in Payments retry',
      // The newest ask's time, as the need on the overview has it.
      since: minutesAgo(4),
      expiresAt: null,
    });
    // It asks something, so that is what it waits with: its review comes after, as on the overview.
    expect(live?.turn).toBeNull();

    // Read ten minutes ago, the approvals may long be answered: nobody is said to wait.
    const [stale] = build({ conductor: conductor({ ...input, live: false }) });
    expect(stale).toMatchObject({ waiting: null, turn: null, live: false });
    expect(words(stale?.agents ?? [])).toMatchObject({
      // At work when it was read, it may have stopped since: it is not drawn at work.
      lead: 'idle: Working',
      spec: 'idle: Waiting on its team',
      worker: 'idle: Waiting on its team',
      broken: 'idle: Failed',
    });
  });

  it('dates what a team asks by the newest ask, and says when Conductor denies the first one', () => {
    const [team] = build({
      conductor: conductor({
        missions: [mission('m-1', READ, { name: 'Payments retry' })],
        attention: [
          attentionItem('i-1', minutesAgo(6), { expiresAt: minutesAgo(-20) }),
          attentionItem('i-2', minutesAgo(3), { expiresAt: minutesAgo(-14) }),
          attentionItem('i-3', minutesAgo(5), { kind: 'question' }),
        ],
      }),
    });
    expect(team?.waiting).toEqual({
      count: 3,
      // Answered oldest first, so the link stays the oldest one's.
      link: `${CONDUCTOR_URL}/attention/i-1`,
      title: '2 approvals and 1 question waiting in Payments retry',
      since: minutesAgo(3),
      expiresAt: minutesAgo(-14),
    });
  });

  it('has a team ready to review or held at its budget wait for the user, as its need does', () => {
    const docs = mission('m-1', READ, {
      name: 'Docs pass',
      state: 'review',
      startedAt: minutesAgo(60),
    });
    const held = mission('m-2', READ, {
      name: 'Fixture cleanup',
      state: 'capped',
      startedAt: minutesAgo(50),
      budgets: { ...docs.budgets, spendUsd: { used: 10, limit: 10 } },
    });
    const search = mission('m-3', READ, { name: 'Search index', startedAt: minutesAgo(1) });
    const lead = (id: string, state: TreeAgent['state']) =>
      tree([member('lead', null, state, 30)], {}, id);
    const input = {
      missions: [docs, held, search],
      trees: trees(lead('m-1', 'review'), lead('m-2', 'capped'), lead('m-3', 'working')),
      attention: [
        attentionItem('rv-1', minutesAgo(20), { kind: 'review', askedBy: 'lead' }),
        attentionItem('cp-1', minutesAgo(11), { kind: 'capped', mission: 'm-2', askedBy: 'lead' }),
      ],
    };
    const swarms = build({ conductor: conductor(input) });
    // Both wait for the user, so they come before a team that started after them.
    expect(swarms.map((swarm) => [swarm.name, words(swarm.agents)['lead']])).toEqual([
      ['Fixture cleanup', 'waiting: Waiting for you'],
      ['Docs pass', 'waiting: Waiting for you'],
      ['Search index', 'working: Working'],
    ]);
    const needs = buildMissionNeeds({
      missions: input.missions,
      attention: input.attention,
      conductorUrl: CONDUCTOR_URL,
      live: true,
      held: false,
      readAt: READ,
      now: NOW,
      timeZone: 'UTC',
    });
    expect(swarms.map((swarm) => swarm.turn)).toEqual([
      needs.find((need) => need.id === 'mission-capped:m-2'),
      needs.find((need) => need.id === 'mission-review:m-1'),
      null,
    ]);
    expect(swarms.map((swarm) => swarm.turn && [swarm.turn.title, swarm.turn.primary])).toEqual([
      [
        'Fixture cleanup is held at its budget',
        { label: 'Open mission', method: 'link', target: `${CONDUCTOR_URL}/missions/m-2` },
      ],
      [
        'Docs pass is ready to review',
        { label: 'Review result', method: 'link', target: `${CONDUCTOR_URL}/missions/m-1/result` },
      ],
      null,
    ]);
    expect(swarms.map((swarm) => swarm.waiting)).toEqual([null, null, null]);

    // Read ten minutes ago, the result may long be reviewed: nobody is said to wait.
    const stale = build({ conductor: conductor({ ...input, live: false }) });
    expect(stale.map((swarm) => swarm.turn)).toEqual([null, null, null]);
    // A failure waits for no answer: the team is not among the ones that wait.
    const [failed] = build({
      conductor: conductor({
        missions: [{ ...docs, state: 'failed', endedAt: minutesAgo(5) }],
        attention: [attentionItem('fl-1', minutesAgo(5), { kind: 'failed' })],
      }),
    });
    expect(failed?.turn).toBeNull();

    // A failure comes before its review, as on the overview: its lead, named by the review, does not wait.
    const [failedFirst] = build({
      conductor: conductor({
        missions: [docs],
        trees: trees(lead('m-1', 'review')),
        attention: [
          attentionItem('fl-1', minutesAgo(5), { kind: 'failed', agent: 'helper' }),
          ...input.attention.slice(0, 1),
        ],
      }),
    });
    expect(failedFirst).toMatchObject({ waiting: null, turn: null });
    expect(words(failedFirst?.agents ?? [])).toEqual({ lead: 'idle: Waiting on its team' });
  });

  it('takes a manifest older than what a hook said since as uncertain', () => {
    const manifest = tree([member('lead', null, 'working'), member('helper', 'lead', 'done')], {
      source: 'manifest',
      readAt: minutesAgo(10),
    });
    const input = { conductor: conductor({ live: false, trees: trees(manifest) }) };
    const heard = (at: number, source: SessionMark['source'] = 'hook') =>
      new Map([['s-1', mark('s-1', { at: minutesAgo(at), source })]]);

    const [uncertain] = build({ ...input, marks: heard(5) });
    expect(uncertain).toMatchObject({
      name: 'Mission m-1',
      state: null,
      source: 'manifest',
      readAt: minutesAgo(10),
      live: false,
      link: `${CONDUCTOR_URL}/missions/m-1`,
    });
    expect(words(uncertain?.agents ?? [])).toEqual({
      lead: 'unknown: Unknown',
      helper: 'unknown: Unknown',
    });
    // Written after the hook last spoke, or with only a worktree's path to go by, it is believed,
    // as what was last known: nothing in it is drawn at work.
    for (const marks of [heard(15), heard(5, 'folder')]) {
      expect(words(build({ ...input, marks })[0]?.agents ?? [])).toEqual({
        lead: 'idle: Working',
        helper: 'done: Done',
      });
    }
  });

  it('shows a team for each mission under way, ended in the last day, or seen lately', () => {
    const at = (minutes: number) => ({ startedAt: minutesAgo(minutes) });
    const missions = [
      mission('m-run', READ, at(30)),
      mission('m-held', READ, { ...at(20), state: 'held' }),
      mission('m-gone', READ, { ...at(10), gone: true }),
      mission('m-today', READ, { ...at(600), state: 'completed', endedAt: minutesAgo(60) }),
      mission('m-old', READ, { ...at(4000), state: 'failed', endedAt: minutesAgo(3000) }),
      mission('m-gone-seen', READ, { ...at(40), gone: true }),
      mission('m-seen-long-ago', READ, {
        ...at(9000),
        state: 'stopped',
        endedAt: minutesAgo(8000),
      }),
    ];
    const marks = new Map([
      ['s-1', mark('s-1', { mission: 'm-gone-seen', at: minutesAgo(60) })],
      ['s-2', mark('s-2', { mission: 'm-seen-long-ago', at: minutesAgo(8 * 24 * 60) })],
    ]);
    const swarms = build({ conductor: conductor({ missions }), marks });
    expect(swarms.map((swarm) => [swarm.id, swarm.state, swarm.live])).toEqual([
      ['m-held', 'held', true],
      ['m-run', 'running', true],
      // Conductor no longer lists it: it may be in any state now.
      ['m-gone-seen', 'unknown', false],
      ['m-today', 'completed', true],
    ]);
  });

  it('makes a team Conductor never described from its sessions’ marks', () => {
    const sessions = [
      teamSession(
        'lead-session',
        { agent: 'a-1', name: 'lead', depth: 1 },
        { state: 'working', startedAt: minutesAgo(60), lastAt: minutesAgo(1) },
      ),
      teamSession(
        'worker-session',
        { agent: 'a-2', parent: 'a-1', name: 'worker', depth: 2 },
        { state: 'waiting', startedAt: minutesAgo(30), lastAt: minutesAgo(3) },
      ),
      // The same agent before it was resumed: the session that waits speaks for it.
      teamSession(
        'worker-before',
        { agent: 'a-2', parent: 'a-1', name: 'worker', depth: 2 },
        { state: 'done', startedAt: minutesAgo(90), lastAt: minutesAgo(80) },
      ),
      // Only a worktree's path said its team.
      teamSession(
        'helper-session',
        { name: 'helper' },
        { state: 'done', startedAt: minutesAgo(50), lastAt: minutesAgo(20) },
      ),
      teamSession('nameless', {}, { state: 'failed', startedAt: minutesAgo(45) }),
    ];
    const [off] = build({ conductor: null, sessions });
    expect(off).toMatchObject({
      id: 'm-1',
      repo: 'rowan-vale/atlas-cli',
      name: 'Mission m-1',
      state: null,
      budgets: null,
      waiting: null,
      link: null,
      source: 'sessions',
      readAt: NOW.toISOString(),
      live: false,
      claimed: false,
    });
    expect(off?.sessions.map((session) => session.id)).toEqual([
      'worker-session',
      'lead-session',
      'nameless',
      'helper-session',
      'worker-before',
    ]);
    expect(
      off?.agents.map((entry) => [entry.id, entry.parent, entry.depth, entry.word, entry.session]),
    ).toEqual([
      ['a-1', null, 1, 'Working', 'lead-session'],
      ['a-2', 'a-1', 2, 'Waiting for you', 'worker-session'],
      ['session-helper-session', null, 1, 'Done', 'helper-session'],
      ['session-nameless', null, 1, 'Failed', 'nameless'],
    ]);
    expect(off?.agents.map((entry) => entry.name)).toEqual([
      'lead',
      'worker',
      'helper',
      'Unnamed agent',
    ]);
    expect(off?.agents.find((entry) => entry.name === 'helper')).toMatchObject({
      startedAt: minutesAgo(50),
      endedAt: minutesAgo(20),
      link: null,
    });

    // With Conductor on, each agent and the team link to their pages: an agent no mark gave an
    // id to, to its mission's. While the team speaks for its sessions, one that waits or failed
    // is the team's business.
    const [claimed] = build({ sessions, claiming: new Set(['m-1']) });
    expect(claimed).toMatchObject({ claimed: true, link: `${CONDUCTOR_URL}/missions/m-1` });
    expect(
      claimed?.agents.map((entry) => [entry.state, entry.word, entry.link, entry.linkTo]),
    ).toEqual([
      ['working', 'Working', `${CONDUCTOR_URL}/missions/m-1/agents/a-1`, 'agent'],
      ['idle', 'Waiting on its team', `${CONDUCTOR_URL}/missions/m-1/agents/a-2`, 'agent'],
      ['done', 'Done', `${CONDUCTOR_URL}/missions/m-1`, 'mission'],
      ['idle', 'Failed', `${CONDUCTOR_URL}/missions/m-1`, 'mission'],
    ]);
  });

  it('links an agent no mark gave an id to, to the page Conductor gave its mission', () => {
    const sessions = [teamSession('helper-session', { name: 'helper' }, { state: 'working' })];
    const [known] = build({
      sessions,
      conductor: conductor({
        live: false,
        missions: [mission('m-1', READ, { link: `${CONDUCTOR_URL}/missions/m-1?tab=team` })],
      }),
    });
    expect(known?.link).toBe(`${CONDUCTOR_URL}/missions/m-1?tab=team`);
    expect(known?.agents.map((entry) => [entry.name, entry.link, entry.linkTo])).toEqual([
      ['helper', `${CONDUCTOR_URL}/missions/m-1?tab=team`, 'mission'],
    ]);
    // A mission the cache does not hold has its fixed page.
    const [unknown] = build({ sessions, conductor: conductor({ live: false, missions: [] }) });
    expect(unknown?.link).toBe(`${CONDUCTOR_URL}/missions/m-1`);
    expect(unknown?.agents.map((entry) => [entry.link, entry.linkTo])).toEqual([
      [`${CONDUCTOR_URL}/missions/m-1`, 'mission'],
    ]);
    // With no Conductor configured, nothing can be linked.
    const [off] = build({ sessions, conductor: null });
    expect(off?.agents.map((entry) => [entry.link, entry.linkTo])).toEqual([[null, 'agent']]);
  });

  it('links an agent of Conductor’s tree to its session, by Conductor’s word or by the marks', () => {
    const sessions = [
      teamSession('worker-before', { agent: 'worker' }, { state: 'done', lastAt: minutesAgo(30) }),
      teamSession('by-marks', { agent: 'worker' }),
      teamSession('stray', { agent: 'not-in-the-tree' }),
    ];
    const agents = [
      { ...member('lead', null), sessionId: 'by-conductor' },
      member('worker', 'lead'),
      member('quiet', 'lead'),
    ];
    const [swarm] = build({
      sessions,
      conductor: conductor({ missions: [mission('m-1', READ)], trees: trees(tree(agents)) }),
    });
    expect(swarm?.agents.map((entry) => [entry.id, entry.session])).toEqual([
      ['lead', 'by-conductor'],
      ['quiet', null],
      ['worker', 'by-marks'],
    ]);
    expect(swarm?.sessions).toHaveLength(3);
  });

  it('shows no session while Claude Code’s sessions are not read, nor a team made of them alone', () => {
    const sessions = [
      teamSession('in-a-team', { agent: 'lead' }),
      teamSession('alone', { agent: 'x' }, { mission: { ...mission2, agent: 'x' } }),
    ];
    const input = {
      sessions,
      conductor: conductor({
        missions: [mission('m-1', READ)],
        trees: trees(tree([member('lead', null)])),
      }),
    };
    expect(build(input).map((swarm) => swarm.id)).toEqual(['m-1', 'm-2']);
    const swarms = build({ ...input, enabled: false });
    expect(swarms.map((swarm) => [swarm.id, swarm.sessions])).toEqual([['m-1', []]]);
    expect(swarms[0]?.agents.map((entry) => entry.session)).toEqual([null]);
  });

  it('lists the teams that wait for the user first, and at most a few', () => {
    const missions = Array.from({ length: MAX_SWARMS + 5 }, (_, index) =>
      mission(`m-${String(index)}`, READ, { startedAt: minutesAgo(index) }),
    );
    const swarms = build({
      conductor: conductor({
        missions,
        attention: [attentionItem('i-1', minutesAgo(1), { mission: 'm-24' })],
      }),
    });
    expect(swarms).toHaveLength(MAX_SWARMS);
    expect(swarms.slice(0, 3).map((swarm) => swarm.id)).toEqual(['m-24', 'm-0', 'm-1']);
  });

  it('never cuts a team whose session waits through no one else', () => {
    const missions = Array.from({ length: MAX_SWARMS + 5 }, (_, index) =>
      mission(`m-${String(index)}`, READ, { startedAt: minutesAgo(index) }),
    );
    const asking = teamSession(
      'asking',
      { agent: 'x' },
      { state: 'waiting', startedAt: minutesAgo(5000), mission: { ...mission2, agent: 'x' } },
    );
    const swarms = build({ sessions: [asking], conductor: conductor({ missions }) });
    expect(swarms).toHaveLength(MAX_SWARMS);
    expect(swarms[0]).toMatchObject({ id: 'm-2', claimed: false, sessions: [{ id: 'asking' }] });
  });

  it('says a team is Conductor’s when it knows the mission, even with agents known by their sessions', () => {
    const sessions = [teamSession('lead-session', { agent: 'lead', name: 'lead' })];
    const [swarm] = build({
      sessions,
      conductor: conductor({ missions: [mission('m-1', minutesAgo(1))] }),
    });
    expect(swarm).toMatchObject({ source: 'conductor', readAt: minutesAgo(1), live: true });
    expect(swarm?.agents.map((entry) => [entry.name, entry.word])).toEqual([['lead', 'Working']]);
  });

  it('gives an agent known by a session that stopped without a word the time it was last heard of', () => {
    const sessions = [
      teamSession('lost', { name: 'lost' }, { state: 'unknown', lastAt: minutesAgo(700) }),
    ];
    const [swarm] = build({ sessions, conductor: null });
    expect(swarm?.agents[0]).toMatchObject({ state: 'unknown', endedAt: minutesAgo(700) });
  });

  it('lists at most a few sessions with each team', () => {
    const sessions = Array.from({ length: TEAM_SESSIONS_MAX + 3 }, (_, index) =>
      teamSession(`s-${String(index)}`, { agent: `a-${String(index)}` }),
    );
    const [swarm] = build({ sessions, conductor: null });
    expect(swarm?.sessions).toHaveLength(TEAM_SESSIONS_MAX);
  });
});

describe('loadAgents with Conductor', () => {
  function cache() {
    const db = openDatabase(':memory:');
    saveSession(db, {
      file: '/claude/projects/x/s-lead.jsonl',
      id: 's-lead',
      size: 1,
      modifiedMs: 1,
      readTo: 1,
      withTitles: false,
      tally: {
        ...emptyTally(),
        cwd: '/work/harbor-api',
        startedAt: minutesAgo(30),
        lastAt: minutesAgo(1),
        last: 'tool-use',
        spans: [{ from: minutesAgo(30), to: minutesAgo(1), cwd: '/work/harbor-api' }],
      },
    });
    const marks = { contract: 1, agent: 'lead', parent: null, depth: 1, name: 'lead' };
    takeMarks(
      db,
      {
        event: 'active',
        session: 's-lead',
        cwd: null,
        conductor: { ...marks, mission: 'm-1', project: 'tidewater/harbor-api' },
      },
      '',
      new Date(minutesAgo(1)),
    );
    return db;
  }

  it('says nothing of Conductor while it is off, and shows a team of sessions all the same', () => {
    const agents = loadAgents(cache(), NOW, 'UTC');
    expect(agents.conductor).toBeNull();
    expect(agents.sessions).toEqual([]);
    expect(agents.swarms).toMatchObject([
      { id: 'm-1', source: 'sessions', link: null, sessions: [{ id: 's-lead' }] },
    ]);
  });

  it('uses nothing in the cache until the Conductor at the configured address was read', () => {
    const db = cache();
    const config = defaultConfig();
    config.conductor.url = CONDUCTOR_URL;
    writeConfigView(db, configView(config), NOW);
    saveTree(db, { mission: 'm-1', source: 'conductor', agents: [], readAt: READ });
    const agents = loadAgents(db, NOW, 'UTC');
    expect(agents.conductor).toMatchObject({ state: 'connecting', live: false, budgets: [] });
    expect(agents.swarms).toMatchObject([{ id: 'm-1', source: 'sessions' }]);
  });

  it('shows what Conductor said of its teams and of itself', () => {
    const db = cache();
    seedConductor(db, {
      readAt: READ,
      onHold: true,
      missions: [
        mission('m-1', READ, { name: 'Payments retry' }),
        mission('m-ended', READ, { state: 'completed', endedAt: minutesAgo(30) }),
        mission('m-long-ago', READ, {
          state: 'completed',
          startedAt: minutesAgo(5000),
          endedAt: minutesAgo(4000),
        }),
      ],
      trees: { 'm-1': [treeAgent('lead'), treeAgent('helper', 'lead')] },
      attention: [attentionItem('i-1', minutesAgo(2), { agent: 'helper' })],
    });
    const budgets = [{ name: 'spendUsd' as const, used: 4.2, limit: 25, estimated: true }];
    const usage = [{ name: 'Claude plan', usedShare: 0.62, resetsAt: minutesAgo(-60) }];
    writeStoredMeta(db, { budgets, usage, waiting: 1 }, NOW);

    const agents = loadAgents(db, NOW, 'UTC');
    expect(agents.conductor).toEqual({
      state: 'connected',
      readAt: READ,
      live: true,
      onHold: true,
      killed: false,
      budgets,
      usage,
      // What is Conductor's own, its budgets and its hold, is on its front page.
      link: `${CONDUCTOR_URL}/`,
    });
    expect(agents.swarms.map((swarm) => [swarm.id, swarm.source, swarm.claimed])).toEqual([
      ['m-1', 'conductor', true],
      ['m-ended', 'conductor', false],
    ]);
    expect(agents.swarms[0]).toMatchObject({
      name: 'Payments retry',
      waiting: { count: 1, title: 'Approval waiting in Payments retry' },
      sessions: [{ id: 's-lead' }],
    });
    expect(
      agents.swarms[0]?.agents.map((entry) => [entry.name, entry.word, entry.session]),
    ).toEqual([
      ['lead', 'Working', 's-lead'],
      ['helper', 'Waiting for you', null],
    ]);
  });
});
