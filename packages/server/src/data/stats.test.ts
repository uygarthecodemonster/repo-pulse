import type { Commit } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { pr, repo, VIEWER } from './data.test-support.js';
import { activeWeeksFrom, buildStats, median, TOP_REPOS, type StatsInput } from './stats.js';

// Thursday 12 March 2026. The current week began on Monday 9 March.
const NOW = new Date('2026-03-12T10:00:00.000Z');
const commit = (at: string, repoId = 'a/one', additions = 10, deletions = 4): Commit => ({
  repo: repoId,
  oid: `${repoId}@${at}`,
  at,
  additions,
  deletions,
});
const stats = (input: Partial<StatsInput>) =>
  buildStats({
    viewer: VIEWER,
    commits: [],
    pullRequests: [],
    repos: [],
    now: NOW,
    timeZone: 'UTC',
    ...input,
  });

describe('median', () => {
  it('is the middle value, or the mean of the two middle ones', () => {
    expect(median([])).toBeNull();
    expect(median([5])).toBe(5);
    expect(median([9, 1, 5])).toBe(5);
    expect(median([1, 2, 3, 10])).toBe(2.5);
  });
});

describe('buildStats', () => {
  it('covers 53 weeks that start on a Monday and end today, also with nothing to count', () => {
    const empty = stats({});
    expect(empty.heatmap.days[0]).toEqual({ day: '2025-03-10', commits: 0 });
    expect(empty.heatmap.days.at(-1)).toEqual({ day: '2026-03-12', commits: 0 });
    expect(empty.heatmap.days).toHaveLength(52 * 7 + 4);
    expect(empty).toMatchObject({
      heatmap: { total: 0 },
      activeWeeks: { active: 0, of: 53, longest: null },
      weekly: { repos: [] },
      languages: [],
      cycleTime: { medianHours: null, count: 0 },
      reviewTurnaround: { medianHours: null, count: 0 },
      stars: [],
      river: { bands: [], merges: [] },
    });
    expect(empty.hours).toEqual(Array.from({ length: 24 }, () => 0));
    expect(empty.weekly.weeks).toHaveLength(12);
    expect(empty.weekly.weeks[0]).toBe('2025-12-22');
    expect(empty.weekly.weeks.at(-1)).toBe('2026-03-09');
    expect(empty.river.days[0]).toBe('2025-12-22');
    expect(empty.river.days.at(-1)).toBe('2026-03-12');
  });

  it('counts commits per day and per hour on the user’s own clock', () => {
    const commits = [
      commit('2026-03-11T23:30:00Z'),
      commit('2026-03-12T08:00:00Z'),
      commit('2024-01-01T08:00:00Z'),
    ];
    const utc = stats({ commits });
    expect(utc.heatmap.total).toBe(2);
    expect(utc.heatmap.days.at(-2)).toEqual({ day: '2026-03-11', commits: 1 });
    expect([utc.hours[23], utc.hours[8]]).toEqual([1, 1]);

    const amsterdam = stats({ commits, timeZone: 'Europe/Amsterdam' });
    expect(amsterdam.heatmap.days.at(-1)).toEqual({ day: '2026-03-12', commits: 2 });
    expect([amsterdam.hours[0], amsterdam.hours[9]]).toEqual([1, 1]);
  });

  it('counts the weeks with a commit and finds the longest run of them, as history', () => {
    const commits = ['2026-01-05', '2026-01-14', '2026-01-25', '2026-02-10', '2026-03-12'].map(
      (day) => commit(`${day}T12:00:00Z`),
    );
    expect(stats({ commits }).activeWeeks).toEqual({
      active: 5,
      of: 53,
      longest: { weeks: 3, from: '2026-01-05', to: '2026-01-25' },
    });
  });

  it('finds the same active weeks from the times of the commits alone', () => {
    const times = [
      '2026-01-05T12:00:00Z',
      '2026-01-14T12:00:00Z',
      '2026-01-25T12:00:00Z',
      // Sunday night in UTC is already Monday in Amsterdam: the week it counts for follows the clock.
      '2026-02-15T23:30:00Z',
      // Long before the year that is shown.
      '2024-06-01T12:00:00Z',
    ];
    expect(activeWeeksFrom(times, NOW, 'UTC')).toEqual({
      active: 4,
      of: 53,
      longest: { weeks: 3, from: '2026-01-05', to: '2026-01-25' },
    });
    expect(activeWeeksFrom(times, NOW, 'UTC')).toEqual(
      stats({ commits: times.map((at) => commit(at)) }).activeWeeks,
    );
    const amsterdam = stats({
      commits: times.map((at) => commit(at)),
      timeZone: 'Europe/Amsterdam',
    }).activeWeeks;
    expect(activeWeeksFrom(times, NOW, 'Europe/Amsterdam')).toEqual(amsterdam);
    expect(activeWeeksFrom([], NOW, 'UTC')).toEqual({ active: 0, of: 53, longest: null });
  });

  it('gives each of the busiest repositories a series and adds the rest together', () => {
    const commits = [
      ...Array.from({ length: TOP_REPOS + 2 }, (_, index) =>
        commit('2026-03-10T12:00:00Z', `a/repo-${String(index)}`),
      ),
      commit('2026-03-03T12:00:00Z', 'a/repo-0'),
      commit('2026-03-12T09:00:00Z', 'a/repo-1'),
      commit('2025-06-01T12:00:00Z', 'a/long-ago'),
    ];
    const { weekly, river } = stats({ commits });
    expect(weekly.repos.map((entry) => entry.repo)).toEqual([
      'a/repo-0',
      'a/repo-1',
      'a/repo-2',
      'a/repo-3',
      'a/repo-4',
      'a/repo-5',
      '',
    ]);
    expect(weekly.repos[0]?.counts.slice(-2)).toEqual([1, 1]);
    expect(weekly.repos[1]?.counts.slice(-2)).toEqual([0, 2]);
    expect(weekly.repos.at(-1)?.counts.slice(-2)).toEqual([0, 2]);

    expect(river.days).toHaveLength(11 * 7 + 4);
    expect(river.bands).toHaveLength(TOP_REPOS + 1);
    expect(river.bands[1]?.counts.slice(-3)).toEqual([1, 0, 1]);
  });

  it('adds up lines added and removed per week', () => {
    const commits = [
      commit('2026-03-10T12:00:00Z', 'a/one', 100, 40),
      commit('2026-03-11T12:00:00Z', 'a/two', 5, 1),
      commit('2026-03-02T12:00:00Z', 'a/one', 7, 3),
    ];
    const { lines } = stats({ commits });
    expect(lines.added.slice(-2)).toEqual([7, 105]);
    expect(lines.removed.slice(-2)).toEqual([3, 41]);
  });

  it('groups repositories and the year’s commits by main language', () => {
    const repos = [
      repo('a/one', { primaryLanguage: { name: 'Rust' } }),
      repo('a/two', { primaryLanguage: { name: 'Go' } }),
      repo('a/three', { primaryLanguage: { name: 'Go' } }),
      repo('a/four', { primaryLanguage: null }),
    ];
    const commits = [
      commit('2026-03-10T12:00:00Z', 'a/one'),
      commit('2026-03-10T13:00:00Z', 'a/one'),
      commit('2026-03-10T12:00:00Z', 'a/two'),
    ];
    expect(stats({ repos, commits }).languages).toEqual([
      { name: 'Rust', repos: 1, commits: 2 },
      { name: 'Go', repos: 2, commits: 1 },
    ]);
  });

  it('measures the user’s pull requests from opened to merged, overall and per week', () => {
    const merged = (id: string, createdAt: string, mergedAt: string) =>
      pr({ id, state: 'MERGED', createdAt, mergedAt });
    const pullRequests = [
      merged('a', '2026-03-09T00:00:00Z', '2026-03-09T12:00:00Z'),
      merged('b', '2026-03-08T00:00:00Z', '2026-03-10T00:00:00Z'),
      merged('c', '2026-03-01T00:00:00Z', '2026-03-02T06:00:00Z'),
      pr({ id: 'open' }),
      pr({ id: 'theirs', state: 'MERGED', mergedAt: '2026-03-10T00:00:00Z' }, { reviewed: true }),
    ];
    const result = stats({ pullRequests });
    expect(result.cycleTime).toMatchObject({ medianHours: 30, count: 3 });
    expect(result.cycleTime.weeks.slice(-2)).toEqual([
      { week: '2026-03-02', medianHours: 30, count: 1 },
      { week: '2026-03-09', medianHours: 30, count: 2 },
    ]);
    expect(result.cycleTime.weeks[0]).toEqual({ week: '2025-12-22', medianHours: null, count: 0 });
    expect(result.river.merges).toEqual([
      { repo: 'tidewater/harbor-web', day: '2026-03-02' },
      { repo: 'tidewater/harbor-web', day: '2026-03-09' },
      { repo: 'tidewater/harbor-web', day: '2026-03-10' },
    ]);
  });

  it('measures how long others waited for the user’s review', () => {
    const reviewed = (
      id: string,
      asked: string | null,
      at: string | null,
      createdAt = '2026-03-01T00:00:00Z',
    ) =>
      pr(
        {
          id,
          createdAt,
          timelineItems: {
            nodes:
              asked === null ? [] : [{ createdAt: asked, requestedReviewer: { login: VIEWER } }],
          },
          latestReviews: {
            nodes: [{ author: { login: VIEWER }, state: 'APPROVED', submittedAt: at }],
          },
        },
        { reviewed: true },
      );
    const pullRequests = [
      reviewed('asked', '2026-03-05T00:00:00Z', '2026-03-05T06:00:00Z'),
      reviewed('unasked', null, '2026-03-01T10:00:00Z'),
      reviewed('asked-again-later', '2026-03-09T00:00:00Z', '2026-03-02T00:00:00Z'),
      reviewed('pending', null, null),
      pr({
        id: 'mine',
        latestReviews: {
          nodes: [
            { author: { login: VIEWER }, state: 'COMMENTED', submittedAt: '2026-03-05T06:00:00Z' },
          ],
        },
      }),
    ];
    expect(stats({ pullRequests }).reviewTurnaround).toEqual({ medianHours: 10, count: 3 });
    expect(stats({ pullRequests, viewer: null }).reviewTurnaround.count).toBe(0);
  });

  it('lists public repositories by stars, without forks and without the unstarred', () => {
    const repos = [
      repo('a/small', { stargazerCount: 3, forkCount: 9 }),
      repo('a/big', { stargazerCount: 412, forkCount: 31 }),
      repo('a/private', { stargazerCount: 99, visibility: 'PRIVATE' }),
      repo('a/fork', { stargazerCount: 50, isFork: true }),
      repo('a/none', { stargazerCount: 0, forkCount: 0 }),
    ];
    expect(stats({ repos }).stars).toEqual([
      { repo: 'a/big', stars: 412, forks: 31 },
      { repo: 'a/small', stars: 3, forks: 9 },
    ]);
  });
});
