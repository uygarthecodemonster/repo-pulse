import type { IsoDateTime } from './time.js';

/*
 * What repo-pulse knows of Conductor, the program that runs teams of coding
 * agents. repo-pulse only reads it: every value here came from Conductor's
 * read-only status API, was checked on the way in, and is metadata (ids,
 * names, states, numbers, times, fixed-wording titles and links). Nothing an
 * agent or a person wrote is ever part of it.
 */

/** The version of the agreement between the two programs that repo-pulse speaks. */
export const CONDUCTOR_CONTRACT = 1;

/** An id Conductor gives a mission, an agent or an item. */
export const CONDUCTOR_ID = /^[A-Za-z0-9_-]{1,64}$/;
/** A project, `owner/name`, where neither part is `.` or `..`: it later becomes part of an address. */
export const CONDUCTOR_PROJECT = /^(?!\.{1,2}\/)[\w.-]{1,100}\/(?!\.{1,2}$)[\w.-]{1,100}$/;
/** An agent's short name, unique within its mission (contract §4.1). */
export const CONDUCTOR_AGENT_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;
/** The deepest an agent can sit in a team. */
export const CONDUCTOR_DEPTH_MAX = 10;

/**
 * The state of a mission (one team working on one task). `completed` means
 * the operator accepted or closed its result. A state that this version of
 * repo-pulse does not know is kept as `unknown`, never dropped and never read
 * as running.
 */
export const MISSION_STATES = [
  'running',
  'held',
  'capped',
  'review',
  'completed',
  'failed',
  'stopped',
  'unknown',
] as const;
export type MissionState = (typeof MISSION_STATES)[number];

/** How much of one budget is used, against its limit. A null limit means there is none. */
export interface Budget {
  used: number;
  limit: number | null;
}

/** A mission's budgets. A budget Conductor did not give is null. */
export interface MissionBudgets {
  spendUsd: Budget | null;
  tokens: Budget | null;
  minutes: Budget | null;
  agents: Budget | null;
  liveAgents: Budget | null;
  depth: Budget | null;
  /** Whether Conductor marked the spend as an estimate. */
  spendEstimated: boolean;
}

/** How a mission ended, or that its result is ready. Any other value is read as null. */
export const RESULT_OUTCOMES = [
  'ready_to_review',
  'merged',
  'closed_unmerged',
  'failed',
  'stopped',
] as const;
export type ResultOutcome = (typeof RESULT_OUTCOMES)[number];

/** What a mission left behind, once it is ready to review or has ended. */
export interface MissionResult {
  outcome: ResultOutcome | null;
  /** A fixed code such as `lead_failed`, or null when there is none or it was not one. */
  reason: string | null;
  /** How many pieces of the task were left undone. */
  gaps: number;
  branch: string | null;
  base: string | null;
  filesChanged: number | null;
  additions: number | null;
  deletions: number | null;
  checks: { passed: number; failed: number } | null;
  spendUsd: number | null;
  endedAt: IsoDateTime | null;
  /** Where Conductor shows the result and its evidence. */
  link: string;
}

/** One mission, as Conductor's status API describes it. */
export interface Mission {
  id: string;
  /** The project as Conductor gives it, `owner/name`. */
  project: string;
  /** The project in lower case, which is how repo-pulse names a repository. */
  repo: string;
  /** The short name the operator gave the team. */
  name: string;
  formation: string | null;
  state: MissionState;
  /** True for a running mission in which an agent is stuck or nothing has moved for a while. */
  stalled: boolean;
  startedAt: IsoDateTime;
  endedAt: IsoDateTime | null;
  lastProgressAt: IsoDateTime | null;
  progress: {
    agentsDone: number;
    agentsTotal: number;
    stepsDone: number;
    stepsTotal: number;
  } | null;
  /** How many of its items wait for the operator. */
  needsOperator: number;
  budgets: MissionBudgets;
  result: MissionResult | null;
  /** The mission's page in Conductor. */
  link: string;
  /** When repo-pulse last read it. */
  readAt: IsoDateTime;
}

/**
 * What waits for the operator. A kind this version does not know is kept as
 * `other` and treated like a question: something waits, and the link says what.
 */
export const ATTENTION_KINDS = [
  'approval',
  'question',
  'failed',
  'review',
  'capped',
  'other',
] as const;
export type AttentionKind = (typeof ATTENTION_KINDS)[number];

/** One item that waits for the operator. It is answered in Conductor, through its link, never here. */
export interface AttentionItem {
  id: string;
  kind: AttentionKind;
  mission: string;
  project: string;
  repo: string;
  /** The agent that needs it. */
  agent: string | null;
  /** The lead that brought it to the operator. */
  askedBy: string | null;
  /** For an approval: which class of risk, as a fixed code. */
  riskClass: string | null;
  since: IsoDateTime;
  /** When an unanswered approval will be denied. */
  expiresAt: IsoDateTime | null;
  /** One line of Conductor's own fixed wording. */
  title: string;
  /** The page in Conductor where the operator answers it. */
  link: string;
}

/**
 * The state of one agent in a team, as Conductor names it. Several of them
 * do not by themselves mean the operator has to act: an agent takes its
 * questions to its lead first, and only the attention list says what waits
 * for the operator. A state this version does not know is `unknown`.
 */
export const TREE_AGENT_STATES = [
  'queued',
  'working',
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
export type TreeAgentState = (typeof TREE_AGENT_STATES)[number];

/** One agent of a team, with its place in the tree. */
export interface TreeAgent {
  id: string;
  /** The agent that started it. Null for the lead. */
  parent: string | null;
  /** Its short name, unique within the mission. */
  name: string;
  /** Its level in the tree, from 1 for the lead to 10. */
  depth: number;
  /** The Claude Code session it runs in, when Conductor says. */
  sessionId: string | null;
  state: TreeAgentState;
  role: string | null;
  startedAt: IsoDateTime | null;
  endedAt: IsoDateTime | null;
  lastProgressAt: IsoDateTime | null;
  spendUsd: number | null;
  /** Its page in Conductor. */
  link: string;
}

/** The names of Conductor's own budgets, over all missions. */
export const CONDUCTOR_BUDGETS = ['spendUsd', 'tokens', 'minutes', 'agents', 'liveAgents'] as const;
export type ConductorBudgetName = (typeof CONDUCTOR_BUDGETS)[number];

/** One of Conductor's own budgets, over all missions. */
export interface ConductorBudget {
  name: ConductorBudgetName;
  used: number;
  limit: number | null;
  /** Whether Conductor marked it as an estimate. */
  estimated: boolean;
}

/** One source of model use that Conductor draws on, such as a plan, and how much of its window is used. */
export interface UsageSource {
  name: string;
  /** The share of the window used, as Conductor gives it. */
  usedShare: number;
  resetsAt: IsoDateTime | null;
}

/** The states in which a mission is still under way, so its team and its tree can change. */
export const OPEN_MISSION_STATES: readonly MissionState[] = ['running', 'held', 'capped', 'review'];

/**
 * How repo-pulse stands with Conductor:
 *
 * - `off`: no address is set, so it is never read
 * - `connecting`: not read yet since it was set
 * - `connected`: the last read went well
 * - `not-running`: nothing answered at the address
 * - `no-api`: Conductor answered, but has no status API
 * - `no-token`: it asks for a read token and there is none
 * - `rejected`: it did not accept the read token
 * - `mismatch`: it speaks another version of the contract
 * - `unexpected`: its answer was not understood
 */
export const CONDUCTOR_STATES = [
  'off',
  'connecting',
  'connected',
  'not-running',
  'no-api',
  'no-token',
  'rejected',
  'mismatch',
  'unexpected',
] as const;
export type ConductorState = (typeof CONDUCTOR_STATES)[number];

/** Where Conductor's read token was found, never the token itself. The demo uses its own. */
export type ConductorTokenFrom = 'environment' | 'store' | 'none' | 'demo';

/** How repo-pulse stands with Conductor, as the settings page and the header say it. */
export interface ConductorStatus {
  state: ConductorState;
  /** The configured address, or null when it is off. */
  url: string | null;
  /** When Conductor was last read without a problem. */
  readAt: IsoDateTime | null;
  /** On a mismatch: the contract Conductor speaks. */
  theirContract: number | null;
  tokenFrom: ConductorTokenFrom;
  /** Whether everything is on hold in Conductor. */
  onHold: boolean;
  /** Whether Conductor's kill switch was used. */
  killed: boolean;
  /** Sessions whose markers name another contract, ignored (contract §6). */
  foreignMarks: number;
  /** Swarm files that speak another contract, ignored (contract §6), as last read while Conductor was not connected. */
  foreignManifests: number;
  /** The contract those swarm files speak, when they all speak the same one. */
  manifestContract: number | null;
}

/** `GET /api/v1/conductor`: how it stands, and what it last said of itself. */
export interface ConductorOverview {
  status: ConductorStatus;
  budgets: ConductorBudget[];
  usage: UsageSource[];
  /** How many items wait for the operator in what was last read. */
  waiting: number;
}
