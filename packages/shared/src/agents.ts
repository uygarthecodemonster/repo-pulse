import type {
  ConductorBudget,
  ConductorState,
  Mission,
  MissionBudgets,
  MissionState,
  UsageSource,
} from './conductor.js';
import type { NeedItem } from './overview.js';
import type { AgentState } from './state.js';
import type { IsoDateTime } from './time.js';

/**
 * What a hook in Claude Code can tell repo-pulse about a session, the moment it happens:
 * - `started`: a session began or was resumed
 * - `active`: it ran a command
 * - `waiting`: it stopped to ask the user for a permission or an answer
 * - `stopped`: it finished what it was asked
 */
export const AGENT_EVENTS = ['started', 'active', 'waiting', 'stopped'] as const;
export type AgentEventKind = (typeof AGENT_EVENTS)[number];

/**
 * What Conductor marks each session it starts with (contract §4.1), as the
 * hook found it in the session's environment: ids, a short name, a depth and
 * a project, each null when it was missing or not as the contract says.
 */
export interface AgentMark {
  /** The version of the contract the marks follow. Only marks of the one repo-pulse speaks are kept. */
  contract: number;
  mission: string | null;
  /** This agent's id. */
  agent: string | null;
  /** The id of the agent that started it, null for the lead. */
  parent: string | null;
  /** Its level in the team, from 1 for the lead. */
  depth: number | null;
  /** Its short name, unique within the mission. */
  name: string | null;
  /** The project, `owner/name`. */
  project: string | null;
}

/** The body of `POST /api/v1/agent-events`. It holds no text from the session. */
export interface AgentEvent {
  event: AgentEventKind;
  /** The session's id. */
  session: string;
  /** The folder the session works in. */
  cwd: string | null;
  /**
   * Conductor's marks, when the session is one of its agents. Absent for any
   * other session; null when the marks were there but their contract
   * version was not readable, which is taken as a contract not spoken.
   */
  conductor?: AgentMark | null | undefined;
}

/** The Conductor team a session works for, as its marks say. */
export interface SessionMission {
  /** The mission's id. */
  id: string;
  /** The agent's id, when the session's own marks said it. */
  agent: string | null;
  parent: string | null;
  /** The agent's short name. */
  name: string | null;
  depth: number | null;
}

/**
 * One session of a coding agent. Everything here is metadata: numbers,
 * names of tools, times and places. Nothing a person or an agent wrote is
 * part of it, except the title, which is null unless the user turned
 * titles on.
 */
export interface AgentSession {
  id: string;
  state: AgentState;
  /** The id of the repository it works in, or null when its folder is in no known clone. */
  repo: string | null;
  /** The short name to show: the repository's, or else the folder's. */
  name: string;
  /** The folder it last worked in. */
  folder: string;
  branch: string | null;
  startedAt: IsoDateTime;
  /** When it last wrote anything. */
  lastAt: IsoDateTime;
  /** Since when it has been waiting for the user, or null when it is not. */
  waitingSince: IsoDateTime | null;
  /** When its latest stretch of activity began. */
  activeSince: IsoDateTime;
  /** How long it was active, in milliseconds. Pauses of more than a few minutes are left out. */
  activeMs: number;
  /** Prompts typed by a person. */
  turns: number;
  toolCalls: number;
  /** The tools it called most, most used first. */
  tools: { name: string; count: number }[];
  /** Tokens in and out, when the transcript says. Reading from the cache is counted as input. */
  tokens: { input: number; output: number } | null;
  /** How often it ran `git commit`. */
  commits: number;
  title: string | null;
  /** The command that takes the user back into the session. */
  resume: string;
  /** The address that opens its folder in the editor, or null when its folder is not known. */
  editor: string | null;
  /** The Conductor team it works for, or null for a session of the user's own. */
  mission: SessionMission | null;
}

/** One week of agent work. */
export interface AgentWeek {
  /** The Monday the week starts on, on the user's calendar. */
  week: string;
  /** Hours in which agents were active. */
  hours: number;
  sessions: number;
  /** The user's commits that were likely made by an agent, and the others. An estimate. */
  agentCommits: number;
  otherCommits: number;
}

/** When agents were active in one repository, over the last days. */
export interface AgentTimelineRow {
  repo: string | null;
  name: string;
  hours: number;
  sessions: number;
  lastAt: IsoDateTime;
  /** Stretches of activity, oldest first. */
  spans: { from: IsoDateTime; to: IsoDateTime }[];
}

/**
 * What one agent of a team is doing, as the Agents view shows it. Only
 * `waiting` (it waits for the user) and `failed` (its failure waits for the
 * user) are coloured; `idle` is any state in which it waits on its own team
 * or is paused, which is no business of the user's, or in which it was at
 * work when Conductor was last read and may have stopped since.
 */
export type SwarmAgentState = AgentState | 'idle';

/** The pages of Conductor's an agent of a team can link to. */
export type SwarmAgentLink = 'agent' | 'mission';

/** One agent of a team, in its place in the tree. */
export interface SwarmAgent {
  id: string;
  /** Its short name. */
  name: string;
  /** Its level in the tree as it is drawn, from 1. */
  depth: number;
  /** The agent it is drawn under, or null at the top. */
  parent: string | null;
  state: SwarmAgentState;
  /** Its state in a word, such as "Working" or "Waiting on its team". */
  word: string;
  startedAt: IsoDateTime | null;
  endedAt: IsoDateTime | null;
  spendUsd: number | null;
  /** The Claude Code session it runs in, when known. */
  session: string | null;
  /** Where it opens in Conductor, or null when there is no Conductor to link to. */
  link: string | null;
  /**
   * Which of Conductor's pages `link` is: the agent's own, or its mission's
   * for an agent no mark gave an id to (only its worktree's path named its
   * team, or the hook had no valid agent id), so that its row still leads
   * into Conductor.
   */
  linkTo: SwarmAgentLink;
}

/**
 * Where what is shown of a team was read: Conductor's status API, the
 * manifest it leaves on disk, or, for a mission Conductor never described,
 * the marks of its sessions.
 */
export const SWARM_SOURCES = ['conductor', 'manifest', 'sessions'] as const;
export type SwarmSource = (typeof SWARM_SOURCES)[number];

/**
 * One of Conductor's teams (a mission), with its agents as a tree. Built
 * from what Conductor said, from its manifest while it does not answer, or
 * else from the marks of the sessions that work for it.
 */
export interface Swarm {
  /** The mission's id. */
  id: string;
  /** The repository it works in, or null when nothing names one. */
  repo: string | null;
  name: string;
  /** Its state as Conductor last said it, or null when Conductor never did. */
  state: MissionState | null;
  stalled: boolean;
  budgets: MissionBudgets | null;
  progress: Mission['progress'];
  /** How many of its items wait for the operator, as Conductor counts them. */
  needsOperator: number;
  /**
   * Approvals and questions waiting, while Conductor is live: how many,
   * where to answer the oldest, when the newest came in, as the need for
   * them on the overview says, and when Conductor denies the first one
   * that would be denied unanswered, or null when none would be.
   */
  waiting: {
    count: number;
    link: string;
    title: string;
    since: IsoDateTime;
    expiresAt: IsoDateTime | null;
  } | null;
  /**
   * Its result to review, or the budget it is held at, while Conductor is
   * live: the need the overview shows for it, in the same words and with
   * the same next step, so that the team waits for the user on both pages.
   * Null when it asks something (that is `waiting`, which comes first),
   * or waits for nothing of the user's.
   */
  turn: NeedItem | null;
  /** The mission's page in Conductor. */
  link: string | null;
  source: SwarmSource;
  /** When its tree, or else the mission, was read; for a team made of sessions, when one last did something. */
  readAt: IsoDateTime | null;
  /** Whether what Conductor said of the mission is how things are now. */
  live: boolean;
  /**
   * Whether the team speaks for its sessions: Conductor is live and the
   * mission open. Its sessions then wait only through it. Otherwise one of
   * them that waits is shown with the user's own.
   */
  claimed: boolean;
  /** Its agents, in the order of the tree: each one followed by those under it. */
  agents: SwarmAgent[];
  /** The sessions marked as its own, the ones waiting first. */
  sessions: AgentSession[];
}

/** How Conductor stands, for the head of the teams on the Agents view. */
export interface AgentsConductor {
  state: ConductorState;
  /** When it was last read well. */
  readAt: IsoDateTime | null;
  /** Whether what it said is how things are now. */
  live: boolean;
  onHold: boolean;
  killed: boolean;
  /** Its own budgets, over all missions. */
  budgets: ConductorBudget[];
  usage: UsageSource[];
  /** Conductor's front page, at the configured address: where its budgets and its hold are seen to. */
  link: string;
}

/** `GET /api/v1/agents`: what the user's coding agents are doing and have done. */
export interface Agents {
  /** False when reading Claude Code's sessions is turned off. */
  enabled: boolean;
  /** Transcript files in a format this version does not recognise. */
  unrecognised: number;
  /**
   * The user's own sessions of the last week: the ones waiting for the user
   * first, then the ones at work, then the rest by time. A session of one of
   * Conductor's teams is with its team, in `swarms`.
   */
  sessions: AgentSession[];
  /** Conductor's teams of late: the ones that wait for the user first, then the ones under way. */
  swarms: Swarm[];
  /** How Conductor stands, or null when the integration is off. */
  conductor: AgentsConductor | null;
  /** The last twelve weeks, oldest first. */
  weeks: AgentWeek[];
  timeline: {
    from: IsoDateTime;
    to: IsoDateTime;
    /** Most active first. */
    rows: AgentTimelineRow[];
  };
}

const STATE_ORDER: Record<AgentState, number> = {
  waiting: 0,
  working: 1,
  failed: 2,
  unknown: 2,
  done: 2,
};

/** The order sessions are shown in: the ones waiting for the user first, then the ones at work, then the rest by time. */
export function sessionOrder(a: AgentSession, b: AgentSession): number {
  return STATE_ORDER[a.state] - STATE_ORDER[b.state] || b.lastAt.localeCompare(a.lastAt);
}

/**
 * The sessions that speak for themselves: the user's own, and those of a
 * team that does not speak for them (Conductor is off, not live, or the
 * mission is not open), in {@link sessionOrder}. They are what waits and
 * works outside Conductor's teams, as Needs you, Moving, a repository's
 * page and the MCP tools count them, so an agent that waits is never lost.
 */
export function unclaimedSessions(agents: Pick<Agents, 'sessions' | 'swarms'>): AgentSession[] {
  return [
    ...agents.sessions,
    ...agents.swarms.flatMap((swarm) => (swarm.claimed ? [] : swarm.sessions)),
  ].sort(sessionOrder);
}
