import type {
  Agents,
  AgentSession,
  AgentState,
  AgentTimelineRow,
  AgentWeek,
  Commit,
  TrackedClone,
} from '@repo-pulse/shared';
import type { AgentLive } from '../claude/live-store.js';
import type { StoredSession } from '../claude/session-store.js';
import { activeMs, emptyTally, totalTokens, type Span, type Tally } from '../claude/tally.js';
import { addDays, localDay, mondayOf } from './calendar.js';
import { cloneRepoId } from './needs.js';
import { WEEKS } from './stats.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** A session that wrote something this recently is taken to be at work. */
export const WORKING_WINDOW_MS = 3 * MINUTE;
/** The sessions list and the timeline cover this many days. */
export const RECENT_DAYS = 7;
/** At most this many sessions are listed. */
export const MAX_SESSIONS = 60;
/** A commit this soon after a session ran `git commit`, or was active, is taken to be the agent's. */
export const COMMIT_SLACK_MS = 2 * MINUTE;
/** A session that asked for the user this long ago and was never heard of again is no longer taken to be waiting. */
export const WAITING_EXPIRES_MS = 12 * HOUR;
/** The clocks of a hook and of a transcript are the same machine's, a moment apart. */
const SAME_MOMENT_MS = 2000;
const TOP_TOOLS = 5;

/**
 * What a session is doing. A hook, where the user installed them, says so
 * the moment it happens, and is believed until the transcript shows that
 * the session has moved on since.
 *
 * Without a hook the transcript alone speaks. A session that finished its
 * turn is done and one whose request failed has failed. One that wrote
 * something a moment ago is working. Anything else is unknown: a session
 * that went quiet in the middle of its work may be waiting for a
 * permission, running something long, or gone, and the transcript cannot
 * tell which.
 */
export function sessionState(
  tally: Pick<Tally, 'last' | 'lastAt'>,
  now: Date,
  live: Pick<AgentLive, 'event' | 'at'> | null = null,
): AgentState {
  if (live !== null) {
    const at = Date.parse(live.at);
    const age = now.getTime() - at;
    const newest = tally.lastAt === null || at >= Date.parse(tally.lastAt) - SAME_MOMENT_MS;
    if (newest && live.event === 'waiting') {
      return age <= WAITING_EXPIRES_MS ? 'waiting' : 'unknown';
    }
    if (newest && live.event === 'stopped' && tally.last !== 'error') return 'done';
    if (newest && live.event === 'active' && age <= WORKING_WINDOW_MS) return 'working';
  }
  if (tally.last === 'error') return 'failed';
  if (tally.last === 'end-turn') return 'done';
  if (tally.lastAt !== null && now.getTime() - Date.parse(tally.lastAt) <= WORKING_WINDOW_MS) {
    return 'working';
  }
  return 'unknown';
}

/** A folder in a form two spellings of it share: forward slashes, no slash at the end, and no case on Windows. */
function folderKey(folder: string): string {
  const slashed = folder.replaceAll('\\', '/').replace(/\/+$/, '');
  return /^[a-z]:/i.test(slashed) ? slashed.toLowerCase() : slashed;
}

/** The last part of a folder's path. */
export function folderName(folder: string): string {
  return folderKey(folder).split('/').at(-1) ?? folder;
}

/**
 * Finds the clone a folder belongs to: the clone itself, or one it lies
 * inside, which covers subfolders and the worktrees agents make inside a
 * repository. The innermost clone wins.
 */
export function cloneOfFolder(
  clones: readonly TrackedClone[],
  folder: string | null,
): TrackedClone | null {
  if (folder === null) return null;
  const key = folderKey(folder);
  let best: TrackedClone | null = null;
  for (const clone of clones) {
    const root = folderKey(clone.path);
    if (key !== root && !key.startsWith(`${root}/`)) continue;
    if (best === null || root.length > folderKey(best.path).length) best = clone;
  }
  return best;
}

interface Place {
  repo: string | null;
  name: string;
}

/** Looks folders up once each: a session names the same few folders thousands of times. */
function placeFinder(clones: readonly TrackedClone[]): (folder: string | null) => Place {
  const known = new Map<string, Place>();
  return (folder) => {
    const key = folder ?? '';
    let place = known.get(key);
    if (place === undefined) {
      const clone = cloneOfFolder(clones, folder);
      place =
        clone === null
          ? { repo: null, name: folder === null ? 'Unknown folder' : folderName(folder) }
          : { repo: cloneRepoId(clone), name: clone.repoId?.split('/').at(-1) ?? clone.name };
      known.set(key, place);
    }
    return place;
  };
}

const STATE_ORDER: Record<AgentState, number> = {
  waiting: 0,
  working: 1,
  failed: 2,
  unknown: 2,
  done: 2,
};

function describeSession(
  session: StoredSession,
  place: Place,
  now: Date,
  live: AgentLive | null,
): AgentSession | null {
  const { tally } = session;
  if (tally.startedAt === null || tally.lastAt === null) return null;
  const tools = Object.entries(tally.tools)
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const tokens = totalTokens(tally);
  const input = tokens.input + tokens.cacheRead + tokens.cacheWrite;
  const state = sessionState(tally, now, live);
  return {
    id: session.id,
    state,
    repo: place.repo,
    name: place.name,
    folder: tally.cwd ?? '',
    branch: tally.branch,
    startedAt: tally.startedAt,
    lastAt: tally.lastAt,
    waitingSince: state === 'waiting' && live !== null ? live.at : null,
    activeMs: activeMs(tally),
    turns: tally.turns,
    toolCalls: tools.reduce((sum, tool) => sum + tool.count, 0),
    tools: tools.slice(0, TOP_TOOLS),
    tokens: input + tokens.output > 0 ? { input, output: tokens.output } : null,
    commits: tally.commits.length,
    title: tally.title,
    resume: `claude --resume ${session.id}`,
  };
}

function sessionOfEvent(event: AgentLive): StoredSession {
  return {
    file: '',
    id: event.session,
    size: 0,
    modifiedMs: 0,
    readTo: 0,
    withTitles: false,
    tally: { ...emptyTally(), cwd: event.cwd, startedAt: event.at, lastAt: event.at },
  };
}

/** The times around which a commit in one repository is taken to be an agent's. */
interface AgentTimes {
  spans: { from: number; to: number }[];
  commits: number[];
}

function agentTimes(
  sessions: readonly StoredSession[],
  placeOf: (folder: string | null) => Place,
): Map<string, AgentTimes> {
  const byRepo = new Map<string, AgentTimes>();
  const timesOf = (repo: string) => {
    let times = byRepo.get(repo);
    if (times === undefined) byRepo.set(repo, (times = { spans: [], commits: [] }));
    return times;
  };
  for (const { tally } of sessions) {
    for (const span of tally.spans) {
      const { repo } = placeOf(span.cwd);
      if (repo === null) continue;
      timesOf(repo).spans.push({ from: Date.parse(span.from), to: Date.parse(span.to) });
    }
    for (const at of tally.commits) {
      // The folder a commit was made in is the folder of the span it happened in.
      const span = tally.spans.find((entry) => entry.from <= at && at <= entry.to);
      const { repo } = placeOf(span?.cwd ?? tally.cwd);
      if (repo !== null) timesOf(repo).commits.push(Date.parse(at));
    }
  }
  return byRepo;
}

/**
 * Whether a commit was likely made by an agent: a session in the same
 * repository ran `git commit` just before it, or was active when it was
 * made. It is an estimate, and it is labelled as one wherever it is shown:
 * the user can commit by hand while an agent works next to them.
 */
export function isAgentCommit(times: AgentTimes | undefined, at: string): boolean {
  if (times === undefined) return false;
  const time = Date.parse(at);
  return (
    times.commits.some((call) => time >= call - MINUTE && time <= call + COMMIT_SLACK_MS) ||
    times.spans.some((span) => time >= span.from - MINUTE && time <= span.to + COMMIT_SLACK_MS)
  );
}

export interface AgentsInput {
  enabled: boolean;
  unrecognised: number;
  /** Every session in the cache. */
  sessions: readonly StoredSession[];
  /** What hooks last said, a session each. */
  live?: readonly AgentLive[];
  clones: readonly TrackedClone[];
  /** The user's commits of the last twelve weeks or more. */
  commits: readonly Commit[];
  now: Date;
  timeZone: string;
}

const clip = (span: Span, from: number, to: number) => ({
  from: Math.max(Date.parse(span.from), from),
  to: Math.min(Date.parse(span.to), to),
});

/** Everything the Agents view shows, from the sessions in the cache. */
export function buildAgents({
  enabled,
  unrecognised,
  sessions: read,
  live = [],
  clones,
  commits,
  now,
  timeZone,
}: AgentsInput): Agents {
  const placeOf = placeFinder(clones);
  const recentFrom = now.getTime() - RECENT_DAYS * DAY;
  const liveOf = new Map(live.map((event) => [event.session, event]));

  // A session a hook spoke of before its transcript was read is listed with what the hook said.
  const known = new Set(read.map((session) => session.id));
  const sessions = [
    ...read,
    ...live.filter((event) => !known.has(event.session)).map(sessionOfEvent),
  ];

  const listed = sessions
    .filter((session) => Date.parse(session.tally.lastAt ?? '') >= recentFrom)
    .flatMap(
      (session) =>
        describeSession(session, placeOf(session.tally.cwd), now, liveOf.get(session.id) ?? null) ??
        [],
    )
    .sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state] || b.lastAt.localeCompare(a.lastAt))
    .slice(0, MAX_SESSIONS);

  // Weeks, on the user's calendar.
  const thisWeek = mondayOf(localDay(now, timeZone));
  const weeks: AgentWeek[] = Array.from({ length: WEEKS }, (_, index) => ({
    week: addDays(thisWeek, (index - (WEEKS - 1)) * 7),
    hours: 0,
    sessions: 0,
    agentCommits: 0,
    otherCommits: 0,
  }));
  const weekOf = (at: string) => {
    const monday = mondayOf(localDay(at, timeZone));
    return weeks.find((week) => week.week === monday);
  };
  for (const { tally } of sessions) {
    const seen = new Set<AgentWeek>();
    for (const span of tally.spans) {
      const week = weekOf(span.from);
      if (week === undefined) continue;
      week.hours += (Date.parse(span.to) - Date.parse(span.from)) / HOUR;
      seen.add(week);
    }
    for (const week of seen) week.sessions++;
  }
  const times = agentTimes(sessions, placeOf);
  for (const commit of commits) {
    const week = weekOf(commit.at);
    if (week === undefined) continue;
    if (isAgentCommit(times.get(commit.repo), commit.at)) week.agentCommits++;
    else week.otherCommits++;
  }
  for (const week of weeks) week.hours = Math.round(week.hours * 10) / 10;

  // The timeline: one row per place, with its spans of the last days.
  const rows = new Map<string, AgentTimelineRow & { ms: number; ids: Set<string> }>();
  for (const session of sessions) {
    for (const span of session.tally.spans) {
      const { from, to } = clip(span, recentFrom, now.getTime());
      if (to < from) continue;
      const place = placeOf(span.cwd);
      const key = place.repo ?? `folder:${span.cwd ?? ''}`;
      let row = rows.get(key);
      if (row === undefined) {
        row = { ...place, hours: 0, sessions: 0, lastAt: '', spans: [], ms: 0, ids: new Set() };
        rows.set(key, row);
      }
      row.spans.push({ from: new Date(from).toISOString(), to: new Date(to).toISOString() });
      row.ms += to - from;
      row.ids.add(session.id);
    }
  }
  const timeline = [...rows.values()]
    .map(({ ms, ids, ...row }) => {
      const spans = row.spans.sort((a, b) => a.from.localeCompare(b.from));
      return {
        ...row,
        spans,
        hours: Math.round((ms / HOUR) * 10) / 10,
        sessions: ids.size,
        lastAt: spans.reduce((latest, span) => (span.to > latest ? span.to : latest), ''),
        ms,
      };
    })
    .sort((a, b) => b.ms - a.ms || a.name.localeCompare(b.name))
    .map(({ ms: _ms, ...row }) => row);

  return {
    enabled,
    unrecognised,
    sessions: listed,
    weeks,
    timeline: {
      from: new Date(recentFrom).toISOString(),
      to: now.toISOString(),
      rows: timeline,
    },
  };
}
