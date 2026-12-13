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
