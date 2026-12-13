import type {
  Agents,
  AgentSession,
  AgentTimelineRow,
  AgentWeek,
  Commit,
  ConductorBudget,
  ConductorStatus,
  UsageSource,
} from '@repo-pulse/shared';
import type { AgentLive } from '../claude/live-store.js';
import type { StoredSession } from '../claude/session-store.js';
import type { Span } from '../claude/tally.js';
import { linkOr, PAGES } from '../conductor/links.js';
import {
  allSessions,
  describeSessions,
  RECENT_DAYS,
  sessionPlacer,
  type Place,
  type Placing,
} from './agent-sessions.js';
import { addDays, localDay, mondayOf } from './calendar.js';
import { WEEKS } from './stats.js';
import { buildSwarms, type SwarmsConductor } from './swarms.js';

export { cloneOfFolder, folderName, MAX_SESSIONS, sessionState } from './agent-sessions.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** A commit this soon after a session ran `git commit`, or was active, is taken to be the agent's. */
export const COMMIT_SLACK_MS = 2 * MINUTE;

/** The times around which a commit in one repository is taken to be an agent's. */
interface AgentTimes {
  spans: { from: number; to: number }[];
  commits: number[];
}

function agentTimes(
  sessions: readonly StoredSession[],
  placeOf: (session: string, folder: string | null) => Place,
): Map<string, AgentTimes> {
  const byRepo = new Map<string, AgentTimes>();
  const timesOf = (repo: string) => {
    let times = byRepo.get(repo);
    if (times === undefined) byRepo.set(repo, (times = { spans: [], commits: [] }));
    return times;
  };
  for (const { id, tally } of sessions) {
    for (const span of tally.spans) {
      const { repo } = placeOf(id, span.cwd);
      if (repo === null) continue;
      timesOf(repo).spans.push({ from: Date.parse(span.from), to: Date.parse(span.to) });
    }
    for (const at of tally.commits) {
      // The folder a commit was made in is the folder of the span it happened in.
      const span = tally.spans.find((entry) => entry.from <= at && at <= entry.to);
      const { repo } = placeOf(id, span?.cwd ?? tally.cwd);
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

/** What Conductor said, for its teams and for the line on how it stands. */
export interface AgentsConductorInput extends SwarmsConductor {
  status: Pick<ConductorStatus, 'state' | 'readAt' | 'onHold' | 'killed'>;
  /** Its own budgets, over all missions. */
  budgets: ConductorBudget[];
  usage: UsageSource[];
}

export interface AgentsInput extends Placing {
  enabled: boolean;
  unrecognised: number;
  /** Every session in the cache. */
  sessions: readonly StoredSession[];
  /** What hooks last said, a session each. */
  live?: readonly AgentLive[];
  /**
   * The missions whose sessions are their team's to show, as
   * `loadClaimingMissions` gives them: such a session waits and works
   * only through its team.
   */
  claiming?: ReadonlySet<string>;
  /** What Conductor said, for its teams, or null when the integration is off. */
  conductor?: AgentsConductorInput | null;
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
  claiming = new Set(),
  conductor = null,
  commits,
  now,
  timeZone,
  ...placing
}: AgentsInput): Agents {
  const placeOf = sessionPlacer(placing);
  const recentFrom = now.getTime() - RECENT_DAYS * DAY;
  const sessions = allSessions({ sessions: read, live });
  // The sessions of Conductor's teams are shown with their teams, and cut
  // apart from the user's own: a team may have many, and they must never
  // push the user's own sessions off the list.
  const listOf = (keep: (session: AgentSession) => boolean, limit?: number) =>
    describeSessions({ sessions: read, live, now, keep, ...placing, ...(limit && { limit }) });
  const swarms = buildSwarms({
    enabled,
    // Each team cuts its own list, so that one large team never takes the place of another.
    sessions: listOf((session) => session.mission !== null, Number.POSITIVE_INFINITY),
    marks: placing.marks ?? new Map(),
    claiming,
    conductor,
    now,
    timeZone,
  });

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
      const place = placeOf(session.id, span.cwd);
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
    sessions: listOf((session) => session.mission === null),
    swarms,
    conductor:
      conductor === null
        ? null
        : {
            state: conductor.status.state,
            readAt: conductor.status.readAt,
            live: conductor.live,
            onHold: conductor.status.onHold,
            killed: conductor.status.killed,
            budgets: conductor.budgets,
            usage: conductor.usage,
            link: linkOr(null, conductor.url, PAGES.front()),
          },
    weeks,
    timeline: {
      from: new Date(recentFrom).toISOString(),
      to: now.toISOString(),
      rows: timeline,
    },
  };
}
