import type {
  Commit,
  DoneItem,
  DoneKind,
  FeedEvent,
  Issue,
  Mission,
  MissionResult,
  NeedKind,
  PullRequest,
  WeekDay,
} from '@repo-pulse/shared';
import { addDays, daysFrom, localDay, mondayOf } from './calendar.js';
import type { ClearedNeed } from './need-log.js';

export interface DoneInput {
  viewer: string | null;
  pullRequests: readonly PullRequest[];
  issues: readonly Issue[];
  events: readonly FeedEvent[];
  cleared: readonly ClearedNeed[];
  /**
   * Conductor's missions that completed in or around the week. They are
   * history, so they count whether Conductor is live or not.
   */
  missions?: readonly Mission[];
  now: Date;
  timeZone: string;
  /** The Monday of the week to list. The week that is running when left out. */
  week?: string;
}

/**
 * How a cleared problem is worded when it is shown as done. Kinds that are
 * not listed do not count: a review the user gave is already "reviewed", and
 * a stale pull request that moved again is not an achievement.
 */
const RESOLVED: Partial<Record<NeedKind, string>> = {
  secret: 'Secret removed',
  'checks-failing': 'Checks passing again',
  conflict: 'Conflicts resolved',
  'changes-requested': 'Requested changes addressed',
  'unanswered-comment': 'Comment answered',
  unpushed: 'Work pushed',
  uncommitted: 'Work committed',
  'ci-failing': 'CI passing again',
};

/** The kinds of cleared problem whose title is the pull request's or the issue's own. */
const NAMED: readonly NeedKind[] = [
  'checks-failing',
  'conflict',
  'changes-requested',
  'unanswered-comment',
];

/**
 * The outcomes of a completed mission that count as done: its work was
 * merged, or is ready for the user to review. A result closed unmerged is
 * not an achievement.
 */
const KEPT: readonly MissionResult['outcome'][] = ['merged', 'ready_to_review'];

/**
 * When a mission counts as finished work, and where its result is: null
 * when it did not complete with a result to keep. The one rule for Done, the
 * weekly review and its comparison with earlier weeks, so that they agree.
 */
export function finishedMission(mission: Mission): { at: string; link: string } | null {
  const { result } = mission;
  if (mission.state !== 'completed' || result === null || !KEPT.includes(result.outcome))
    return null;
  const at = result.endedAt ?? mission.endedAt;
  return at === null ? null : { at, link: result.link };
}

/**
 * What the user finished in one week, newest first. The week runs from Monday
 * to Sunday on the user's own calendar, and is the running one unless another is named.
 */
export function buildDone({
  viewer,
  pullRequests,
  issues,
  events,
  cleared,
  missions = [],
  now,
  timeZone,
  week,
}: DoneInput): DoneItem[] {
  const monday = week ?? mondayOf(localDay(now, timeZone));
  const sunday = addDays(monday, 6);
  const thisWeek = (at: string | null): at is string => {
    if (at === null) return false;
    const day = localDay(at, timeZone);
    return day >= monday && day <= sunday;
  };
  const me = viewer?.toLowerCase();
  const done: DoneItem[] = [];
  const add = (
    kind: DoneKind,
    id: string,
    repo: string,
    title: string,
    at: string,
    url: string | null,
  ) => {
    done.push({ id: `${kind}:${id}`, kind, repo, title, at, url });
  };

  for (const pr of pullRequests) {
    if (pr.involvement.mine && pr.state === 'merged' && thisWeek(pr.closedAt)) {
      add('merged', pr.id, pr.repo, pr.title, pr.closedAt, pr.url);
    }
    const review = pr.reviews.find(
      (entry) => entry.author.toLowerCase() === me && entry.state !== 'pending',
    );
    if (!pr.involvement.mine && review !== undefined && thisWeek(review.at)) {
      add('reviewed', pr.id, pr.repo, pr.title, review.at, pr.url);
    }
  }

  for (const issue of issues) {
    const mine = issue.involvement.mine || issue.involvement.assigned;
    if (mine && issue.state === 'closed' && thisWeek(issue.closedAt)) {
      add('closed', issue.id, issue.repo, issue.title, issue.closedAt, issue.url);
    }
  }

  for (const event of events) {
    if (event.kind === 'release' && event.actor.toLowerCase() === me && thisWeek(event.at)) {
      add('released', event.id, event.repo, event.title, event.at, event.url);
    }
  }

  for (const mission of missions) {
    const finished = finishedMission(mission);
    if (finished !== null && thisWeek(finished.at))
      add('mission', mission.id, mission.repo, mission.name, finished.at, finished.link);
  }

  // A problem that went away because its pull request or issue ended was not cleared by the user.
  const ended = new Set(
    [...pullRequests, ...issues].filter((item) => item.state !== 'open').map((item) => item.id),
  );
  for (const need of cleared) {
    const phrase = RESOLVED[need.kind];
    const subject = need.id.slice(need.id.indexOf(':') + 1);
    if (phrase === undefined || ended.has(subject) || !thisWeek(need.clearedAt)) continue;
    const title =
      NAMED.includes(need.kind) && !subject.startsWith('clone:')
        ? `${phrase}: ${need.title}`
        : phrase;
    add('resolved', need.id, need.repo, title, need.clearedAt, null);
  }

  return done.sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id));
}

/**
 * The seven days of a week, Monday first, with what was done on each.
 * A day with nothing is a day with nothing: it is listed with zeros so the
 * picture keeps its shape, and the page draws it as empty space.
 */
export function buildWeek(
  done: readonly DoneItem[],
  commits: readonly Commit[],
  now: Date,
  timeZone: string,
  /** The Monday of the week. The week that is running when left out. */
  monday = mondayOf(localDay(now, timeZone)),
): WeekDay[] {
  const days = new Map<string, WeekDay>(
    daysFrom(monday, addDays(monday, 6)).map((day) => [
      day,
      {
        day,
        commits: 0,
        merged: 0,
        reviewed: 0,
        resolved: 0,
        released: 0,
        closed: 0,
        mission: 0,
      },
    ]),
  );
  for (const commit of commits) {
    const day = days.get(localDay(commit.at, timeZone));
    if (day !== undefined) day.commits++;
  }
  for (const item of done) {
    const day = days.get(localDay(item.at, timeZone));
    if (day !== undefined) day[item.kind]++;
  }
  return [...days.values()];
}
