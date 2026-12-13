import type { RepoRow } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { daysAgo, NOW } from '../data/data.test-support.js';
import { paintFor } from './paint.js';
import { findRepo, isBusy, reposLines, repoView } from './repo-view.js';

const view = { now: NOW, width: 200, paint: paintFor(false) };
const before = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();

function row(changes: Partial<RepoRow> = {}): RepoRow {
  return {
    id: 'tidewater/harbor-web',
    owner: 'tidewater',
    name: 'harbor-web',
    url: 'https://github.com/tidewater/harbor-web',
    relation: 'collaborator',
    isPrivate: true,
    isFork: false,
    upstream: null,
    language: 'TypeScript',
    health: { score: 100, grade: 'good', reasons: [{ signal: 'ci', points: 0, text: 'All good' }] },
    needs: 0,
    urgency: null,
    action: null,
    activity: [],
    openPullRequests: 0,
    openIssues: 0,
    ci: { state: 'none', branch: null, url: null, at: null },
    local: null,
    lastActivityAt: daysAgo(90),
    stars: 0,
    aside: null,
    ...changes,
  };
}

describe('rp repos', () => {
  const rows = [
    row({
      needs: 2,
      urgency: 'now',
      ci: { state: 'passing', branch: 'main', url: null, at: daysAgo(1) },
      lastActivityAt: before(120),
    }),
    row({
      id: 'rowan-vale/tinycron',
      name: 'tinycron',
      health: {
        score: 40,
        grade: 'poor',
        reasons: [{ signal: 'ci', points: -30, text: 'CI failing on main' }],
      },
      needs: 1,
      urgency: 'soon',
      ci: { state: 'failing', branch: 'main', url: null, at: daysAgo(2) },
      local: {
        path: '/c',
        branch: 'main',
        changed: 2,
        untracked: 1,
        ahead: 3,
        behind: 1,
        stashes: 0,
        unpushedBranches: 2,
      },
      lastActivityAt: daysAgo(2),
    }),
    row({
      id: 'local:/home/rowan/code/scratch',
      name: 'scratch',
      relation: 'local',
      local: {
        path: '/s',
        branch: 'main',
        changed: 0,
        untracked: 0,
        ahead: null,
        behind: null,
        stashes: 0,
        unpushedBranches: 1,
      },
      lastActivityAt: null,
    }),
    row({ id: 'rowan-vale/old-thing', name: 'old-thing' }),
    row({
      id: 'rowan-vale/recent',
      name: 'recent',
      lastActivityAt: daysAgo(3),
      ci: { state: 'running', branch: 'main', url: null, at: null },
    }),
  ];

  it('shows the repositories where something is going on, and counts the quiet ones', () => {
    expect(reposLines(rows, view, false)).toEqual([
      'Repository            Health  Needs you  On this machine                                        CI       Active',
      'tidewater/harbor-web     100  2 now                                                             Passing      2h',
      'rowan-vale/tinycron       40  1 soon     3 uncommitted, 3 ahead, 1 behind, 2 unpushed branches  Failing      2d',
      'scratch                  100             1 unpushed branch',
      'rowan-vale/recent        100                                                                    Running      3d',
      'And 1 quiet repository: rp repos --all',
    ]);
  });

  it('shows every repository when asked', () => {
    const lines = reposLines(rows, view, true);
    expect(lines).toHaveLength(6);
    expect(lines[4]).toMatch(/^rowan-vale\/old-thing\s+100\s+12w$/);
  });

  it('says a clean clone is clean', () => {
    const clean = row({
      local: {
        path: '/c',
        branch: 'main',
        changed: 0,
        untracked: 0,
        ahead: 0,
        behind: 0,
        stashes: 0,
        unpushedBranches: 0,
      },
    });
    expect(reposLines([clean], view, false)[1]).toMatch(/clean/);
  });

  it('says so when there is nothing to show', () => {
    expect(reposLines([], view, false)).toEqual(['No repositories in the cache yet.']);
    expect(reposLines([row(), row({ id: 'a/b' })], view, false)).toEqual([
      'Nothing is going on.',
      'And 2 quiet repositories: rp repos --all',
    ]);
  });

  it('counts a repository as busy for a need, a clone or recent activity', () => {
    expect(isBusy(row(), NOW)).toBe(false);
    expect(isBusy(row({ needs: 1 }), NOW)).toBe(true);
    expect(isBusy(row({ lastActivityAt: daysAgo(29) }), NOW)).toBe(true);
    expect(isBusy(row({ lastActivityAt: daysAgo(31) }), NOW)).toBe(false);
  });

  it('marks a poor health and a failing build without changing the words', () => {
    const lines = reposLines(rows, { ...view, paint: paintFor(true) }, false);
    expect(lines[2]).toContain('\u001b[1m40\u001b[22m');
    expect(lines[2]).toContain('\u001b[1mFailing\u001b[22m');
    expect(lines[2]).toContain('\u001b[33m1 soon\u001b[39m');
  });
});

describe('finding a repository by what is typed', () => {
  const rows = [
    row(),
    row({ id: 'tidewater/harbor-api', name: 'harbor-api' }),
    row({ id: 'rowan-vale/harbor-web', name: 'harbor-web', owner: 'rowan-vale' }),
    row({ id: 'local:/home/rowan/code/scratch', name: 'scratch', relation: 'local' }),
  ];

  it('takes owner/name, whatever the case', () => {
    expect(findRepo(rows, 'Tidewater/Harbor-Web').row?.id).toBe('tidewater/harbor-web');
  });

  it('takes a name alone when only one repository has it', () => {
    expect(findRepo(rows, 'harbor-api').row?.id).toBe('tidewater/harbor-api');
    expect(findRepo(rows, 'scratch').row?.id).toBe('local:/home/rowan/code/scratch');
  });

  it('takes a part of the name when only one repository has it', () => {
    expect(findRepo(rows, 'api').row?.id).toBe('tidewater/harbor-api');
  });

  it('lists what a name could mean when it is not clear', () => {
    expect(findRepo(rows, 'harbor-web').candidates?.map((entry) => entry.id)).toEqual([
      'tidewater/harbor-web',
      'rowan-vale/harbor-web',
    ]);
    expect(findRepo(rows, 'harbor').candidates).toHaveLength(3);
  });

  it('finds nothing for a name no repository has', () => {
    expect(findRepo(rows, 'nowhere')).toEqual({ candidates: [] });
  });

  it('knows where a repository is in the dashboard', () => {
    expect(repoView('tidewater/harbor-web')).toBe('/repos/tidewater/harbor-web');
    expect(repoView('local:/home/rowan/my code')).toBe('/repos/local%3A/home/rowan/my%20code');
  });
});
