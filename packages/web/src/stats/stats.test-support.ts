import type { Stats } from '@repo-pulse/shared';

const WEEKS = ['2026-02-23', '2026-03-02', '2026-03-09'];

/** Three weeks of days from Monday 23 February 2026, with a commit count that repeats. */
const DAYS = Array.from({ length: 21 }, (_, index) => {
  const date = new Date(2026, 1, 23 + index);
  const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-');
  // The second week is empty; the others have commits on weekdays.
  const commits = index >= 7 && index < 14 ? 0 : index % 7 < 5 ? (index % 5) + 1 : 0;
  return { day, commits };
});

/** A small set of statistics, for tests. Every name in it is invented. */
export function stats(changes: Partial<Stats> = {}): Stats {
  return {
    heatmap: { days: DAYS, total: DAYS.reduce((sum, day) => sum + day.commits, 0) },
    weekly: {
      weeks: WEEKS,
      repos: [
        { repo: 'tidewater/harbor-web', counts: [5, 0, 18] },
        { repo: 'rowan-vale/tinycron', counts: [2, 0, 3] },
        { repo: '', counts: [1, 0, 1] },
      ],
    },
    lines: { weeks: WEEKS, added: [2426, 0, 4491], removed: [687, 0, 1397] },
    activeWeeks: { active: 2, of: 3, longest: { weeks: 1, from: '2026-03-09', to: '2026-03-15' } },
    hours: Array.from({ length: 24 }, (_, hour) =>
      hour >= 9 && hour < 12 ? 10 : hour === 15 ? 4 : 0,
    ),
    languages: [
      { name: 'TypeScript', repos: 4, commits: 60 },
      { name: 'Rust', repos: 1, commits: 20 },
    ],
    cycleTime: {
      medianHours: 18,
      count: 3,
      weeks: [
        { week: WEEKS[0] ?? '', medianHours: 38.5, count: 2 },
        { week: WEEKS[1] ?? '', medianHours: null, count: 0 },
        { week: WEEKS[2] ?? '', medianHours: 5, count: 1 },
      ],
    },
    reviewTurnaround: { medianHours: 3, count: 2 },
    stars: [
      { repo: 'fernhill-labs/quillmark', stars: 2184, forks: 131 },
      { repo: 'rowan-vale/tinycron', stars: 96, forks: 1 },
    ],
    river: { days: [], bands: [], merges: [] },
    ...changes,
  };
}

/** The same shape with nothing in it: a year without a commit. */
export function emptyStats(): Stats {
  return stats({
    heatmap: { days: DAYS.map((day) => ({ ...day, commits: 0 })), total: 0 },
    weekly: { weeks: WEEKS, repos: [] },
    lines: { weeks: WEEKS, added: [0, 0, 0], removed: [0, 0, 0] },
    activeWeeks: { active: 0, of: 3, longest: null },
    hours: Array.from({ length: 24 }, () => 0),
    languages: [],
    cycleTime: { medianHours: null, count: 0, weeks: [] },
    reviewTurnaround: { medianHours: null, count: 0 },
    stars: [],
  });
}
