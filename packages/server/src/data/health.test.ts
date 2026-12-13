import { describe, expect, it } from 'vitest';
import { clone, daysAgo, NOW, pr, repo, run } from './data.test-support.js';
import { gradeOf, scoreHealth, type HealthInput } from './health.js';

const score = (input: Partial<HealthInput>) =>
  scoreHealth({ repo: repo(), clones: [], pullRequests: [], runs: [], now: NOW, ...input });
const failed = (id: number, branch = 'main') =>
  run({ id, head_branch: branch, conclusion: 'failure' });
const failingChecks = {
  commits: { nodes: [{ commit: { statusCheckRollup: { state: 'FAILURE' } } }] },
};

describe('scoreHealth', () => {
  it('gives 100 and says so when nothing is wrong', () => {
    expect(score({})).toEqual({
      score: 100,
      grade: 'good',
      reasons: [{ signal: 'activity', points: 0, text: 'Nothing wrong found' }],
    });
  });

  it('names passing CI as a reason without changing the score', () => {
    expect(score({ runs: [run()] })).toEqual({
      score: 100,
      grade: 'good',
      reasons: [{ signal: 'ci', points: 0, text: 'CI passing on main' }],
    });
  });

  it('takes 30 for a failing default branch, and nothing for other branches or unfinished runs', () => {
    expect(score({ runs: [failed(2), run({ id: 1 })] })).toMatchObject({
      score: 70,
      grade: 'fair',
      reasons: [{ signal: 'ci', points: -30, text: 'CI failing on main' }],
    });
    const elsewhere = [
      failed(3, 'feat/x'),
      run({ id: 2, status: 'in_progress', conclusion: null }),
    ];
    expect(score({ runs: elsewhere }).score).toBe(100);
    expect(
      score({ repo: repo('rowan-vale/atlas-cli', { defaultBranchRef: null }), runs: [failed(1)] })
        .score,
    ).toBe(100);
  });

  it('takes 10 for each of the user’s pull requests with conflicts or failing checks, up to 20 each', () => {
    const conflict = (id: string) => pr({ id, mergeable: 'CONFLICTING' });
    expect(score({ pullRequests: [conflict('a')] }).reasons).toEqual([
      { signal: 'conflicts', points: -10, text: '1 pull request with conflicts' },
    ]);
    expect(score({ pullRequests: [conflict('a'), conflict('b'), conflict('c')] })).toMatchObject({
      score: 80,
      reasons: [{ points: -20, text: '3 pull requests with conflicts' }],
    });
    expect(
      score({
        pullRequests: [pr(failingChecks), pr({ ...failingChecks, mergeable: 'CONFLICTING' })],
      }),
    ).toMatchObject({
      score: 70,
      reasons: [
        { signal: 'checks', points: -20, text: '2 pull requests with failing checks' },
        { signal: 'conflicts', points: -10 },
      ],
    });
  });

  it('does not count drafts, other people’s pull requests, or ones that ended', () => {
    const ignored = [
      pr({ isDraft: true, mergeable: 'CONFLICTING' }),
      pr({ mergeable: 'CONFLICTING' }, { reviewRequested: true }),
      pr({ mergeable: 'CONFLICTING', state: 'CLOSED', closedAt: daysAgo(1) }),
    ];
    expect(score({ pullRequests: ignored }).score).toBe(100);
  });

  it('takes 5 for each stale pull request, up to 15', () => {
    const stale = (id: string) => pr({ id, updatedAt: daysAgo(20) });
    expect(score({ pullRequests: [stale('a'), pr({ id: 'fresh' })] }).reasons).toEqual([
      {
        signal: 'stale-prs',
        points: -5,
        text: '1 pull request with no activity for 14 days or more',
      },
    ]);
    expect(score({ pullRequests: ['a', 'b', 'c', 'd'].map(stale) }).score).toBe(85);
  });

  it('takes 10 for old uncommitted work and 20 for very old', () => {
    expect(score({ clones: [clone({ changed: 1, dirtySince: daysAgo(2.5) })] }).score).toBe(100);
    expect(score({ clones: [clone({ changed: 1, dirtySince: daysAgo(3) })] }).reasons).toEqual([
      { signal: 'uncommitted', points: -10, text: 'Uncommitted work for 3 days' },
    ]);
    expect(score({ clones: [clone({ changed: 1, dirtySince: daysAgo(14.5) })] })).toMatchObject({
      score: 80,
      reasons: [{ text: 'Uncommitted work for 14 days' }],
    });
  });

  it('takes 10 for unpushed work after a day and 20 after a week, from the oldest clone', () => {
    expect(score({ clones: [clone({ ahead: 1, unpushedSince: daysAgo(1.2) })] }).reasons).toEqual([
      { signal: 'unpushed', points: -10, text: 'Unpushed work for 1 day' },
    ]);
    const two = [
      clone({ ahead: 1, unpushedSince: daysAgo(2) }),
      clone({ ahead: 1, unpushedSince: daysAgo(9) }),
    ];
    expect(score({ clones: two }).reasons).toEqual([
      { signal: 'unpushed', points: -20, text: 'Unpushed work for 9 days' },
    ]);
  });

  it('takes 10 for a merge that stopped half-way', () => {
    expect(score({ clones: [clone({ conflicted: 2 })] }).reasons).toEqual([
      { signal: 'conflicts', points: -10, text: 'A merge stopped half-way in the working tree' },
    ]);
  });

  it('takes a little for being quiet, judged by the latest push or local commit', () => {
    const quiet = (days: number) =>
      score({ repo: repo('rowan-vale/atlas-cli', { pushedAt: daysAgo(days) }) });
    expect(quiet(89).score).toBe(100);
    expect(quiet(90).reasons).toEqual([
      { signal: 'activity', points: -5, text: 'Quiet for 90 days' },
    ]);
    expect(quiet(200).score).toBe(90);
    expect(quiet(400).score).toBe(85);
    const worked = score({
      repo: repo('rowan-vale/atlas-cli', { pushedAt: daysAgo(400) }),
      clones: [clone({ lastCommitAt: daysAgo(3) })],
    });
    expect(worked.score).toBe(100);
    expect(score({ repo: repo('rowan-vale/atlas-cli', { pushedAt: null }) }).score).toBe(100);
  });

  it('does not score a project the user set aside for being quiet', () => {
    const aside = score({
      repo: repo('rowan-vale/atlas-cli', { pushedAt: daysAgo(200) }),
      aside: true,
    });
    expect(aside).toEqual({
      score: 100,
      grade: 'good',
      reasons: [{ signal: 'activity', points: 0, text: 'Nothing wrong found' }],
    });
  });

  it('scores a clone that has no repository on GitHub from its local state alone', () => {
    const local = clone({
      repoId: null,
      changed: 2,
      dirtySince: daysAgo(5),
      lastCommitAt: daysAgo(100),
    });
    expect(score({ repo: null, clones: [local], runs: [failed(1)] })).toMatchObject({
      score: 85,
      reasons: [{ signal: 'uncommitted' }, { signal: 'activity', text: 'Quiet for 100 days' }],
    });
  });

  it('lets a secret outweigh everything, lists the biggest deduction first and stops at zero', () => {
    const worst = score({
      secrets: 2,
      runs: [failed(1)],
      pullRequests: [
        pr({ id: 'a', ...failingChecks, mergeable: 'CONFLICTING' }),
        pr({ id: 'b', ...failingChecks, mergeable: 'CONFLICTING' }),
      ],
      clones: [
        clone({ changed: 1, dirtySince: daysAgo(30), ahead: 1, unpushedSince: daysAgo(30) }),
      ],
    });
    expect(worst.score).toBe(0);
    expect(worst.grade).toBe('poor');
    expect(worst.reasons[0]).toEqual({
      signal: 'secret',
      points: -40,
      text: '2 secrets in uncommitted work',
    });
    expect(worst.reasons.map((reason) => reason.points)).toEqual([-40, -30, -20, -20, -20, -20]);
  });
});

describe('gradeOf', () => {
  it('is good from 80, fair from 50 and poor below', () => {
    expect([100, 80, 79, 50, 49, 0].map(gradeOf)).toEqual([
      'good',
      'good',
      'fair',
      'fair',
      'poor',
      'poor',
    ]);
  });
});
