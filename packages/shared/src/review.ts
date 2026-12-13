import type { DoneItem, NeedItem, WeekDay } from './overview.js';
import type { Stats } from './stats.js';

/** One week in four numbers, for comparing a week with the user's own recent weeks. */
export interface ReviewWeek {
  /** The Monday the week starts on, on the user's calendar. */
  week: string;
  commits: number;
  /** Pull requests of the user's that were merged. */
  merged: number;
  /** Hours in which coding agents were active. */
  agentHours: number;
  /**
   * Conductor's missions whose result was merged or is ready to review, on
   * the day the result came: a week of only Conductor's work is no empty week.
   */
  missions: number;
}

/** What the user worked on in one project during the week. */
export interface ReviewProject {
  /** The repository's id, or `local:` and a folder for work that is in no repository on GitHub. */
  repo: string;
  commits: number;
  agentHours: number;
  merged: number;
  /** Conductor's missions for the project that finished with a result to keep. */
  missions: number;
}

/** How many weeks back the review can look. Older weeks are no longer whole in the cache. */
export const REVIEW_WEEKS_BACK = 4;

/** `GET /api/v1/review`: one week of the user's work, looked back on. */
export interface WeeklyReview {
  /** The Monday the week starts on and the Sunday it ends on, on the user's calendar. */
  week: string;
  ends: string;
  /** 0 for the week that is running, 1 for the one before it, and so on. */
  weeksBack: number;
  /** The seven days, Monday first, with what was done on each. */
  days: WeekDay[];
  totals: ReviewWeek & {
    reviewed: number;
    /** Problems cleared and issues closed. */
    cleared: number;
    released: number;
  };
  /** The four weeks before this one, oldest first. Only the user's own past is compared. */
  previous: ReviewWeek[];
  /** What was worked on, the project with the most commits first. */
  projects: ReviewProject[];
  /** The pull requests that were merged, newest first. */
  merged: DoneItem[];
  /** Reviews given, problems cleared, releases and closed issues, newest first. */
  cleared: DoneItem[];
  /** Conductor's missions that finished with a result to keep, newest first. */
  missions: DoneItem[];
  /** What has sat without moving, as it stands now. */
  stale: NeedItem[];
  /** Work that could be lost, or is broken, as it stands now. */
  atRisk: NeedItem[];
  /** Weeks with at least one commit, as history: there is no running count to lose. */
  activeWeeks: Stats['activeWeeks'];
}
