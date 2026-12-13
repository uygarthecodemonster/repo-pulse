import {
  CONDUCTOR_DEPTH_MAX,
  OPEN_MISSION_STATES,
  sessionOrder,
  type AgentSession,
  type AgentState,
  type AttentionItem,
  type IsoDateTime,
  type NeedItem,
  type NeedKind,
  type Swarm,
  type SwarmAgent,
  type SwarmAgentLink,
  type SwarmAgentState,
  type SwarmSource,
  type TreeAgent,
  type TreeAgentState,
} from '@repo-pulse/shared';
import { linkOr, PAGES } from '../conductor/links.js';
import type { SessionMark } from '../conductor/marks.js';
import { LIMITS } from '../conductor/schemas.js';
import type { StoredMission, StoredTree } from '../conductor/store.js';
import { MAX_SESSIONS, RECENT_DAYS } from './agent-sessions.js';
import { stillWaiting } from './conductor.js';
import { ASKS, attentionNeed, waitingTitle } from './mission-needs.js';

/*
 * Conductor's teams as the Agents view draws them: one per mission, with
 * its agents as a tree. The tree is Conductor's when it was read, else the
 * one in the manifest Conductor leaves on disk, else what the marks of the
 * team's sessions say (contract §4.4). Every name here is Conductor's or a
 * mark's, cleaned on the way in, and none of it is acted on.
 */

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;

/** The most teams shown, the ones that wait for the user and the ones under way first. */
export const MAX_SWARMS = 20;
/** The most sessions listed with one team. */
export const TEAM_SESSIONS_MAX = MAX_SESSIONS;
/** A team that ended is still shown this long after, so the user sees how it ended. */
export const ENDED_SHOWN_MS = 24 * HOUR;
/** A team whose sessions were seen this many days back is shown, whatever Conductor says. */
export const MARKED_SHOWN_DAYS = RECENT_DAYS;

/** What Conductor said, as the cache holds it, for the teams. */
export interface SwarmsConductor {
  /** The configured address of Conductor. */
  url: string;
  /** Whether what it said is how things are now. Only then does it say what waits for the user. */
  live: boolean;
  /** The missions to show a team of, and those the marks name, as {@link loadAgents} reads them. */
  missions: readonly StoredMission[];
  /** Their last known trees, by mission. */
  trees: ReadonlyMap<string, StoredTree>;
  /** What waits for the operator, as last read. */
  attention: readonly AttentionItem[];
  /** When it was last read well, for when a team's need says it was read. */
  readAt: IsoDateTime | null;
}

export interface SwarmsInput {
  /** Whether Claude Code's sessions are read. If not, no session is shown, and no team made of sessions alone. */
  enabled: boolean;
  /** The sessions marked as a team's, as the page shows them. */
  sessions: readonly AgentSession[];
  /** Conductor's marks, by session: the hook's say when a team's agents were last heard of. */
  marks: ReadonlyMap<string, SessionMark>;
  /** The missions whose teams speak for their sessions, as `loadClaimingMissions` gives them. */
  claiming: ReadonlySet<string>;
  /** What Conductor said, or null when the integration is off. */
  conductor: SwarmsConductor | null;
  now: Date;
  /** The user's time zone, for the times of day in a team's need. */
  timeZone: string;
}

/** What a node of a tree needs, to be put in its place. */
interface Node {
  id: string;
  parent: string | null;
  name: string;
  startedAt: IsoDateTime | null;
}

/** A node in its place: under the agent it is drawn under, at its level. */
export interface Placed<T extends Node> {
  node: T;
  parent: string | null;
  depth: number;
}

/** Earlier started first, one never started last, then by name. */
function byStart(a: Node, b: Node): number {
  if (a.startedAt !== b.startedAt) {
    if (a.startedAt === null) return 1;
    if (b.startedAt === null) return -1;
    return a.startedAt.localeCompare(b.startedAt);
  }
  return a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
}

/**
 * Puts the agents of a team in the order of the tree: each one followed by
 * the ones under it, those started earlier first. Its parent edges come
 * from Conductor, a file on disk or a hook any local program can call, so
 * none of them is trusted: every agent is visited once, so a loop ends; an
 * agent whose parent is not in the team, or whose chain of parents never
 * reaches the top, is drawn at the top; a team has at most as many agents
 * as Conductor's tree has (200) and a level of at most 10. Of two agents
 * with one id, the first is kept.
 */
export function treeOrder<T extends Node>(nodes: readonly T[]): Placed<T>[] {
  const byId = new Map<string, T>();
  for (const node of nodes) {
    if (byId.size >= LIMITS.agents) break;
    if (!byId.has(node.id)) byId.set(node.id, node);
  }
  const agents = [...byId.values()].sort(byStart);
  const children = new Map<string | null, T[]>();
  for (const node of agents) {
    const { parent } = node;
    const under = parent !== null && parent !== node.id && byId.has(parent) ? parent : null;
    const list = children.get(under);
    if (list === undefined) children.set(under, [node]);
    else list.push(node);
  }

  const placed: Placed<T>[] = [];
  const visited = new Set<string>();
  const walk = (top: T) => {
    const stack: Placed<T>[] = [{ node: top, parent: null, depth: 1 }];
    for (let next = stack.pop(); next !== undefined; next = stack.pop()) {
      if (visited.has(next.node.id)) continue;
      visited.add(next.node.id);
      placed.push({ ...next, depth: Math.min(next.depth, CONDUCTOR_DEPTH_MAX) });
      const under = children.get(next.node.id) ?? [];
      // The stack takes the last first, so the first child is pushed last.
      for (const child of [...under].reverse()) {
        if (!visited.has(child.id)) {
          stack.push({ node: child, parent: next.node.id, depth: next.depth + 1 });
        }
      }
    }
  };
  for (const top of children.get(null) ?? []) walk(top);
  // What is left is in a loop, or hangs from one: its chain never reaches the top.
  for (const node of agents) if (!visited.has(node.id)) walk(node);
  return placed;
}

const word = (state: SwarmAgentState, said: string) => ({ state, word: said });

/**
 * What each state of Conductor's says, before the attention list is
 * looked at. An agent takes its approvals and questions to its lead first
 * (contract §4.5), so none of these states is by itself the user's turn:
 * they are `idle`, drawn without colour.
 */
const TREE_WORDS: Record<TreeAgentState, { state: SwarmAgentState; word: string }> = {
  working: word('working', 'Working'),
  queued: word('idle', 'Queued'),
  approval: word('idle', 'Waiting on its team'),
  stuck: word('idle', 'Waiting on its team'),
  review: word('idle', 'Waiting on its team'),
  blocked: word('idle', 'Waiting on its team'),
  waiting: word('idle', 'Waiting on its team'),
  held: word('idle', 'Paused'),
  capped: word('idle', 'Paused'),
  failed: word('idle', 'Failed'),
  done: word('done', 'Done'),
  stopped: word('done', 'Stopped'),
  unknown: word('unknown', 'Unknown'),
};

/** What a session's own state says, for an agent known only by its session. */
const SESSION_WORDS: Record<AgentState, string> = {
  waiting: 'Waiting for you',
  working: 'Working',
  done: 'Done',
  failed: 'Failed',
  unknown: 'Unknown',
};

/** Who the attention list names, in a tree: for anything, and for something other than a failure. */
interface Named {
  any: ReadonlySet<string>;
  waits: ReadonlySet<string>;
}

/**
 * What an agent of Conductor's tree is doing, as the attention list and its
 * own state say together. One that failed, named by the list, is failed;
 * any other the list names waits for the user, whatever for: an approval,
 * a review or a budget, so long as its team is listed as waiting. A review
 * or a budget of a mission that failed and asks nothing is not: its need
 * is the failure, as the overview has it, which waits for no answer, and
 * the team is not among the ones that wait. Only what is
 * live moves: an agent at work when Conductor was last read may have
 * stopped since, so it is not drawn at work.
 */
function treeWords(
  agent: TreeAgent,
  named: Named,
  live: boolean,
): { state: SwarmAgentState; word: string } {
  if (agent.state === 'failed' && named.any.has(agent.id)) return word('failed', 'Failed');
  if (named.waits.has(agent.id)) return word('waiting', 'Waiting for you');
  if (agent.state === 'working' && !live) return word('idle', 'Working');
  return TREE_WORDS[agent.state];
}

/**
 * What an agent known only by its session is doing: what the session says.
 * One that waits while its team speaks for it waits on its team, as the
 * contract has its questions go to its lead.
 */
function sessionWords(
  session: AgentSession,
  claimed: boolean,
): { state: SwarmAgentState; word: string } {
  if (claimed && session.state === 'waiting') return word('idle', 'Waiting on its team');
  if (claimed && session.state === 'failed') return word('idle', 'Failed');
  return word(session.state, SESSION_WORDS[session.state]);
}

/**
 * Who an attention item is for, in the tree: the agent that needs it when
 * it is there, else the lead that brought it.
 */
function namedBy(item: AttentionItem, ids: ReadonlySet<string>): string | null {
  if (item.agent !== null && ids.has(item.agent)) return item.agent;
  if (item.askedBy !== null && ids.has(item.askedBy)) return item.askedBy;
  return null;
}

const latest = (times: readonly string[]) =>
  times.reduce<string | null>((best, at) => (best === null || at > best ? at : best), null);

/** One team, from whatever there is of it. */
interface Parts {
  id: string;
  mission: StoredMission | null;
  tree: StoredTree | null;
  sessions: readonly AgentSession[];
  /** Its approvals and questions that still wait, the oldest first; none while Conductor is not live. */
  asks: readonly AttentionItem[];
  /** Everything of it that still waits, the oldest first; none while Conductor is not live. */
  items: readonly AttentionItem[];
  /** When a hook last spoke of one of its agents. */
  heardAt: string | null;
}

function agentsOfTree(
  { tree, sessions, items, heardAt }: Parts,
  agents: readonly TreeAgent[],
  live: boolean,
): SwarmAgent[] {
  const ids = new Set(agents.map((agent) => agent.id));
  // The team is listed as waiting unless a failure is its need, which comes before a review or a budget.
  const listed =
    items.some((item) => ASKS.includes(item.kind)) || !items.some((item) => item.kind === 'failed');
  const waits = (item: AttentionItem) => item.kind !== 'failed' && listed;
  const named: Named = {
    any: new Set(items.flatMap((item) => namedBy(item, ids) ?? [])),
    waits: new Set(items.flatMap((item) => (waits(item) ? (namedBy(item, ids) ?? []) : []))),
  };
  // A manifest older than what a hook said since is no longer how the team is (contract §4.5).
  const uncertain =
    tree?.source === 'manifest' &&
    heardAt !== null &&
    Date.parse(heardAt) > Date.parse(tree.readAt);
  // The sessions are waiting first, then at work, then the latest: an agent is linked to the first.
  const sessionOf = new Map<string, string>();
  for (const session of sessions) {
    const agent = session.mission?.agent;
    if (agent !== null && agent !== undefined && !sessionOf.has(agent)) {
      sessionOf.set(agent, session.id);
    }
  }
  return treeOrder(agents).map(({ node, parent, depth }) => {
    const said = uncertain ? word('unknown', 'Unknown') : treeWords(node, named, live);
    return {
      id: node.id,
      name: node.name,
      depth,
      parent,
      ...said,
      startedAt: node.startedAt,
      endedAt: node.endedAt,
      spendUsd: node.spendUsd,
      session: node.sessionId ?? sessionOf.get(node.id) ?? null,
      link: node.link,
      linkTo: 'agent' as const,
    };
  });
}

/** Where an agent known only by its session opens in Conductor. */
interface Opens {
  link: string | null;
  linkTo: SwarmAgentLink;
}

/**
 * Where an agent known only by its session opens: its own page when a mark
 * gave its id, else its mission's, which lists it. With no Conductor
 * configured there is nothing to open.
 */
function agentLink(
  mission: string,
  agent: string | null,
  url: string | null,
  missionLink: string | null,
): Opens {
  if (url === null) return { link: null, linkTo: 'agent' };
  if (agent === null) return { link: missionLink, linkTo: 'mission' };
  return { link: linkOr(null, url, PAGES.agent(mission, agent)), linkTo: 'agent' };
}

/**
 * The agents of a team that Conductor never described, from its sessions'
 * marks: with parents where the hook said them, flat where only a
 * worktree's path did. An agent seen in several sessions is shown by the
 * one that matters most: waiting, then at work, then the latest.
 */
function agentsOfSessions(
  { id, sessions }: Parts,
  claimed: boolean,
  url: string | null,
  missionLink: string | null,
): SwarmAgent[] {
  const nodes = sessions.map((session) => {
    const mark = session.mission;
    const agent = mark?.agent ?? null;
    // Only a session that waits or works is still at it; any other was last heard of then.
    const going = session.state === 'waiting' || session.state === 'working';
    return {
      id: agent ?? `session-${session.id}`,
      parent: mark?.parent ?? null,
      name: mark?.name ?? 'Unnamed agent',
      startedAt: session.startedAt,
      endedAt: going ? null : session.lastAt,
      session: session.id,
      opens: agentLink(id, agent, url, missionLink),
      said: sessionWords(session, claimed),
    };
  });
  return treeOrder(nodes).map(({ node, parent, depth }) => ({
    id: node.id,
    name: node.name,
    depth,
    parent,
    ...node.said,
    startedAt: node.startedAt,
    endedAt: node.endedAt,
    spendUsd: null,
    session: node.session,
    ...node.opens,
  }));
}

/** When Conductor denies the first of these asks left unanswered, or null when it denies none. */
function firstExpiry(asks: readonly AttentionItem[]): IsoDateTime | null {
  const expiries = asks.flatMap((ask) => (ask.expiresAt === null ? [] : [ask.expiresAt]));
  return expiries.sort()[0] ?? null;
}

/** The kinds of need a team waits for the user with, apart from its asks. */
const TURNS: readonly NeedKind[] = ['mission-review', 'mission-capped'];

/**
 * A team's result to review, or the budget it is held at: the need the
 * overview has for its mission, built from the same items in the same way,
 * so its lead's "Waiting for you" is listed where the user is waited for.
 * Its asks have their own card, and a failure or a stall waits for no
 * answer and is not among the teams that wait.
 */
function turnOf({ id, mission, items }: Parts, input: SwarmsInput): NeedItem | null {
  const { conductor, now, timeZone } = input;
  if (conductor === null) return null;
  const need = attentionNeed(items, {
    id,
    mission,
    conductorUrl: conductor.url,
    readAt: conductor.readAt,
    now,
    timeZone,
  });
  return need !== null && TURNS.includes(need.kind) ? need : null;
}

/** Whether a mission is under way and still listed by Conductor. */
const isOpen = (mission: StoredMission) =>
  !mission.gone && OPEN_MISSION_STATES.includes(mission.state);

function swarmOf(parts: Parts, input: SwarmsInput): Swarm {
  const { id, mission, tree, sessions, asks } = parts;
  const { conductor } = input;
  const url = conductor?.url ?? null;
  const claimed = input.claiming.has(id);
  const live = conductor?.live === true && mission !== null && !mission.gone;
  // A mission Conductor described is its say, even when its agents are known by their sessions alone.
  const source: SwarmSource = tree?.source ?? (mission !== null ? 'conductor' : 'sessions');
  const link = mission?.link ?? (url === null ? null : linkOr(null, url, PAGES.mission(id)));
  const agents =
    tree !== null
      ? agentsOfTree(parts, tree.agents, live)
      : agentsOfSessions(parts, claimed, url, link);
  const name = mission?.name ?? `Mission ${id}`;
  const [oldest] = asks;
  const newest = asks.at(-1);
  // A mission Conductor no longer lists may be in any state now.
  const state = mission === null ? null : mission.gone ? 'unknown' : mission.state;
  return {
    id,
    repo: mission?.repo ?? sessions.find((session) => session.repo !== null)?.repo ?? null,
    name,
    state,
    stalled: state === 'running' && mission?.stalled === true,
    budgets: mission?.budgets ?? null,
    progress: mission?.progress ?? null,
    needsOperator: mission?.needsOperator ?? 0,
    waiting:
      oldest === undefined || newest === undefined
        ? null
        : {
            count: asks.length,
            link: oldest.link,
            title: waitingTitle(asks, name),
            // The newest, as the need on the overview has it, so both say the same age.
            since: newest.since,
            expiresAt: firstExpiry(asks),
          },
    turn: turnOf(parts, input),
    link,
    source,
    readAt: tree?.readAt ?? mission?.readAt ?? latest(sessions.map((session) => session.lastAt)),
    live,
    claimed,
    agents,
    sessions: input.enabled ? [...sessions] : [],
  };
}

/**
 * Where a team is listed: the ones that wait for the user, then the ones
 * under way, then the rest. A session its team does not speak for waits
 * through no one else, so its team must not be cut from the list.
 */
function rank(swarm: Swarm): number {
  const asking = !swarm.claimed && swarm.sessions.some((session) => session.state === 'waiting');
  if (swarm.waiting !== null || swarm.turn !== null || asking) return 0;
  const open = swarm.state !== null && OPEN_MISSION_STATES.includes(swarm.state);
  const busy = swarm.sessions.some(
    (session) => session.state === 'waiting' || session.state === 'working',
  );
  return open || busy ? 1 : 2;
}

/** When a team started, as far as is known: the mission, else its first session or agent. */
function startOf(swarm: Swarm, mission: StoredMission | null): string {
  if (mission !== null) return mission.startedAt;
  const starts = [
    ...swarm.sessions.map((session) => session.startedAt),
    ...swarm.agents.flatMap((agent) => agent.startedAt ?? []),
  ].sort();
  return starts[0] ?? '';
}

/**
 * The teams to show: one for each mission under way, or that ended in the
 * last day, or whose sessions were seen in the last week. With the
 * integration off, or while it has not been read, only teams made of
 * marked sessions; with Claude Code's sessions not read, only teams
 * Conductor or its manifests describe, without sessions.
 */
export function buildSwarms(input: SwarmsInput): Swarm[] {
  const { enabled, sessions, marks, conductor, now } = input;
  const missions = conductor?.missions ?? [];
  const trees = conductor?.trees ?? new Map<string, StoredTree>();
  const byId = new Map(missions.map((mission) => [mission.id, mission]));
  const endedFrom = now.getTime() - ENDED_SHOWN_MS;
  const markedFrom = now.getTime() - MARKED_SHOWN_DAYS * DAY;

  const own = new Map<string, AgentSession[]>();
  if (enabled) {
    for (const session of [...sessions].sort(sessionOrder)) {
      if (session.mission === null) continue;
      const list = own.get(session.mission.id);
      if (list === undefined) own.set(session.mission.id, [session]);
      else if (list.length < TEAM_SESSIONS_MAX) list.push(session);
    }
  }
  const heard = new Map<string, string>();
  const ids = new Set<string>();
  for (const mission of missions) {
    const ended = mission.endedAt !== null && Date.parse(mission.endedAt) >= endedFrom;
    if (isOpen(mission) || ended) ids.add(mission.id);
  }
  for (const mark of marks.values()) {
    if (Date.parse(mark.at) >= markedFrom) ids.add(mark.mission);
    if (mark.source !== 'hook') continue;
    const before = heard.get(mark.mission);
    if (before === undefined || mark.at > before) heard.set(mark.mission, mark.at);
  }
  for (const id of own.keys()) ids.add(id);

  // Only what is live says what waits: an approval read ten minutes ago may long be answered.
  const waiting = conductor?.live === true ? stillWaiting(conductor.attention, now) : [];
  const swarms: { swarm: Swarm; mission: StoredMission | null }[] = [];
  for (const id of ids) {
    const mission = byId.get(id) ?? null;
    const tree = trees.get(id) ?? null;
    const team = own.get(id) ?? [];
    if (mission === null && tree === null && team.length === 0) continue;
    const items = waiting
      .filter((item) => item.mission === id)
      .sort((a, b) => a.since.localeCompare(b.since) || a.id.localeCompare(b.id));
    const parts: Parts = {
      id,
      mission,
      tree,
      sessions: team,
      asks: items.filter((item) => ASKS.includes(item.kind)),
      items,
      heardAt: heard.get(id) ?? null,
    };
    swarms.push({ swarm: swarmOf(parts, input), mission });
  }
  return swarms
    .map((entry) => ({ ...entry, start: startOf(entry.swarm, entry.mission) }))
    .sort(
      (a, b) =>
        rank(a.swarm) - rank(b.swarm) ||
        b.start.localeCompare(a.start) ||
        a.swarm.id.localeCompare(b.swarm.id),
    )
    .slice(0, MAX_SWARMS)
    .map(({ swarm }) => swarm);
}
