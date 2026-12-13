import type {
  Action,
  AttentionItem,
  AttentionKind,
  IsoDateTime,
  MissionResult,
  NeedItem,
  NeedKind,
  TreeAgent,
} from '@repo-pulse/shared';
import { linkOr, PAGES } from '../conductor/links.js';
import {
  SEND_A_TEAM,
  sendTeamLink,
  stalledTask,
  type TeamRepos,
} from '../conductor/send-a-team.js';
import type { StoredMission } from '../conductor/store.js';
import { stillWaiting } from './conductor.js';
import { clockMoment, clockTime, duration, reachedBudgets, reasonWords } from './mission-words.js';

/*
 * What Conductor waits for, as needs. Conductor's attention list is the
 * only source of "your turn" (contract §4.4): a mission's own state never
 * raises a need by itself, so a mission that failed last month is history,
 * not something to do. A stalled mission is the one exception, since the
 * contract has no attention kind for it.
 *
 * Each need is answered in Conductor, through its link; repo-pulse only
 * shows it. Every name and title here is Conductor's, cleaned on the way in.
 */

export interface MissionNeedsInput {
  /** The missions the attention items name, and the running ones. Gone ones may be among them. */
  missions: readonly StoredMission[];
  /** What waits for the operator, as last read. */
  attention: readonly AttentionItem[];
  /** The agents of the teams that ask something, by mission, to say who asks. */
  trees?: ReadonlyMap<string, readonly TreeAgent[]>;
  /** The configured address of Conductor, for the fixed page of a mission it did not list. */
  conductorUrl: string;
  /** Whether what Conductor said is how things are now. Otherwise it raises nothing. */
  live: boolean;
  /** Whether everything is on hold in Conductor, or its kill switch was used: then no team is stalled, all are paused. */
  held: boolean;
  /** When Conductor was last read well. */
  readAt: IsoDateTime | null;
  now: Date;
  /** The user's time zone, for the times of day in the words. */
  timeZone: string;
  /** The repositories the cache knows, so a stalled team's project can be named to send another. */
  repos?: TeamRepos;
}

/** The kinds of mission need, one per mission: when a mission has reasons for several, the first wins. */
const PRIORITY: readonly NeedKind[] = [
  'mission-waiting',
  'mission-failed',
  'mission-capped',
  'mission-review',
  'mission-stalled',
];

/** The kinds of attention item that ask the operator something. A kind this version does not know is one. */
export const ASKS: readonly AttentionKind[] = ['approval', 'question', 'other'];

/** After how long a read is old enough to say when it was. */
const AS_OF_AFTER_MS = 60_000;

const plural = (count: number, one: string, many = `${one}s`) =>
  `${String(count)} ${count === 1 ? one : many}`;
const link = (label: string, target: string): Action => ({ label, method: 'link', target });

/** A line that ends as a sentence does, or nothing when there is no line. */
const sentence = (line: string) => (line === '' || /[.!?…]$/.test(line) ? line : `${line}.`);
/** The parts that are there, as one paragraph. */
const says = (...parts: (string | null)[]) =>
  parts.filter((part): part is string => part !== null && part !== '').join(' ');
/** A list in words: "a", "a and b", "a, b and c". */
const listed = (parts: readonly string[]) =>
  parts.length <= 1
    ? (parts[0] ?? '')
    : `${parts.slice(0, -1).join(', ')} and ${String(parts.at(-1))}`;

/** What an item says when it has no title of its own. */
const TITLELESS: Record<AttentionKind, string> = {
  approval: 'An approval waits.',
  question: 'A question waits.',
  failed: 'The mission failed.',
  review: 'Its result is ready.',
  capped: 'It reached a budget.',
  other: 'Something waits.',
};

/**
 * An item's own title as a sentence, or a fixed one when it has none: a
 * title made only of what cleaning takes out is empty, and must not read
 * as a lone full stop.
 */
const titleOf = (item: AttentionItem) => sentence(item.title) || TITLELESS[item.kind];

/** The kinds of attention item, as one of them is called in a title. */
const ONE: Record<'approval' | 'question' | 'other', string> = {
  approval: 'Approval',
  question: 'Question',
  other: 'Something',
};

/**
 * What Conductor waits for, one need per mission at most, unranked. Nothing
 * when what the cache holds is not live: an approval read ten minutes ago
 * may long be answered. An approval past its time is never shown, as
 * Conductor has denied it already.
 */
export function buildMissionNeeds(input: MissionNeedsInput): NeedItem[] {
  const { missions, attention, live, now } = input;
  if (!live) return [];
  const known = new Map(missions.map((mission) => [mission.id, mission]));
  const groups = new Map<string, AttentionItem[]>();
  const items = stillWaiting(attention, now).sort(
    (a, b) => a.since.localeCompare(b.since) || a.id.localeCompare(b.id),
  );
  for (const item of items) groups.set(item.mission, [...(groups.get(item.mission) ?? []), item]);

  const chosen = new Map<string, NeedItem>();
  const offer = (need: NeedItem | null, mission: string) => {
    if (need === null) return;
    const before = chosen.get(mission);
    if (before === undefined || PRIORITY.indexOf(need.kind) < PRIORITY.indexOf(before.kind)) {
      chosen.set(mission, need);
    }
  };
  const context = (id: string): Context => ({
    ...input,
    id,
    mission: known.get(id) ?? null,
  });

  for (const [id, group] of groups) offer(attentionNeed(group, context(id)), id);
  for (const mission of missions) {
    if (input.held || mission.state !== 'running' || !mission.stalled || mission.gone) continue;
    offer(stalledNeed(context(mission.id)), mission.id);
  }
  return [...chosen.values()];
}

/** What every mission need is built from. */
export interface MissionNeedContext extends Pick<
  MissionNeedsInput,
  'trees' | 'conductorUrl' | 'readAt' | 'now' | 'timeZone' | 'repos'
> {
  /** The mission's id. */
  id: string;
  /** The mission, or null when Conductor has not listed it (yet). */
  mission: StoredMission | null;
}
type Context = MissionNeedContext;

/**
 * The need one mission's attention items raise: the first of its asks, its
 * failure, its budget hold and its result to review that there is, as
 * {@link PRIORITY} has them. `group` is what of it still waits, the oldest
 * first. The Agents view builds a team's need with it too, so that both
 * pages say the same of one mission.
 */
export function attentionNeed(group: readonly AttentionItem[], about: Context): NeedItem | null {
  return (
    waitingNeed(
      group.filter((item) => ASKS.includes(item.kind)),
      about,
    ) ??
    failedNeed(newest(group, 'failed'), about) ??
    cappedNeed(newest(group, 'capped'), about) ??
    reviewNeed(newest(group, 'review'), about)
  );
}

/** The newest item of a kind, or null when there is none. */
function newest(group: readonly AttentionItem[], kind: AttentionKind): AttentionItem | null {
  return group.filter((item) => item.kind === kind).at(-1) ?? null;
}

/** The mission's name, or its id when Conductor did not list it. */
const nameOf = ({ id, mission }: Context) => mission?.name ?? `Mission ${id}`;
/** The mission's page in Conductor: the one it gave, else its fixed page. */
const missionLink = ({ id, mission, conductorUrl }: Context) =>
  mission?.link ?? linkOr(null, conductorUrl, PAGES.mission(id));
const resultOf = ({ mission }: Context): MissionResult | null => mission?.result ?? null;

/** When the last good read was, once it is no longer a moment ago: the page shows what it knew then. */
function asOf({ readAt, now, timeZone }: Context): string | null {
  if (readAt === null || now.getTime() - Date.parse(readAt) <= AS_OF_AFTER_MS) return null;
  return `As of ${clockTime(readAt, timeZone)}.`;
}

/** Who asks, when the team's tree names them: the agent that needs it, and the lead that brought it. */
function askers(item: AttentionItem, { id, trees }: Context): string | null {
  const agents = trees?.get(id) ?? [];
  const name = (agent: string | null) =>
    agent === null ? null : (agents.find((entry) => entry.id === agent)?.name ?? null);
  const agent = name(item.agent);
  const lead = item.askedBy === item.agent ? null : name(item.askedBy);
  if (agent !== null && lead !== null) return `For ${agent}, through ${lead}.`;
  if (agent !== null) return `For ${agent}.`;
  return lead === null ? null : `Through ${lead}.`;
}

/**
 * What waits in a team, as a title: "Approval waiting in Payments retry",
 * "3 approvals and 1 question waiting in Payments retry". `items` are its
 * approvals, questions and other items that ask something, the oldest first.
 */
export function waitingTitle(items: readonly AttentionItem[], name: string): string {
  const count = (kind: keyof typeof ONE) => items.filter((item) => item.kind === kind).length;
  const what =
    items.length === 1 && items[0] !== undefined
      ? ONE[items[0].kind as keyof typeof ONE]
      : listed(
          [
            [count('approval'), 'approval'] as const,
            [count('question'), 'question'] as const,
            [count('other'), 'other item'] as const,
          ]
            .filter(([n]) => n > 0)
            .map(([n, word]) => plural(n, word)),
        );
  return `${what} waiting in ${name}`;
}

/**
 * Approvals and questions, all of one mission's in one need: they are
 * answered in one place, and the oldest first. Since when is the newest
 * one's, so an item that comes in after a dismiss brings the need back.
 */
function waitingNeed(items: readonly AttentionItem[], about: Context): NeedItem | null {
  const [oldest] = items;
  const latest = items.at(-1);
  if (oldest === undefined || latest === undefined) return null;
  const expires = items
    .map((item) => item.expiresAt)
    .filter((at) => at !== null)
    .sort()[0];
  return {
    id: `mission-waiting:${about.id}`,
    kind: 'mission-waiting',
    urgency: 'now',
    repo: oldest.repo,
    title: waitingTitle(items, nameOf(about)),
    evidence: says(
      items.length === 1 ? titleOf(oldest) : `Oldest: ${titleOf(oldest)}`,
      askers(oldest, about),
      asOf(about),
    ),
    risk:
      expires === undefined
        ? 'The team waits until you answer.'
        : `Denied ${clockMoment(expires, about.now, about.timeZone)} if unanswered.`,
    since: latest.since,
    primary: link('Answer in Conductor', oldest.link),
    more: [link('Open mission', missionLink(about))],
  };
}

function failedNeed(item: AttentionItem | null, about: Context): NeedItem | null {
  if (item === null) return null;
  const result = resultOf(about);
  const reason = result?.reason ?? null;
  const gaps = result?.gaps ?? 0;
  const why = says(
    reason === null ? null : reasonWords(reason),
    gaps === 0 ? null : `${plural(gaps, 'part')} of the task left undone.`,
  );
  return {
    id: `mission-failed:${about.id}`,
    kind: 'mission-failed',
    urgency: 'soon',
    repo: item.repo,
    title: `${nameOf(about)} failed`,
    evidence: says(why === '' ? titleOf(item) : why, asOf(about)),
    risk: 'The team has stopped. What becomes of its work is decided in Conductor.',
    since: item.since,
    primary: link('Open result', result?.link ?? missionLink(about)),
    more: [link('Open mission', missionLink(about))],
  };
}

function cappedNeed(item: AttentionItem | null, about: Context): NeedItem | null {
  if (item === null) return null;
  const budgets = about.mission === null ? [] : reachedBudgets(about.mission.budgets);
  return {
    id: `mission-capped:${about.id}`,
    kind: 'mission-capped',
    urgency: 'soon',
    repo: item.repo,
    title: `${nameOf(about)} is held at its budget`,
    evidence: says(
      budgets.length === 0 ? titleOf(item) : sentence(budgets.join(', ')),
      asOf(about),
    ),
    risk: 'The team does nothing more until you raise its budget or stop it in Conductor.',
    since: item.since,
    primary: link('Open mission', missionLink(about)),
    more: [],
  };
}

/** What a result changed, in words: "9 files changed, +340 −52, checks passed". */
function changeWords(result: MissionResult | null): string | null {
  if (result === null) return null;
  const { filesChanged, additions, deletions, checks, gaps } = result;
  const parts = [
    filesChanged === null ? null : `${plural(filesChanged, 'file')} changed`,
    additions === null || deletions === null ? null : `+${String(additions)} −${String(deletions)}`,
    checks === null
      ? null
      : checks.failed > 0
        ? `${plural(checks.failed, 'check')} failed`
        : checks.passed > 0
          ? 'checks passed'
          : null,
    gaps === 0 ? null : `${plural(gaps, 'part')} of the task left undone`,
  ].filter((part) => part !== null);
  if (parts.length === 0) return null;
  const line = parts.join(', ');
  return sentence(`${line.charAt(0).toUpperCase()}${line.slice(1)}`);
}

function reviewNeed(item: AttentionItem | null, about: Context): NeedItem | null {
  if (item === null) return null;
  const result = resultOf(about);
  return {
    id: `mission-review:${about.id}`,
    kind: 'mission-review',
    urgency: 'soon',
    repo: item.repo,
    title: `${nameOf(about)} is ready to review`,
    evidence: says(changeWords(result) ?? titleOf(item), asOf(about)),
    risk: 'Nothing of it is merged until you review it in Conductor.',
    since: item.since,
    primary: link(
      'Review result',
      result?.link ?? linkOr(null, about.conductorUrl, PAGES.result(about.id)),
    ),
    more: [link('Open mission', missionLink(about))],
  };
}

/**
 * A running team that made no progress for a while. Since when is its last
 * progress, so it is raised once per stall. Another team can be sent to
 * take over, when its project is a repository on GitHub that the cache knows.
 */
function stalledNeed(about: Context): NeedItem | null {
  const { mission, now } = about;
  if (mission === null) return null;
  const since = mission.lastProgressAt ?? mission.startedAt;
  const id = `mission-stalled:${mission.id}`;
  const team = sendTeamLink(
    about.conductorUrl,
    about.repos ?? [],
    mission.repo,
    stalledTask(mission.name),
    id,
  );
  return {
    id,
    kind: 'mission-stalled',
    urgency: 'soon',
    repo: mission.repo,
    title: `${mission.name} has stalled`,
    evidence: says(`No progress for ${duration(now.getTime() - Date.parse(since))}.`, asOf(about)),
    risk: 'It goes no further until someone looks at it in Conductor.',
    since,
    primary: link('Open mission', mission.link),
    more: team === null ? [] : [link(SEND_A_TEAM, team)],
  };
}
