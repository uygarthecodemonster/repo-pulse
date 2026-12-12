import { describe, expect, it } from 'vitest';
import { feedEntry } from '../activity/activity.test-support';
import {
  branchesOf,
  byFile,
  ciTrend,
  cloneWords,
  findingHref,
  findingsWords,
  peopleOf,
  standingOf,
  weekStarts,
} from './logic';
import { ciRun, clone, finding, pullRequest, secret } from './repo.test-support';

describe('standingOf', () => {
  it('names the one thing that decides what happens next, the most blocking first', () => {
    const all = {
      mergeable: 'conflicting',
      checks: 'failing',
      reviewDecision: 'changes-requested',
      isDraft: true,
    } as const;
    expect(standingOf(pullRequest(1, all))).toEqual({ glyph: 'warn', text: 'Conflicts with main' });
    expect(standingOf(pullRequest(1, { ...all, mergeable: 'mergeable' }))).toEqual({
      glyph: 'fail',
      text: 'Checks failing',
    });
    expect(
      standingOf(pullRequest(1, { reviewDecision: 'changes-requested', isDraft: true })).text,
    ).toBe('Changes requested');
    expect(standingOf(pullRequest(1, { isDraft: true, checks: 'running' })).text).toBe('Draft');
    expect(standingOf(pullRequest(1, { checks: 'running', reviewDecision: 'approved' }))).toEqual({
      glyph: 'run',
      text: 'Checks running',
    });
    expect(standingOf(pullRequest(1, { reviewDecision: 'approved' }))).toEqual({
      glyph: 'ok',
      text: 'Approved',
    });
  });

  it('says a pull request waits for review when one is required or was asked for', () => {
    const waiting = { glyph: 'wait', text: 'Waiting for review' };
    expect(standingOf(pullRequest(1, { reviewDecision: 'review-required' }))).toEqual(waiting);
    expect(standingOf(pullRequest(1, { requestedReviewers: ['yuki-tan'] }))).toEqual(waiting);
    expect(standingOf(pullRequest(1))).toEqual({ glyph: 'none', text: 'Open' });
  });
});

describe('cloneWords', () => {
  it('says nothing about a clean, pushed clone', () => {
    expect(cloneWords(clone())).toEqual([]);
    expect(cloneWords(clone({ ahead: null, behind: null }))).toEqual([]);
  });

  it('lists what differs, what could be lost first', () => {
    expect(
      cloneWords(
        clone({
          conflicted: 1,
          changed: 5,
          staged: 2,
          untracked: 3,
          ahead: 4,
          behind: 1,
          stashes: 2,
        }),
      ),
    ).toEqual([
      '1 in conflict',
      '5 changed, 2 staged',
      '3 untracked',
      '4 to push',
      '1 to pull',
      '2 stashes',
    ]);
    expect(cloneWords(clone({ changed: 1, stashes: 1 }))).toEqual(['1 changed', '1 stash']);
  });
});

describe('branchesOf', () => {
  it('lists each branch once, with all that is known of it, what is at risk first', () => {
    const branches = branchesOf({
      clones: [
        clone({ branch: 'feat/csv-import', unpushedBranches: ['feat/csv-import', 'spike/ofx'] }),
        clone({ path: '/home/rowan/code/harbor-api-2', branch: null }),
      ],
      pullRequests: [
        pullRequest(12, { headRef: 'feat/idempotency-keys', title: 'Add idempotency keys' }),
        pullRequest(13, { headRef: 'feat/csv-import' }),
        pullRequest(14, { headRef: 'feat/idempotency-keys' }),
        pullRequest(9, { headRef: 'old/merged', state: 'merged' }),
      ],
    });
    expect(branches).toEqual([
      {
        name: 'feat/csv-import',
        checkedOut: true,
        localOnly: true,
        pullRequest: {
          number: 13,
          url: 'https://github.com/tidewater/harbor-api/pull/13',
          title: 'Change 13',
        },
      },
      { name: 'spike/ofx', checkedOut: false, localOnly: true, pullRequest: null },
      {
        name: 'feat/idempotency-keys',
        checkedOut: false,
        localOnly: false,
        pullRequest: {
          number: 12,
          url: 'https://github.com/tidewater/harbor-api/pull/12',
          title: 'Add idempotency keys',
        },
      },
    ]);
  });

  it('puts a checked-out branch before one that is only a pull request', () => {
    const names = branchesOf({
      clones: [clone()],
      pullRequests: [pullRequest(1, { headRef: 'a' })],
    }).map((branch) => branch.name);
    expect(names).toEqual(['main', 'a']);
  });
});

describe('peopleOf', () => {
  it('counts the entries of each person, the most active first, then the most recent', () => {
    const at = (hour: number) => `2026-03-12T${String(hour).padStart(2, '0')}:00:00.000Z`;
    expect(
      peopleOf([
        feedEntry('push', { actor: 'yuki-tan', at: at(12) }),
        feedEntry('push', { actor: 'rowan-vale', at: at(11) }),
        feedEntry('comment', { actor: 'imani-o', at: at(10) }),
        feedEntry('review', { actor: 'rowan-vale', at: at(9) }),
      ]),
    ).toEqual([
      { login: 'rowan-vale', count: 2, lastAt: at(11) },
      { login: 'yuki-tan', count: 1, lastAt: at(12) },
      { login: 'imani-o', count: 1, lastAt: at(10) },
    ]);
    expect(peopleOf([])).toEqual([]);
  });
});

describe('ciTrend', () => {
  /** Runs with these durations, given oldest first as they are read on the chart. */
  const runs = (...seconds: (number | null)[]) =>
    seconds.map((durationSeconds, index) => ciRun(index + 1, { durationSeconds })).reverse();

  it('draws finished runs oldest first, and leaves out those still running or without a time', () => {
    const trend = ciTrend([
      ciRun(5, { state: 'running', durationSeconds: null, conclusion: null }),
      ciRun(4, { state: 'failing', durationSeconds: 90 }),
      ciRun(3, { durationSeconds: null }),
      ciRun(2, { durationSeconds: 210 }),
      ciRun(1, { durationSeconds: 200 }),
    ]);
    expect(trend.bars.map((bar) => [bar.id, bar.seconds, bar.failed])).toEqual([
      [1, 200, false],
      [2, 210, false],
      [4, 90, true],
    ]);
    expect(trend).toMatchObject({ median: 200, latest: 90, failed: 1, direction: null });
  });

  it('says slower, faster or steady by comparing the newer half with the older half', () => {
    expect(ciTrend(runs(100, 100, 100, 150, 160, 170)).direction).toBe('slower');
    expect(ciTrend(runs(200, 200, 200, 150, 160, 150)).direction).toBe('faster');
    expect(ciTrend(runs(200, 210, 190, 200, 215, 205)).direction).toBe('steady');
    // With an odd count the middle run belongs to neither half.
    expect(ciTrend(runs(100, 100, 100, 9999, 200, 200, 200)).direction).toBe('slower');
  });

  it('does not call a trend from a handful of runs, or from none', () => {
    expect(ciTrend(runs(100, 100, 300, 300, 300)).direction).toBeNull();
    expect(ciTrend([])).toEqual({
      bars: [],
      median: null,
      latest: null,
      direction: null,
      failed: 0,
    });
  });

  it('keeps the newest runs when there are more than fit', () => {
    const trend = ciTrend(runs(1, 2, 3, 4, 5, 6, 7, 8), 4);
    expect(trend.bars.map((bar) => bar.seconds)).toEqual([5, 6, 7, 8]);
    expect(trend.median).toBe(6.5);
  });
});

describe('weekStarts', () => {
  it('gives the Monday of each week, oldest first, ending with this week', () => {
    // Thursday 12 March 2026.
    const weeks = weekStarts(new Date(2026, 2, 12, 15), 3);
    expect(weeks).toHaveLength(3);
    expect(weeks.map((week) => week.replace(/\D/g, ''))).toEqual(['23', '2', '9']);
    // A Monday is the start of its own week, and a Sunday belongs to the week before it ends.
    expect(weekStarts(new Date(2026, 2, 9, 0), 1)[0]?.replace(/\D/g, '')).toBe('9');
    expect(weekStarts(new Date(2026, 2, 15, 23), 1)[0]?.replace(/\D/g, '')).toBe('9');
  });
});

describe('what preflight found', () => {
  it('is grouped by file, in the order the files first appear', () => {
    const files = byFile([
      secret(),
      finding({ line: 41 }),
      secret({ line: 9 }),
      finding({ line: 77 }),
    ]);
    expect(files.map((file) => [file.path, file.findings.map((entry) => entry.line)])).toEqual([
      ['config/deploy.env', [3, 9]],
      ['src/orders.py', [41, 77]],
    ]);
    expect(byFile([])).toEqual([]);
  });

  it('opens a finding’s file in the editor, on its line when it has one', () => {
    expect(findingHref('/home/rowan/code/harbor-api', { path: 'src/my app.py', line: 12 })).toBe(
      'vscode://file//home/rowan/code/harbor-api/src/my%20app.py:12',
    );
    expect(findingHref('C:\\code\\harbor-api\\', { path: 'data/dump.bin', line: null })).toBe(
      'vscode://file/C:/code/harbor-api/data/dump.bin',
    );
  });

  it('is counted in words, the secrets on their own', () => {
    expect(findingsWords([finding()])).toBe('1 finding');
    expect(findingsWords([finding(), finding()])).toBe('2 findings');
    expect(findingsWords([secret()])).toBe('1 secret');
    expect(findingsWords([secret(), secret(), finding()])).toBe('2 secrets, 1 other finding');
    expect(findingsWords([secret(), finding(), finding()])).toBe('1 secret, 2 other findings');
  });
});
