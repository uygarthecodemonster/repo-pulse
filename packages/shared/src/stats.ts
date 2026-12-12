/** A count per repository over a run of periods. */
export interface RepoSeries {
  /** The repository's id, or an empty string for all the smaller ones together. */
  repo: string;
  counts: number[];
}

/** Everything the statistics page and the river draw. Days and weeks are on the user's calendar. */
export interface Stats {
  /** The user's commits on each day of about a year, starting on a Monday. */
  heatmap: {
    days: { day: string; commits: number }[];
    total: number;
  };
  /** Commits per repository in each of the last twelve weeks. */
  weekly: {
    /** The Monday of each week. */
    weeks: string[];
    repos: RepoSeries[];
  };
  /** Lines added and removed in each of the same twelve weeks. */
  lines: {
    weeks: string[];
    added: number[];
    removed: number[];
  };
  /** Weeks with at least one commit, as history: there is no running count to lose. */
  activeWeeks: {
    active: number;
    of: number;
    longest: { weeks: number; from: string; to: string } | null;
  };
  /** Commits by hour of the day, from 0 to 23. */
  hours: number[];
  /** Repositories and the year's commits by main language. */
  languages: { name: string; repos: number; commits: number }[];
  /** How long the user's pull requests took from opened to merged. */
  cycleTime: {
    medianHours: number | null;
    count: number;
    weeks: { week: string; medianHours: number | null; count: number }[];
  };
  /** How long other people waited for the user's review. */
  reviewTurnaround: {
    medianHours: number | null;
    count: number;
  };
  /** Stars and forks of public repositories, most starred first. */
  stars: { repo: string; stars: number; forks: number }[];
  /** Twelve weeks of commits per day, a band per repository, and a mark per merge. */
  river: {
    days: string[];
    bands: RepoSeries[];
    merges: { repo: string; day: string }[];
  };
}
