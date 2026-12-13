import {
  ATTENTION_KINDS,
  CONDUCTOR_BUDGETS,
  CONDUCTOR_CONTRACT,
  MISSION_STATES,
  RESULT_OUTCOMES,
  TREE_AGENT_STATES,
  type AttentionItem,
  type AttentionKind,
  type Budget,
  type ConductorBudget,
  type IsoDateTime,
  type Mission,
  type MissionBudgets,
  type MissionResult,
  type MissionState,
  type ResultOutcome,
  type TreeAgent,
  type TreeAgentState,
  type UsageSource,
} from '@repo-pulse/shared';
import { z } from 'zod';
import { linkOr, PAGES } from './links.js';
import { NAME_MAX, OTHER_MAX, text, TITLE_MAX } from './text.js';

/*
 * Conductor's answers, checked and turned into repo-pulse's own types.
 *
 * Every answer has an envelope (`contract`, `generatedAt` and a list) that
 * must be exactly right, or the whole answer is not understood. The items in
 * the list are checked one by one: an item that is not right is skipped and
 * counted, never logged, and the others are kept. That is how a newer
 * Conductor that adds fields, states or kinds (contract §6) still reads well.
 * Within an item, the fields that say what it is (its id, its project, when
 * it began) must be right; a detail that is not is read as absent, a fixed
 * code this version does not know is read as `unknown`, `other` or null, and
 * every text goes through `text()`.
 */

/** The most of each list kept from one answer, so a runaway Conductor cannot fill the cache. */
export const LIMITS = { missions: 500, attention: 200, agents: 200, usage: 20 } as const;

/** The deepest an agent can sit in a team. */
export const DEPTH_MAX = 10;

/** The largest number kept. Anything bigger is a mistake on the other side, and is cut to this. */
const NUMBER_MAX = 1e12;

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const CODE = /^[a-z0-9_-]{1,40}$/;
/** `owner/name`, where neither part is `.` or `..`: it later becomes part of an address. */
const PROJECT = /^(?!\.{1,2}\/)[\w.-]{1,100}\/(?!\.{1,2}$)[\w.-]{1,100}$/;

const id = z.string().regex(ID);
const code = z.string().regex(CODE);
const project = z.string().regex(PROJECT);
const amount = z
  .number()
  .nonnegative()
  .transform((value) => Math.min(value, NUMBER_MAX));
const count = z
  .number()
  .int()
  .nonnegative()
  .transform((value) => Math.min(value, NUMBER_MAX));
/**
 * A moment, kept in UTC. A time at the very edge of the years (`9999-12-31`
 * with an offset) would come out with a sign and six digits, and then sort
 * wrongly as text, so it is not one.
 */
const time = z.iso
  .datetime({ offset: true })
  .transform((value): IsoDateTime => new Date(value).toISOString())
  .refine((value) => /^\d{4}-/.test(value));
/** A string of any length a sane answer has, cleaned later to its own limit. */
const words = z.string().max(10_000);

/** A detail that may be missing, null or not as expected: then it is null. */
function maybe<T>(schema: z.ZodType<T>): z.ZodType<T | null> {
  return schema
    .nullish()
    .catch(null)
    .transform((value) => value ?? null);
}

/** One of the known values, or the fallback for anything else. */
function known<T extends string, F extends string>(
  values: readonly T[],
  fallback: F,
): z.ZodType<T | F> {
  // Optional, so a missing value is read as the fallback rather than refused.
  return z
    .unknown()
    .optional()
    .transform((value) => {
      const found = values.find((candidate) => candidate === value);
      return found ?? fallback;
    });
}

/** A text cleaned to `max` characters, or null when there is none left. */
function cleaned(max: number): z.ZodType<string | null> {
  return maybe(words).transform((value) => {
    const kept = value === null ? '' : text(value, max);
    return kept === '' ? null : kept;
  });
}

/** What came of reading one answer. */
export type Parsed<T> =
  | {
      kind: 'ok';
      value: T;
      /** When Conductor made the answer, if it said. */
      generatedAt: IsoDateTime | null;
      /** Items that were not right and were left out. */
      skipped: number;
    }
  /** Conductor speaks another version of the contract. */
  | { kind: 'mismatch'; contract: number }
  /** The answer is not one of Conductor's. */
  | { kind: 'unexpected' };

const UNEXPECTED = { kind: 'unexpected' } as const;

type Fields = Readonly<Record<string, unknown>>;

function isObject(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The envelope's version: any other version than ours is a mismatch, a missing one is no answer of Conductor's. */
function checkContract(body: Fields): { kind: 'mismatch'; contract: number } | 'ours' | null {
  const contract = body['contract'];
  if (typeof contract !== 'number' || !Number.isSafeInteger(contract)) return null;
  return contract === CONDUCTOR_CONTRACT ? 'ours' : { kind: 'mismatch', contract };
}

/** The list in an envelope: the first of `keys` that the answer has, which must be a list. */
function envelope(
  body: unknown,
  keys: readonly string[],
):
  | { kind: 'list'; items: unknown[]; generatedAt: IsoDateTime }
  | { kind: 'mismatch'; contract: number }
  | { kind: 'unexpected' } {
  if (!isObject(body)) return UNEXPECTED;
  const contract = checkContract(body);
  if (contract === null) return UNEXPECTED;
  if (contract !== 'ours') return contract;
  const generatedAt = time.safeParse(body['generatedAt']);
  const key = keys.find((name) => name in body);
  const items = key === undefined ? undefined : body[key];
  if (!generatedAt.success || !Array.isArray(items)) return UNEXPECTED;
  return { kind: 'list', items, generatedAt: generatedAt.data };
}

/**
 * Each item through `convert`, up to `limit`; the rest, and those that are
 * not right, are counted as skipped. With `key`, an item whose key came
 * before is skipped too: an id names one thing, so a second one with it
 * could only be stored over the first or drawn twice.
 */
function eachOf<T>(
  items: readonly unknown[],
  limit: number,
  convert: (item: unknown) => T | null,
  key?: (value: T) => string,
): { value: T[]; skipped: number } {
  const value: T[] = [];
  const seen = new Set<string>();
  for (const item of items.slice(0, limit)) {
    const converted = convert(item);
    if (converted === null) continue;
    if (key !== undefined) {
      const name = key(converted);
      if (seen.has(name)) continue;
      seen.add(name);
    }
    value.push(converted);
  }
  return { value, skipped: items.length - value.length };
}

const byId = (value: { id: string }): string => value.id;

const budget = z.object({
  used: amount,
  limit: maybe(amount),
  estimated: maybe(z.boolean()),
});

const BUDGET_KEYS = ['spendUsd', 'tokens', 'minutes', 'agents', 'liveAgents', 'depth'] as const;

/**
 * A mission's budgets, by name from a fixed table: a key Conductor adds is
 * ignored, and no key it sends ever becomes a key of an object here.
 */
const budgets = z
  .object({
    spendUsd: maybe(budget),
    tokens: maybe(budget),
    minutes: maybe(budget),
    agents: maybe(budget),
    liveAgents: maybe(budget),
    depth: maybe(budget),
    spendEstimated: maybe(z.boolean()),
  })
  .transform((given): MissionBudgets => {
    const plain = (entry: z.output<typeof budget> | null): Budget | null =>
      entry === null ? null : { used: entry.used, limit: entry.limit };
    const out = Object.fromEntries(BUDGET_KEYS.map((key) => [key, plain(given[key])])) as Record<
      (typeof BUDGET_KEYS)[number],
      Budget | null
    >;
    return {
      ...out,
      spendEstimated: given.spendUsd?.estimated === true || given.spendEstimated === true,
    };
  });

const NO_BUDGETS: MissionBudgets = {
  spendUsd: null,
  tokens: null,
  minutes: null,
  agents: null,
  liveAgents: null,
  depth: null,
  spendEstimated: false,
};

const progress = z.object({
  agentsDone: count,
  agentsTotal: count,
  stepsDone: count,
  stepsTotal: count,
});

const result = z.object({
  outcome: known(RESULT_OUTCOMES, 'none'),
  reason: maybe(code),
  gaps: maybe(count),
  branch: cleaned(OTHER_MAX),
  base: cleaned(OTHER_MAX),
  filesChanged: maybe(count),
  additions: maybe(count),
  deletions: maybe(count),
  checks: maybe(z.object({ passed: count, failed: count })),
  spendUsd: maybe(amount),
  endedAt: maybe(time),
  link: z.unknown().optional(),
});

const mission = z.object({
  id,
  project,
  name: cleaned(NAME_MAX),
  formation: maybe(code),
  state: known(MISSION_STATES, 'unknown'),
  stalled: maybe(z.boolean()),
  startedAt: time,
  endedAt: maybe(time),
  lastProgressAt: maybe(time),
  progress: maybe(progress),
  needsOperator: maybe(count),
  budgets: maybe(budgets),
  result: maybe(result),
  link: z.unknown().optional(),
});

/** One mission from Conductor, or null when it is not right. */
export function toMission(raw: unknown, base: string, readAt: IsoDateTime): Mission | null {
  const parsed = mission.safeParse(raw);
  if (!parsed.success) return null;
  const given = parsed.data;
  const outcome: ResultOutcome | null =
    given.result?.outcome === 'none' ? null : (given.result?.outcome ?? null);
  const missionResult: MissionResult | null =
    given.result === null
      ? null
      : {
          ...given.result,
          outcome,
          gaps: given.result.gaps ?? 0,
          link: linkOr(given.result.link, base, PAGES.result(given.id)),
        };
  const state: MissionState = given.state;
  return {
    id: given.id,
    project: given.project,
    repo: given.project.toLowerCase(),
    name: given.name ?? given.id,
    formation: given.formation,
    state,
    stalled: given.stalled === true,
    startedAt: given.startedAt,
    endedAt: given.endedAt,
    lastProgressAt: given.lastProgressAt,
    progress: given.progress,
    needsOperator: given.needsOperator ?? 0,
    budgets: given.budgets ?? NO_BUDGETS,
    result: missionResult,
    link: linkOr(given.link, base, PAGES.mission(given.id)),
    readAt,
  };
}

const attention = z.object({
  id,
  kind: known(ATTENTION_KINDS, 'other'),
  mission: id,
  project,
  agent: maybe(id),
  askedBy: maybe(id),
  riskClass: maybe(code),
  since: time,
  expiresAt: maybe(time),
  title: cleaned(TITLE_MAX),
  link: z.unknown().optional(),
});

/** One item that waits for the operator, or null when it is not right. */
export function toAttention(raw: unknown, base: string): AttentionItem | null {
  const parsed = attention.safeParse(raw);
  if (!parsed.success) return null;
  const given = parsed.data;
  const kind: AttentionKind = given.kind;
  return {
    ...given,
    kind,
    repo: given.project.toLowerCase(),
    title: given.title ?? '',
    link: linkOr(given.link, base, PAGES.attention(given.id)),
  };
}

const agent = z.object({
  id,
  parent: maybe(id),
  name: cleaned(NAME_MAX),
  depth: maybe(z.number().int()),
  sessionId: maybe(id),
  state: known(TREE_AGENT_STATES, 'unknown'),
  role: maybe(code),
  startedAt: maybe(time),
  endedAt: maybe(time),
  lastProgressAt: maybe(time),
  spendUsd: maybe(amount),
  link: z.unknown().optional(),
});

/** One agent of a mission's team, or null when it is not right. Its parent is kept as given, even when it makes a loop. */
export function toTreeAgent(raw: unknown, base: string, missionId: string): TreeAgent | null {
  // The mission's id goes into the agent's fixed page, so it must be one.
  if (!ID.test(missionId)) return null;
  const parsed = agent.safeParse(raw);
  if (!parsed.success) return null;
  const given = parsed.data;
  const state: TreeAgentState = given.state;
  return {
    ...given,
    state,
    name: given.name ?? given.id,
    depth: Math.min(Math.max(given.depth ?? 1, 1), DEPTH_MAX),
    link: linkOr(given.link, base, PAGES.agent(missionId, given.id)),
  };
}

/** `GET /missions`: missions, newest first. */
export function parseMissions(body: unknown, base: string, readAt: IsoDateTime): Parsed<Mission[]> {
  const found = envelope(body, ['missions', 'items']);
  if (found.kind !== 'list') return found;
  const { value, skipped } = eachOf(
    found.items,
    LIMITS.missions,
    (item) => toMission(item, base, readAt),
    byId,
  );
  return { kind: 'ok', value, generatedAt: found.generatedAt, skipped };
}

/** `GET /missions/<id>`: one mission, under `mission` or as the answer itself. Null when it is not right. */
export function parseMission(
  body: unknown,
  base: string,
  readAt: IsoDateTime,
): Parsed<Mission | null> {
  if (!isObject(body)) return UNEXPECTED;
  const contract = checkContract(body);
  if (contract === null) return UNEXPECTED;
  if (contract !== 'ours') return contract;
  const generatedAt = time.safeParse(body['generatedAt']);
  if (!generatedAt.success) return UNEXPECTED;
  const value = toMission(isObject(body['mission']) ? body['mission'] : body, base, readAt);
  return { kind: 'ok', value, generatedAt: generatedAt.data, skipped: value === null ? 1 : 0 };
}

/**
 * `GET /missions/<id>/tree`: every agent of the team, with its parent. This
 * only reads the list; a parent that is missing or makes a loop is kept as
 * Conductor gave it, for whoever draws the tree to place safely.
 */
export function parseTree(body: unknown, base: string, missionId: string): Parsed<TreeAgent[]> {
  if (!ID.test(missionId)) return UNEXPECTED;
  const found = envelope(body, ['agents', 'items']);
  if (found.kind !== 'list') return found;
  const { value, skipped } = eachOf(
    found.items,
    LIMITS.agents,
    (item) => toTreeAgent(item, base, missionId),
    byId,
  );
  return { kind: 'ok', value, generatedAt: found.generatedAt, skipped };
}

/** `GET /attention`: everything that waits for the operator. */
export function parseAttention(body: unknown, base: string): Parsed<AttentionItem[]> {
  const found = envelope(body, ['items', 'attention']);
  if (found.kind !== 'list') return found;
  const { value, skipped } = eachOf(
    found.items,
    LIMITS.attention,
    (item) => toAttention(item, base),
    byId,
  );
  return { kind: 'ok', value, generatedAt: found.generatedAt, skipped };
}

/** What Conductor says of itself. */
export interface ConductorMeta {
  contract: number;
  /** Whether everything is on hold. */
  onHold: boolean;
  /** Whether the kill switch was used. */
  killed: boolean;
  budgets: ConductorBudget[];
  usage: UsageSource[];
  /** How many items wait for the operator, when it says. */
  waiting: number | null;
}

const usage = z.object({
  name: cleaned(OTHER_MAX),
  source: cleaned(OTHER_MAX),
  usedShare: maybe(amount),
  share: maybe(amount),
  resetsAt: maybe(time),
});

/** One usage source, under either of the names Conductor might give its fields, or null. */
function toUsage(raw: unknown): UsageSource | null {
  const parsed = usage.safeParse(raw);
  if (!parsed.success) return null;
  const { name, source, usedShare, share, resetsAt } = parsed.data;
  const called = name ?? source;
  const used = usedShare ?? share;
  return called === null || used === null ? null : { name: called, usedShare: used, resetsAt };
}

const meta = z.object({
  name: z.literal('conductor'),
  onHold: maybe(z.boolean()),
  held: maybe(z.boolean()),
  killSwitch: maybe(z.boolean()),
  killed: maybe(z.boolean()),
  budgets: maybe(
    z.object({
      spendUsd: maybe(budget),
      tokens: maybe(budget),
      minutes: maybe(budget),
      agents: maybe(budget),
      liveAgents: maybe(budget),
    }),
  ),
  usage: maybe(z.array(z.unknown())),
  attention: maybe(count),
  waiting: maybe(count),
});

/**
 * `GET /meta`. The contract names what it holds but not the fields, so
 * they are read under the names a Conductor is likely to use: `onHold` or
 * `held`, `killSwitch` or `killed`, `budgets` by known name, `usage` with
 * `name` or `source` and `usedShare` or `share`, and `attention` or
 * `waiting` for the count. It must say it is Conductor and which contract
 * it speaks; everything else may be missing.
 */
export function parseMeta(body: unknown): Parsed<ConductorMeta> {
  if (!isObject(body)) return UNEXPECTED;
  const parsed = meta.safeParse(body);
  if (!parsed.success) return UNEXPECTED;
  const contract = checkContract(body);
  if (contract === null) return UNEXPECTED;
  if (contract !== 'ours') return contract;
  const given = parsed.data;
  const generatedAt = time.safeParse(body['generatedAt']);
  const budgetList: ConductorBudget[] = [];
  for (const name of CONDUCTOR_BUDGETS) {
    const entry = given.budgets?.[name] ?? null;
    if (entry !== null) {
      budgetList.push({
        name,
        used: entry.used,
        limit: entry.limit,
        estimated: entry.estimated === true,
      });
    }
  }
  const { value: usageList, skipped } = eachOf(given.usage ?? [], LIMITS.usage, toUsage);
  return {
    kind: 'ok',
    value: {
      contract: CONDUCTOR_CONTRACT,
      onHold: (given.onHold ?? given.held) === true,
      killed: (given.killSwitch ?? given.killed) === true,
      budgets: budgetList,
      usage: usageList,
      waiting: given.attention ?? given.waiting,
    },
    generatedAt: generatedAt.success ? generatedAt.data : null,
    skipped,
  };
}

/**
 * A swarm manifest (`<home>/missions/<id>/swarm.json`, contract §4.3): the
 * tree of one mission as Conductor last wrote it to disk. It must speak our
 * contract and be the manifest of the mission it was looked for under;
 * its agents are read like those of a tree. Anything else is not one.
 */
export function parseManifest(body: unknown, base: string, missionId: string): Parsed<TreeAgent[]> {
  if (!ID.test(missionId) || !isObject(body)) return UNEXPECTED;
  const contract = checkContract(body);
  if (contract === null) return UNEXPECTED;
  if (contract !== 'ours') return contract;
  const mission = body['mission'];
  const agents = body['agents'];
  if (!isObject(mission) || mission['id'] !== missionId || !Array.isArray(agents)) {
    return UNEXPECTED;
  }
  const { value, skipped } = eachOf(
    agents,
    LIMITS.agents,
    (item) => toTreeAgent(item, base, missionId),
    byId,
  );
  return { kind: 'ok', value, generatedAt: null, skipped };
}
