import type { FeedEvent, MissionResult } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { CONDUCTOR_URL, mission } from '../conductor/conductor.test-support.js';
import { daysAgo, issue, NOW, pr, VIEWER } from './data.test-support.js';
import { buildDone, buildWeek, type DoneInput } from './done.js';
import type { ClearedNeed } from './need-log.js';

// NOW is Monday 9 March 2026, 10:00 UTC. In Amsterdam the week began on Sunday at 23:00 UTC.
const done = (input: Partial<DoneInput>) =>
  buildDone({
    viewer: VIEWER,
    pullRequests: [],
    issues: [],
    events: [],
    cleared: [],
    now: NOW,
    timeZone: 'UTC',
    ...input,
  });
const HOURS_AGO = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000).toISOString();
const merged = (id: string, at: string) => pr({ id, state: 'MERGED', mergedAt: at });
const cleared = (
  id: string,
  kind: ClearedNeed['kind'],
  clearedAt = HOURS_AGO(1),
  title = 'Add idempotency keys',
): ClearedNeed => ({
  id,
  kind,
  repo: 'a/b',
  title,
  clearedAt,
});

describe('buildDone', () => {
  it('lists the user’s pull requests merged this week', () => {
    const items = done({
      pullRequests: [
        merged('this-week', HOURS_AGO(2)),
        merged('last-week', HOURS_AGO(11)),
        pr({ id: 'closed', state: 'CLOSED', closedAt: HOURS_AGO(2) }),
        pr({ id: 'theirs', state: 'MERGED', mergedAt: HOURS_AGO(2) }, { reviewRequested: true }),
      ],
    });
    expect(items).toEqual([
      {
        id: 'merged:this-week',
        kind: 'merged',
        repo: 'tidewater/harbor-web',
        title: 'Migrate checkout form to server actions',
        at: HOURS_AGO(2),
        url: 'https://github.com/tidewater/harbor-web/pull/482',
      },
    ]);
  });

  it('starts the week on Monday in the user’s own time zone', () => {
    const lateSunday = merged('late', '2026-03-08T23:30:00Z');
    expect(done({ pullRequests: [lateSunday] })).toEqual([]);
    expect(done({ pullRequests: [lateSunday], timeZone: 'Europe/Amsterdam' })).toHaveLength(1);
  });

  it('lists the reviews the user gave this week, on other people’s pull requests', () => {
    const review = (state: string, at: string | null, author = 'Rowan-Vale') => ({
      nodes: [
        { author: { login: 'yuki-tan' }, state: 'APPROVED', submittedAt: HOURS_AGO(1) },
        { author: { login: author }, state, submittedAt: at },
      ],
    });
    const items = done({
      pullRequests: [
        pr({ id: 'reviewed', latestReviews: review('APPROVED', HOURS_AGO(3)) }, { reviewed: true }),
        pr({ id: 'old', latestReviews: review('COMMENTED', daysAgo(5)) }, { reviewed: true }),
        pr({ id: 'pending', latestReviews: review('PENDING', null) }, { reviewed: true }),
        pr({ id: 'own', latestReviews: review('COMMENTED', HOURS_AGO(3)) }),
        pr(
          { id: 'other', latestReviews: review('APPROVED', HOURS_AGO(3), 'someone') },
          { reviewRequested: true },
        ),
      ],
    });
    expect(items.map((item) => [item.id, item.at])).toEqual([['reviewed:reviewed', HOURS_AGO(3)]]);
  });

  it('lists the user’s issues closed this week', () => {
    const closed = (id: string, at: string, involvement = {}) =>
      issue({ id, state: 'CLOSED', closedAt: at }, involvement);
    const items = done({
      issues: [
        closed('mine', HOURS_AGO(1), { mine: true }),
        closed('assigned', HOURS_AGO(2), { assigned: true }),
        closed('mentioned', HOURS_AGO(1), { mentioned: true }),
        closed('old', daysAgo(3), { mine: true }),
        issue({ id: 'open' }),
      ],
    });
    expect(items.map((item) => item.id)).toEqual(['closed:mine', 'closed:assigned']);
  });

  it('lists the releases the user published this week', () => {
    const release = (
      id: string,
      actor: string,
      kind: FeedEvent['kind'] = 'release',
    ): FeedEvent => ({
      id,
      kind,
      repo: 'rowan-vale/atlas-cli',
      actor,
      at: HOURS_AGO(4),
      title: 'v2.1.0',
      number: null,
      detail: null,
      url: 'https://github.com/rowan-vale/atlas-cli/releases/tag/v2.1.0',
    });
    const items = done({
      events: [
        release('1', 'rowan-vale'),
        release('2', 'someone'),
        release('3', 'rowan-vale', 'push'),
      ],
    });
    expect(items).toMatchObject([{ id: 'released:1', kind: 'released', title: 'v2.1.0' }]);
  });

  it('lists the problems the user cleared, worded by kind', () => {
    const items = done({
      cleared: [
        cleared('conflict:PR_1', 'conflict'),
        cleared(
          'conflict:clone:C:\\code\\x',
          'conflict',
          HOURS_AGO(2),
          '2 files with merge conflicts',
        ),
        cleared('unpushed:C:\\code\\x', 'unpushed', HOURS_AGO(3), '7 unpushed commits on feat/x'),
        cleared('ci-failing:a/b', 'ci-failing', HOURS_AGO(4), 'CI failing on main'),
        cleared('secret:x', 'secret', HOURS_AGO(5)),
      ],
    });
    expect(items.map((item) => [item.kind, item.title, item.url])).toEqual([
      ['resolved', 'Conflicts resolved: Add idempotency keys', null],
      ['resolved', 'Conflicts resolved', null],
      ['resolved', 'Work pushed', null],
      ['resolved', 'CI passing again', null],
      ['resolved', 'Secret removed', null],
    ]);
  });

  it('does not count a problem that only went away', () => {
    const items = done({
      pullRequests: [merged('PR_merged', daysAgo(20))],
      cleared: [
        cleared('checks-failing:PR_merged', 'checks-failing'),
        cleared('review-requested:PR_2', 'review-requested'),
        cleared('stale-pr:PR_3', 'stale-pr'),
        cleared('conflict:PR_4', 'conflict', daysAgo(3)),
      ],
    });
    expect(items).toEqual([]);
  });

  it('never counts what Conductor waited for as cleared: it is answered there, and named by a mission', () => {
    const items = done({
      cleared: (
        [
          'mission-waiting',
          'mission-failed',
          'mission-stalled',
          'mission-review',
          'mission-capped',
        ] as const
      ).map((kind) => cleared(`${kind}:m-7`, kind, HOURS_AGO(1), 'Payments retry failed')),
    });
    expect(items).toEqual([]);
  });

  it('lists the missions Conductor finished this week whose work was merged or is ready to review', () => {
    const result = (outcome: MissionResult['outcome'], endedAt: string | null): MissionResult => ({
      outcome,
      reason: null,
      gaps: 0,
      branch: null,
      base: null,
      filesChanged: null,
      additions: null,
      deletions: null,
      checks: null,
      spendUsd: null,
      endedAt,
      link: `${CONDUCTOR_URL}/missions/r/result`,
    });
    const finished = (id: string, outcome: MissionResult['outcome'], endedAt: string | null) =>
      mission(id, HOURS_AGO(0), {
        name: `Team ${id}`,
        state: 'completed',
        endedAt: HOURS_AGO(3),
        result: result(outcome, endedAt),
      });
    const items = done({
      missions: [
        finished('merged', 'merged', HOURS_AGO(2)),
        // Without a time of its own, the result ended when the mission did.
        finished('ready', 'ready_to_review', null),
        finished('unmerged', 'closed_unmerged', HOURS_AGO(2)),
        finished('none', null, HOURS_AGO(2)),
        finished('last-week', 'merged', HOURS_AGO(11)),
        mission('failed', HOURS_AGO(0), {
          state: 'failed',
          result: result('merged', HOURS_AGO(2)),
        }),
        mission('no-result', HOURS_AGO(0), { state: 'completed', endedAt: HOURS_AGO(2) }),
      ],
    });
    expect(items).toEqual([
      {
        id: 'mission:merged',
        kind: 'mission',
        repo: 'tidewater/harbor-api',
        title: 'Team merged',
        at: HOURS_AGO(2),
        url: `${CONDUCTOR_URL}/missions/r/result`,
      },
      expect.objectContaining({ id: 'mission:ready', at: HOURS_AGO(3) }),
    ]);
  });

  it('puts the newest first', () => {
    const items = done({
      pullRequests: [
        merged('b', HOURS_AGO(2)),
        merged('a', HOURS_AGO(2)),
        merged('c', HOURS_AGO(1)),
      ],
    });
    expect(items.map((item) => item.id)).toEqual(['merged:c', 'merged:a', 'merged:b']);
  });
});

describe('a week that is not the running one', () => {
  it('lists what was finished in that week only, and draws its seven days', () => {
    const input = {
      pullRequests: [
        merged('this-week', HOURS_AGO(2)),
        merged('last-monday', '2026-03-02T09:00:00Z'),
        merged('last-sunday', '2026-03-08T22:00:00Z'),
        merged('two-weeks', '2026-03-01T22:00:00Z'),
      ],
      week: '2026-03-02',
    };
    const items = done(input);
    expect(items.map((item) => item.id)).toEqual(['merged:last-sunday', 'merged:last-monday']);
    const week = buildWeek(items, [], NOW, 'UTC', '2026-03-02');
    expect(week.map((day) => [day.day, day.merged])).toEqual([
      ['2026-03-02', 1],
      ['2026-03-03', 0],
      ['2026-03-04', 0],
      ['2026-03-05', 0],
      ['2026-03-06', 0],
      ['2026-03-07', 0],
      ['2026-03-08', 1],
    ]);
  });
});

describe('buildWeek', () => {
  it('counts what was done on each day of this week, Monday first', () => {
    const now = new Date('2026-03-12T10:00:00Z');
    const items = buildDone({
      viewer: VIEWER,
      pullRequests: [
        merged('a', '2026-03-09T09:00:00Z'),
        merged('b', '2026-03-11T09:00:00Z'),
        merged('c', '2026-03-11T15:00:00Z'),
      ],
      issues: [],
      events: [],
      cleared: [cleared('conflict:PR_1', 'conflict', '2026-03-11T16:00:00Z')],
      now,
      timeZone: 'UTC',
    });
    const commit = (at: string) => ({ repo: 'a/b', oid: at, at, additions: 1, deletions: 1 });
    const commits = [
      '2026-03-08T12:00:00Z',
      '2026-03-09T12:00:00Z',
      '2026-03-09T13:00:00Z',
      '2026-03-12T08:00:00Z',
    ].map(commit);

    const week = buildWeek(items, commits, now, 'UTC');
    expect(week.map((day) => day.day)).toEqual([
      '2026-03-09',
      '2026-03-10',
      '2026-03-11',
      '2026-03-12',
      '2026-03-13',
      '2026-03-14',
      '2026-03-15',
    ]);
    expect(week[0]).toEqual({
      day: '2026-03-09',
      commits: 2,
      merged: 1,
      reviewed: 0,
      resolved: 0,
      released: 0,
      closed: 0,
      mission: 0,
    });
    expect(week[1]).toMatchObject({ commits: 0, merged: 0 });
    expect(week[2]).toMatchObject({ commits: 0, merged: 2, resolved: 1 });
    expect(week[3]).toMatchObject({ commits: 1 });
  });

  it('counts the missions finished on each day', () => {
    const now = new Date('2026-03-12T12:00:00Z');
    const item = (id: string, at: string) => ({
      id,
      kind: 'mission' as const,
      repo: 'a/b',
      title: id,
      at,
      url: null,
    });
    const week = buildWeek(
      [item('a', '2026-03-10T09:00:00Z'), item('b', '2026-03-10T15:00:00Z')],
      [],
      now,
      'UTC',
    );
    expect(week.map((day) => day.mission)).toEqual([0, 2, 0, 0, 0, 0, 0]);
  });
});
