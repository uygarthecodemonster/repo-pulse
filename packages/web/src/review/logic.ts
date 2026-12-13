import type { ReviewProject, ReviewWeek, WeeklyReview } from '@repo-pulse/shared';
import { plural } from '../lib/time';

const day = (text: string) => new Date(`${text}T12:00:00`);

/** A week as its first and last day, the way the user's own language writes a span of days. */
export function rangeWords(week: string, ends: string, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).formatRange(day(week), day(ends));
}

/** Which week it is, counted back from the running one. */
export function weekName(weeksBack: number): string {
  if (weeksBack === 0) return 'This week so far';
  return weeksBack === 1 ? 'Last week' : `${String(weeksBack)} weeks ago`;
}

/** Hours with one decimal, without a trailing zero: "4.5", "12". */
export const hours = (value: number) => String(Math.round(value * 10) / 10);

/** The week in one sentence: what was done, in the order of how much it counts. */
export function headline({ totals, projects }: Pick<WeeklyReview, 'totals' | 'projects'>): string {
  const parts = [
    totals.merged > 0 && plural(totals.merged, 'pull request merged', 'pull requests merged'),
    totals.missions > 0 && plural(totals.missions, 'mission finished', 'missions finished'),
    totals.reviewed > 0 && `${plural(totals.reviewed, 'review')} given`,
    totals.cleared > 0 && plural(totals.cleared, 'problem cleared', 'problems cleared'),
    totals.released > 0 && plural(totals.released, 'release'),
    totals.commits > 0 &&
      `${plural(totals.commits, 'commit')} in ${plural(
        projects.filter((project) => project.commits > 0).length,
        'project',
      )}`,
    totals.agentHours > 0 && `${hours(totals.agentHours)} agent hours`,
  ].filter((part) => typeof part === 'string');
  if (parts.length === 0) return 'A quiet week: nothing was committed, merged or cleared.';
  const last = parts.pop() ?? '';
  return `${parts.length === 0 ? last : `${parts.join(', ')} and ${last}`}.`;
}

/** What is still open, in one line: the things at risk first, because they are what could be lost. */
export function takeAlong({ atRisk, stale }: Pick<WeeklyReview, 'atRisk' | 'stale'>): string {
  const parts = [
    atRisk.length > 0 && `${plural(atRisk.length, 'thing')} at risk`,
    stale.length > 0 && `${String(stale.length)} stale`,
  ].filter((part) => typeof part === 'string');
  return `${parts.join(' and ')} to take into next week`;
}

export type Measure = 'commits' | 'merged' | 'agentHours' | 'missions';

export interface Comparison {
  measure: Measure;
  /** What is counted, for the heading of its small chart. */
  label: string;
  /** The four earlier weeks, oldest first, then the week under review. */
  values: number[];
  weeks: string[];
  /** The mean of the earlier weeks, or null when all of them were empty. */
  usual: number | null;
  /** The two numbers side by side. No verdict: a quiet week is not a failure. */
  words: string;
}

const LABEL: Record<Measure, string> = {
  commits: 'Commits',
  merged: 'Merged',
  agentHours: 'Agent hours',
  missions: 'Missions',
};

/**
 * The measures a week is compared by. Missions only when Conductor finished
 * one in any of the five weeks: without it, their chart would always be empty.
 */
export function weekMeasures({
  totals,
  previous,
}: Pick<WeeklyReview, 'totals' | 'previous'>): Measure[] {
  const all: Measure[] = ['commits', 'merged', 'agentHours'];
  return [...previous, totals].some((week) => week.missions > 0) ? [...all, 'missions'] : all;
}

/** The week beside the user's own four weeks before it, for each measure. */
export function comparisons(review: Pick<WeeklyReview, 'totals' | 'previous'>) {
  const { totals, previous } = review;
  const all: ReviewWeek[] = [...previous, totals];
  return weekMeasures(review).map((measure): Comparison => {
    const earlier = previous.map((week) => week[measure]);
    const sum = earlier.reduce((total, value) => total + value, 0);
    const usual = sum === 0 ? null : Math.round((sum / earlier.length) * 10) / 10;
    const shown = (value: number) => (measure === 'agentHours' ? hours(value) : String(value));
    return {
      measure,
      label: LABEL[measure],
      values: all.map((week) => week[measure]),
      weeks: all.map((week) => week.week),
      usual,
      words:
        usual === null
          ? shown(totals[measure])
          : `${shown(totals[measure])}, against ${shown(usual)} a week before`,
    };
  });
}

/** The name a project is listed by: the repository's, or the folder's last part. */
export function projectName(repo: string): string {
  const path = repo.startsWith('local:') ? repo.slice('local:'.length) : repo;
  return path.split(/[\\/]/).filter(Boolean).at(-1) ?? repo;
}

/** Where a project's page is, or null for a folder that has none. */
export function projectHref(
  project: Pick<ReviewProject, 'repo' | 'commits' | 'merged'>,
): string | null {
  // A folder an agent worked in that is no clone has no page.
  const known = !project.repo.startsWith('local:') || project.commits + project.merged > 0;
  return known ? `/repos/${project.repo}` : null;
}

/** What one project got, in words. */
export function projectWords(project: ReviewProject): string {
  return [
    project.commits > 0 && plural(project.commits, 'commit'),
    project.merged > 0 && `${String(project.merged)} merged`,
    project.agentHours > 0 && `${hours(project.agentHours)} h of agents`,
    project.missions > 0 && plural(project.missions, 'mission'),
  ]
    .filter((part) => typeof part === 'string')
    .join(' · ');
}
