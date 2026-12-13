import {
  REVIEW_WEEKS_BACK,
  type Commit,
  type DoneItem,
  type NeedItem,
  type NeedKind,
  type ReviewProject,
  type ReviewWeek,
  type Stats,
  type WeeklyReview,
} from '@repo-pulse/shared';
import type { StoredSession } from '../claude/session-store.js';
import { sessionPlacer, type Placing } from './agent-sessions.js';
import { addDays, localDay, mondayOf } from './calendar.js';
import { buildDone, buildWeek, finishedMission, type DoneInput } from './done.js';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** How many earlier weeks a week is compared with. */
export const COMPARED_WEEKS = 4;

/** What could be lost, or is broken: the kinds of need that put work at risk. */
const AT_RISK: readonly NeedKind[] = [
  'secret',
  'unpushed',
  'uncommitted',
  'ci-failing',
  'checks-failing',
];
/**
 * What Conductor waits for is its own to keep, and a project gone quiet is
 * old by its nature: neither is stale or at risk here, however long it waits.
 */
const NEVER_STALE: readonly NeedKind[] = [
  'mission-waiting',
  'mission-failed',
  'mission-stalled',
  'mission-review',
  'mission-capped',
  'project-quiet',
];
/** Anything else that has waited this long has sat without moving. */
export const STALE_DAYS = 7;

export interface ReviewInput extends Omit<DoneInput, 'week'>, Placing {
  /** The user's commits, from the first of the compared weeks on. */
  commits: readonly Commit[];
  sessions: readonly StoredSession[];
  /** What needs the user now, ranked, without what they put away. */
  needs: readonly NeedItem[];
  activeWeeks: Stats['activeWeeks'];
  /** 0 for the running week, 1 for the one before it, up to `REVIEW_WEEKS_BACK`. */
  weeksBack?: number;
}

const round1 = (value: number) => Math.round(value * 10) / 10;

const emptyWeek = (week: string): ReviewWeek => ({
  week,
  commits: 0,
  merged: 0,
  agentHours: 0,
  missions: 0,
});

/**
 * One week looked back on: what was worked on, what was finished, how it
 * compares with the user's own recent weeks, and what is stale or at risk
 * as things stand now.
 *
 * Only the user's own past is compared, and a quiet week is a quiet week:
 * nothing here counts days in a row.
 */
export function buildReview(input: ReviewInput): WeeklyReview {
  const { commits, sessions, needs, activeWeeks, now, timeZone } = input;
  const weeksBack = Math.min(REVIEW_WEEKS_BACK, Math.max(0, Math.trunc(input.weeksBack ?? 0)));
  const week = addDays(mondayOf(localDay(now, timeZone)), -7 * weeksBack);
  const mondayOfTime = (at: string | number) => mondayOf(localDay(new Date(at), timeZone));

  const done = buildDone({ ...input, week });
  const merged = done.filter((item) => item.kind === 'merged');
  const missions = done.filter((item) => item.kind === 'mission');

  // Every week that is shown or compared, in four numbers.
  const weeks = new Map<string, ReviewWeek>(
    Array.from({ length: COMPARED_WEEKS + 1 }, (_, index) => {
      const monday = addDays(week, -7 * (COMPARED_WEEKS - index));
      return [monday, emptyWeek(monday)];
    }),
  );
  const projects = new Map<string, ReviewProject>();
  const projectOf = (repo: string) => {
    let project = projects.get(repo);
    if (project === undefined) {
      project = { repo, commits: 0, agentHours: 0, merged: 0, missions: 0 };
      projects.set(repo, project);
    }
    return project;
  };

  for (const commit of commits) {
    const monday = mondayOfTime(commit.at);
    const entry = weeks.get(monday);
    if (entry === undefined) continue;
    entry.commits++;
    if (monday === week) projectOf(commit.repo).commits++;
  }
  for (const pr of input.pullRequests) {
    if (!pr.involvement.mine || pr.state !== 'merged' || pr.closedAt === null) continue;
    const entry = weeks.get(mondayOfTime(pr.closedAt));
    if (entry !== undefined) entry.merged++;
  }
  for (const item of merged) projectOf(item.repo).merged++;
  // Counted by the rule Done lists them by, so that the week's bar and its list agree.
  for (const mission of input.missions ?? []) {
    const finished = finishedMission(mission);
    const entry = finished === null ? undefined : weeks.get(mondayOfTime(finished.at));
    if (entry !== undefined) entry.missions++;
  }
  for (const item of missions) projectOf(item.repo).missions++;

  // Conductor's sessions count for the project their team works on.
  const placeOf = sessionPlacer(input);
  for (const { id, tally } of sessions) {
    for (const span of tally.spans) {
      const monday = mondayOfTime(span.from);
      const entry = weeks.get(monday);
      if (entry === undefined) continue;
      const hours = (Date.parse(span.to) - Date.parse(span.from)) / HOUR;
      entry.agentHours += hours;
      if (monday !== week) continue;
      const place = placeOf(id, span.cwd);
      projectOf(place.repo ?? `local:${span.cwd ?? place.name}`).agentHours += hours;
    }
  }
  for (const entry of weeks.values()) entry.agentHours = round1(entry.agentHours);
  for (const project of projects.values()) project.agentHours = round1(project.agentHours);

  const all = [...weeks.values()];
  const current = all.at(-1) ?? emptyWeek(week);
  const count = (kinds: readonly DoneItem['kind'][]) =>
    done.filter((item) => kinds.includes(item.kind)).length;
  const staleBefore = new Date(now.getTime() - STALE_DAYS * DAY).toISOString();

  return {
    week,
    ends: addDays(week, 6),
    weeksBack,
    days: buildWeek(
      done,
      commits.filter((commit) => mondayOfTime(commit.at) === week),
      now,
      timeZone,
      week,
    ),
    totals: {
      ...current,
      reviewed: count(['reviewed']),
      cleared: count(['resolved', 'closed']),
      released: count(['released']),
    },
    previous: all.slice(0, -1),
    projects: [...projects.values()]
      .filter(
        (project) =>
          project.commits + project.merged + project.missions > 0 || project.agentHours > 0,
      )
      .sort(
        (a, b) =>
          b.commits - a.commits ||
          b.agentHours - a.agentHours ||
          b.merged - a.merged ||
          b.missions - a.missions ||
          a.repo.localeCompare(b.repo),
      ),
    merged,
    // A finished mission is listed on its own, not among the problems cleared.
    cleared: done.filter((item) => item.kind !== 'merged' && item.kind !== 'mission'),
    missions,
    stale: needs.filter(
      (need) =>
        !AT_RISK.includes(need.kind) &&
        !NEVER_STALE.includes(need.kind) &&
        (need.kind === 'stale-pr' || need.since <= staleBefore),
    ),
    atRisk: needs.filter((need) => AT_RISK.includes(need.kind)),
    activeWeeks,
  };
}
