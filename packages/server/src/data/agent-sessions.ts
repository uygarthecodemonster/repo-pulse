import type { AgentSession, AgentState, TrackedClone } from '@repo-pulse/shared';
import type { AgentLive } from '../claude/live-store.js';
import type { StoredSession } from '../claude/session-store.js';
import { activeMs, emptyTally, totalTokens, type Tally } from '../claude/tally.js';
import { cloneRepoId, editorLink } from './needs.js';

/*
 * Sessions as the page, the needs and the commands show them. It is kept
 * apart from the weekly view of the agents so that what needs the user can
 * be listed without loading the rest.
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** A session that wrote something this recently is taken to be at work. */
export const WORKING_WINDOW_MS = 3 * MINUTE;
/** The sessions list and the timeline cover this many days. */
export const RECENT_DAYS = 7;
/** At most this many sessions are listed. */
export const MAX_SESSIONS = 60;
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

export interface Place {
  repo: string | null;
  name: string;
}

/** Looks folders up once each: a session names the same few folders thousands of times. */
export function placeFinder(clones: readonly TrackedClone[]): (folder: string | null) => Place {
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
    activeSince: tally.spans.at(-1)?.from ?? tally.lastAt,
    activeMs: activeMs(tally),
    turns: tally.turns,
    toolCalls: tools.reduce((sum, tool) => sum + tool.count, 0),
    tools: tools.slice(0, TOP_TOOLS),
    tokens: input + tokens.output > 0 ? { input, output: tokens.output } : null,
    commits: tally.commits.length,
    title: tally.title,
    resume: `claude --resume ${session.id}`,
    editor: tally.cwd === null || tally.cwd === '' ? null : editorLink(tally.cwd),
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

export interface SessionsInput {
  /** The sessions read from transcripts. */
  sessions: readonly StoredSession[];
  /** What hooks last said, a session each. */
  live?: readonly AgentLive[];
  clones: readonly TrackedClone[];
  now: Date;
}

/** The sessions read from transcripts, and the ones only a hook has spoken of yet. */
export function allSessions({ sessions, live = [] }: Pick<SessionsInput, 'sessions' | 'live'>) {
  const known = new Set(sessions.map((session) => session.id));
  return [...sessions, ...live.filter((event) => !known.has(event.session)).map(sessionOfEvent)];
}

/**
 * The sessions of the last days as they are shown: the ones waiting for
 * the user first, then the ones at work, then the rest by time.
 */
export function describeSessions({
  sessions,
  live = [],
  clones,
  now,
}: SessionsInput): AgentSession[] {
  const placeOf = placeFinder(clones);
  const recentFrom = now.getTime() - RECENT_DAYS * DAY;
  const liveOf = new Map(live.map((event) => [event.session, event]));
  return allSessions({ sessions, live })
    .filter((session) => Date.parse(session.tally.lastAt ?? '') >= recentFrom)
    .flatMap(
      (session) =>
        describeSession(session, placeOf(session.tally.cwd), now, liveOf.get(session.id) ?? null) ??
        [],
    )
    .sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state] || b.lastAt.localeCompare(a.lastAt))
    .slice(0, MAX_SESSIONS);
}
