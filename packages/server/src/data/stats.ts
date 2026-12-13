import type { Commit, PullRequest, RepoSeries, Repository, Stats } from '@repo-pulse/shared';
import { addDays, daysFrom, localDay, localTime, mondayOf } from './calendar.js';

export interface StatsInput {
  viewer: string | null;
  commits: readonly Commit[];
  pullRequests: readonly PullRequest[];
  repos: readonly Repository[];
  now: Date;
  timeZone: string;
}

/** How many weeks the per-week charts and the river cover. */
export const WEEKS = 12;
/** How many repositories get their own series before the rest are added together. */
export const TOP_REPOS = 6;

const HOUR = 60 * 60 * 1000;

/** The middle value of a list, or null for an empty one. */
export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle] ?? 0;
  return sorted.length % 2 === 1 ? upper : ((sorted[middle - 1] ?? 0) + upper) / 2;
}

const round1 = (value: number | null) => (value === null ? null : Math.round(value * 10) / 10);

/**
 * Splits counts per repository into a series for each of the busiest
 * repositories and one for all the others, so a chart has a bounded number
 * of bands whatever the number of repositories.
 */
function series(perRepo: Map<string, number[]>, length: number): RepoSeries[] {
  const total = (counts: number[]) => counts.reduce((sum, count) => sum + count, 0);
  const ranked = [...perRepo.entries()]
    .map(([repo, counts]) => ({ repo, counts }))
    .filter((entry) => total(entry.counts) > 0)
    .sort((a, b) => total(b.counts) - total(a.counts) || a.repo.localeCompare(b.repo));
  const top = ranked.slice(0, TOP_REPOS);
  const rest = ranked.slice(TOP_REPOS);
  if (rest.length === 0) return top;
  const others = Array.from({ length }, (_, index) =>
    rest.reduce((sum, entry) => sum + (entry.counts[index] ?? 0), 0),
  );
  return [...top, { repo: '', counts: others }];
}

/** The days of the 53 weeks that end with the current one, each without a commit yet. */
function yearOfDays(today: string): Map<string, number> {
  const firstDay = addDays(mondayOf(today), -52 * 7);
  return new Map<string, number>(daysFrom(firstDay, today).map((day) => [day, 0]));
}

/** How many of the weeks of a year of days had a commit, and the longest run of such weeks. */
function activeWeeksOf(perDay: ReadonlyMap<string, number>): Stats['activeWeeks'] {
  const weekKeys = [...new Set([...perDay.keys()].map(mondayOf))];
  const activeSet = new Set(
    [...perDay].filter(([, commits]) => commits > 0).map(([day]) => mondayOf(day)),
  );
  let longest: Stats['activeWeeks']['longest'] = null;
  let runStart: string | null = null;
  for (const [index, week] of weekKeys.entries()) {
    runStart = activeSet.has(week) ? (runStart ?? week) : null;
    if (runStart === null) continue;
    const length = index - weekKeys.indexOf(runStart) + 1;
    if (longest === null || length > longest.weeks)
      longest = { weeks: length, from: runStart, to: addDays(week, 6) };
  }
  return { active: activeSet.size, of: weekKeys.length, longest };
}

/**
 * The active weeks from the times of the commits alone, for a page that
 * shows them and nothing else of the statistics.
 */
export function activeWeeksFrom(
  times: readonly string[],
  now: Date,
  timeZone: string,
): Stats['activeWeeks'] {
  const perDay = yearOfDays(localDay(now, timeZone));
  for (const at of times) {
    const day = localDay(at, timeZone);
    const count = perDay.get(day);
    if (count !== undefined) perDay.set(day, count + 1);
  }
  return activeWeeksOf(perDay);
}

/** Computes every statistic from the cached commits, pull requests and repositories. */
export function buildStats({
  viewer,
  commits,
  pullRequests,
  repos,
  now,
  timeZone,
}: StatsInput): Stats {
  const today = localDay(now, timeZone);
  const thisMonday = mondayOf(today);
  const me = viewer?.toLowerCase();

  // The heatmap: 53 weeks that end with the current one.
  const perDay = yearOfDays(today);
  const hours = Array.from({ length: 24 }, () => 0);
  const local = commits.map((commit) => ({ commit, ...localTime(new Date(commit.at), timeZone) }));
  for (const { day, hour } of local) {
    const count = perDay.get(day);
    if (count === undefined) continue;
    perDay.set(day, count + 1);
    hours[hour] = (hours[hour] ?? 0) + 1;
  }
  const heatmapDays = [...perDay.entries()].map(([day, count]) => ({ day, commits: count }));

  // The last twelve weeks, per week and per day.
  const weeks = Array.from({ length: WEEKS }, (_, index) =>
    addDays(thisMonday, (index - WEEKS + 1) * 7),
  );
  const riverDays = daysFrom(weeks[0] ?? thisMonday, today);
  const weekIndex = new Map(weeks.map((week, index) => [week, index]));
  const dayIndex = new Map(riverDays.map((day, index) => [day, index]));
  // Asked once per day and not once per commit: a year has many more commits than days.
  const weekOfDay = new Map(riverDays.map((day) => [day, weekIndex.get(mondayOf(day))]));
  const perRepoWeek = new Map<string, number[]>();
  const perRepoDay = new Map<string, number[]>();
  const added = weeks.map(() => 0);
  const removed = weeks.map(() => 0);
  const bump = (map: Map<string, number[]>, repo: string, length: number, index: number) => {
    const counts = map.get(repo) ?? Array.from({ length }, () => 0);
    counts[index] = (counts[index] ?? 0) + 1;
    map.set(repo, counts);
  };
  for (const { commit, day } of local) {
    const position = dayIndex.get(day);
    const week = weekOfDay.get(day);
    if (week === undefined || position === undefined) continue;
    bump(perRepoWeek, commit.repo, weeks.length, week);
    bump(perRepoDay, commit.repo, riverDays.length, position);
    added[week] = (added[week] ?? 0) + commit.additions;
    removed[week] = (removed[week] ?? 0) + commit.deletions;
  }

  // Languages: how many repositories, and how much of the year's work.
  const commitsPerRepo = new Map<string, number>();
  for (const { commit, day } of local) {
    if (perDay.has(day))
      commitsPerRepo.set(commit.repo, (commitsPerRepo.get(commit.repo) ?? 0) + 1);
  }
  const languages = new Map<string, { name: string; repos: number; commits: number }>();
  for (const repo of repos) {
    if (repo.language === null) continue;
    const entry = languages.get(repo.language) ?? { name: repo.language, repos: 0, commits: 0 };
    entry.repos++;
    entry.commits += commitsPerRepo.get(repo.id) ?? 0;
    languages.set(repo.language, entry);
  }

  // Pull requests: from opened to merged, and from asked to reviewed.
  const merged = pullRequests.filter(
    (pr) => pr.involvement.mine && pr.state === 'merged' && pr.closedAt !== null,
  );
  const openHours = (pr: PullRequest) =>
    (Date.parse(pr.closedAt ?? pr.createdAt) - Date.parse(pr.createdAt)) / HOUR;
  const mergedDays = new Map(merged.map((pr) => [pr, localDay(pr.closedAt ?? '', timeZone)]));
  const mergedByWeek = new Map<string, PullRequest[]>();
  for (const [pr, day] of mergedDays) {
    const week = mondayOf(day);
    mergedByWeek.set(week, [...(mergedByWeek.get(week) ?? []), pr]);
  }
  const mergedIn = (week: string) => mergedByWeek.get(week) ?? [];
  const waits: number[] = [];
  for (const pr of pullRequests) {
    const review = pr.reviews.find(
      (entry) => entry.author.toLowerCase() === me && entry.at !== null,
    );
    if (pr.involvement.mine || review?.at == null) continue;
    const reviewedAt = review.at;
    const asked = pr.reviewRequests
      .filter((request) => request.reviewer.toLowerCase() === me && request.at <= reviewedAt)
      .at(-1);
    waits.push(Math.max(0, Date.parse(reviewedAt) - Date.parse(asked?.at ?? pr.createdAt)) / HOUR);
  }

  return {
    heatmap: {
      days: heatmapDays,
      total: heatmapDays.reduce((sum, entry) => sum + entry.commits, 0),
    },
    weekly: { weeks, repos: series(perRepoWeek, weeks.length) },
    lines: { weeks, added, removed },
    activeWeeks: activeWeeksOf(perDay),
    hours,
    languages: [...languages.values()].sort(
      (a, b) => b.commits - a.commits || b.repos - a.repos || a.name.localeCompare(b.name),
    ),
    cycleTime: {
      medianHours: round1(median(merged.map(openHours))),
      count: merged.length,
      weeks: weeks.map((week) => {
        const inWeek = mergedIn(week);
        return { week, medianHours: round1(median(inWeek.map(openHours))), count: inWeek.length };
      }),
    },
    reviewTurnaround: { medianHours: round1(median(waits)), count: waits.length },
    stars: repos
      .filter((repo) => repo.visibility === 'public' && !repo.isFork && repo.stars + repo.forks > 0)
      .sort((a, b) => b.stars - a.stars || b.forks - a.forks || a.id.localeCompare(b.id))
      .slice(0, 10)
      .map((repo) => ({ repo: repo.id, stars: repo.stars, forks: repo.forks })),
    river: {
      days: riverDays,
      bands: series(perRepoDay, riverDays.length),
      merges: merged
        .map((pr) => ({ repo: pr.repo, day: mergedDays.get(pr) ?? '' }))
        .filter((merge) => dayIndex.has(merge.day))
        .sort((a, b) => a.day.localeCompare(b.day) || a.repo.localeCompare(b.repo)),
    },
  };
}
