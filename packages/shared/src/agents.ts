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

/** `GET /api/v1/agents`: what the user's coding agents are doing and have done. */
export interface Agents {
  /** False when reading Claude Code's sessions is turned off. */
  enabled: boolean;
  /** Transcript files in a format this version does not recognise. */
  unrecognised: number;
  /** Sessions of the last week: the ones waiting for the user first, then the ones at work, then the rest by time. */
  sessions: AgentSession[];
  /** The last twelve weeks, oldest first. */
  weeks: AgentWeek[];
  timeline: {
    from: IsoDateTime;
    to: IsoDateTime;
    /** Most active first. */
    rows: AgentTimelineRow[];
  };
}
