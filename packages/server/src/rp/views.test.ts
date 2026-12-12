import type { NeedItem } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { clone, daysAgo, NOW } from '../data/data.test-support.js';
import { paintFor } from './paint.js';
import {
  age,
  ciLines,
  failingCi,
  needsLines,
  repoName,
  summaryLines,
  unpushedClones,
  unpushedLines,
  type Summary,
} from './views.js';

const view = { now: NOW, width: 200, paint: paintFor(false) };
const before = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();

function need(changes: Partial<NeedItem> = {}): NeedItem {
  return {
    id: 'review-requested:tidewater/harbor-web#412',
    kind: 'review-requested',
    urgency: 'now',
    repo: 'tidewater/harbor-web',
    title: 'Migrate checkout form to server actions',
    evidence: 'Review requested 4 days ago',
    risk: 'Someone is waiting for you.',
    since: daysAgo(4),
    primary: {
      label: 'Review changes',
      method: 'link',
      target: 'https://github.com/tidewater/harbor-web/pull/412/files',
    },
    more: [],
    ...changes,
  };
}

const summary = (changes: Partial<Summary> = {}): Summary => ({
  needs: 0,
  now: 0,
  unpushedRepos: 0,
  failingCiRepos: 0,
  lastSyncAt: before(1),
  ...changes,
});

describe('age', () => {
  it('is short, in the largest unit that fits', () => {
    expect(age(before(0), NOW)).toBe('now');
    expect(age(before(5), NOW)).toBe('5m');
    expect(age(before(60), NOW)).toBe('1h');
    expect(age(before(47 * 60), NOW)).toBe('47h');
    expect(age(daysAgo(2), NOW)).toBe('2d');
    expect(age(daysAgo(13), NOW)).toBe('13d');
    expect(age(daysAgo(21), NOW)).toBe('3w');
  });

  it('is empty for what has no time, and never negative', () => {
    expect(age(null, NOW)).toBe('');
    expect(age(new Date(NOW.getTime() + 60_000).toISOString(), NOW)).toBe('now');
  });
});

describe('repoName', () => {
  it('is owner/name, or the folder of a clone that has no repository', () => {
    expect(repoName('tidewater/harbor-web')).toBe('tidewater/harbor-web');
    expect(repoName('local:C:\\code\\scratch')).toBe('scratch');
    expect(repoName('local:/home/rowan/code/scratch')).toBe('scratch');
  });
});

describe('the summary', () => {
  it('names what needs you, unpushed work and failing CI in one line', () => {
    expect(
      summaryLines(
        summary({ needs: 3, now: 1, unpushedRepos: 2, failingCiRepos: 1 }),
        NOW,
        view.paint,
      ),
    ).toEqual(['3 need you · 2 repos with unpushed work · CI failing in 1']);
  });

  it('uses the singular, and leaves out what is zero', () => {
    expect(summaryLines(summary({ needs: 1, unpushedRepos: 1 }), NOW, view.paint)).toEqual([
      '1 needs you · 1 repo with unpushed work',
    ]);
    expect(summaryLines(summary({ failingCiRepos: 2 }), NOW, view.paint)).toEqual([
      'CI failing in 2',
    ]);
  });

  it('says so when nothing needs you', () => {
    expect(summaryLines(summary(), NOW, view.paint)).toEqual(['Nothing needs you.']);
  });

  it('adds a second line only when the data is old or was never fetched', () => {
    expect(summaryLines(summary({ lastSyncAt: before(14) }), NOW, view.paint)).toHaveLength(1);
    expect(summaryLines(summary({ needs: 2, lastSyncAt: before(180) }), NOW, view.paint)).toEqual([
      '2 need you',
      'Last synced 3h ago. Is repo-pulse running? Check: repo-pulse status',
    ]);
    expect(summaryLines(summary({ lastSyncAt: null }), NOW, view.paint)).toEqual([
      'Nothing needs you.',
      'Nothing has been fetched from GitHub yet. Check: repo-pulse status',
    ]);
  });

  it('is bold only when something has to be done now', () => {
    const paint = paintFor(true);
    expect(summaryLines(summary({ needs: 2, now: 1 }), NOW, paint)[0]).toBe(
      '\u001b[1m2 need you\u001b[22m',
    );
    expect(summaryLines(summary({ needs: 2 }), NOW, paint)[0]).toBe('2 need you');
  });
});

describe('rp needs', () => {
  it('lists what needs you with how long and the next step', () => {
    const needs = [
      need(),
      need({
        urgency: 'soon',
        repo: 'rowan-vale/tinycron',
        title: 'CI failing on main',
        since: daysAgo(2),
      }),
      need({
        urgency: 'later',
        repo: 'local:/home/rowan/code/scratch',
        title: 'Old stash',
        since: daysAgo(30),
      }),
    ];
    expect(needsLines(needs, view)).toEqual([
      'When   Repository            What                                     For  Next step',
      'Now    tidewater/harbor-web  Migrate checkout form to server actions   4d  Review changes',
      'Soon   rowan-vale/tinycron   CI failing on main                        2d  Review changes',
      'Later  scratch               Old stash                                 4w  Review changes',
    ]);
  });

  it('leaves the repository out where it is said already', () => {
    expect(needsLines([need()], view, false)[0]).toBe(
      'When  What                                     For  Next step',
    );
  });

  it('colours the urgency and links the next step in a terminal, with the words unchanged', () => {
    const lines = needsLines([need()], { ...view, paint: paintFor(true) });
    expect(lines[1]).toContain('\u001b[31mNow\u001b[39m');
    expect(lines[1]).toContain(
      '\u001b]8;;https://github.com/tidewater/harbor-web/pull/412/files\u001b\\Review changes\u001b]8;;\u001b\\',
    );
    const copy = need({
      primary: { label: 'Copy push command', method: 'copy', target: 'git push' },
    });
    expect(needsLines([copy], { ...view, paint: paintFor(true) })[1]).toMatch(/Copy push command$/);
  });

  it('says so when nothing needs you', () => {
    expect(needsLines([], view)).toEqual(['Nothing needs you.']);
  });
});

describe('rp ci', () => {
  const needs = [
    need(),
    need({
      kind: 'checks-failing',
      urgency: 'soon',
      repo: 'tidewater/harbor-api',
      title: 'Add idempotency keys',
      evidence: 'Integration failed',
      since: before(300),
      primary: {
        label: 'Open failing run',
        method: 'link',
        target: 'https://github.com/x/y/actions/runs/1',
      },
    }),
    need({
      kind: 'ci-failing',
      repo: 'rowan-vale/tinycron',
      title: 'CI failing on main',
      evidence: 'CI failed.',
    }),
  ];

  it('is the failing builds among what needs you', () => {
    expect(failingCi(needs).map((entry) => entry.kind)).toEqual(['checks-failing', 'ci-failing']);
    expect(ciLines(failingCi(needs), view)).toEqual([
      'Repository            What                  Failing             For  Next step',
      'tidewater/harbor-api  Add idempotency keys  Integration failed   5h  Open failing run',
      'rowan-vale/tinycron   CI failing on main    CI failed.           4d  Review changes',
    ]);
  });

  it('says so when no build is failing', () => {
    expect(ciLines([], view)).toEqual(['No failing CI.']);
  });
});

describe('rp unpushed', () => {
  const clones = [
    clone(),
    clone({
      path: '/home/rowan/code/notes',
      repoId: 'rowan-vale/notes',
      branch: 'feat/sync',
      ahead: 3,
      changed: 4,
      untracked: 2,
      unpushedSince: before(300),
    }),
    clone({
      path: '/home/rowan/code/ledger',
      repoId: 'rowan-vale/ledger',
      branch: null,
      ahead: null,
      unpushedBranches: ['feat/csv', 'spike'],
      unpushedSince: daysAgo(9),
    }),
    clone({ path: '/home/rowan/code/dirty', repoId: 'rowan-vale/dirty', changed: 5 }),
  ];

  it('is the clones with commits that are on no remote, the longest waiting first', () => {
    expect(unpushedClones(clones)).toEqual([
      {
        repo: 'rowan-vale/ledger',
        path: '/home/rowan/code/ledger',
        branch: null,
        ahead: 0,
        branches: ['feat/csv', 'spike'],
        uncommitted: 0,
        since: daysAgo(9),
      },
      {
        repo: 'rowan-vale/notes',
        path: '/home/rowan/code/notes',
        branch: 'feat/sync',
        ahead: 3,
        branches: [],
        uncommitted: 6,
        since: before(300),
      },
    ]);
  });

  it('shows them as a table', () => {
    expect(unpushedLines(unpushedClones(clones), view)).toEqual([
      'Repository         Branch      Ahead  Only here        Uncommitted  For  Folder',
      'rowan-vale/ledger  (detached)         feat/csv, spike                9d  /home/rowan/code/ledger',
      'rowan-vale/notes   feat/sync       3                             6   5h  /home/rowan/code/notes',
    ]);
  });

  it('says so when everything is pushed', () => {
    expect(unpushedLines([], view)).toEqual(['Everything committed here is pushed.']);
  });
});
