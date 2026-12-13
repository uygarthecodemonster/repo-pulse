import { describe, expect, it } from 'vitest';
import {
  clone,
  cloneFindings,
  daysAgo,
  finding,
  NOW,
  pr,
  repo,
  run,
  VIEWER,
} from './data.test-support.js';
import { buildNeeds } from './needs.js';
import { buildRepoRows, type RepoRowsInput } from './repo-rows.js';

const rows = (input: Partial<RepoRowsInput>) => {
  const base = {
    repos: [],
    clones: [],
    pullRequests: [],
    runs: [],
    commits: [],
    now: NOW,
    timeZone: 'UTC',
    ...input,
  };
  const needs = input.needs ?? buildNeeds({ viewer: VIEWER, issues: [], ...base });
  return buildRepoRows({ ...base, needs });
};
const commit = (at: string, repoId = 'rowan-vale/atlas-cli') => ({
  repo: repoId,
  oid: at,
  at,
  additions: 1,
  deletions: 1,
});

describe('buildRepoRows', () => {
  it('describes a repository with nothing going on', () => {
    expect(rows({ repos: [repo()] })).toEqual([
      {
        id: 'rowan-vale/atlas-cli',
        owner: 'rowan-vale',
        name: 'atlas-cli',
        url: 'https://github.com/rowan-vale/atlas-cli',
        relation: 'owner',
        isPrivate: false,
        isFork: false,
        upstream: null,
        language: 'Rust',
        health: {
          score: 100,
          grade: 'good',
          reasons: [{ signal: 'activity', points: 0, text: 'Nothing wrong found' }],
        },
        needs: 0,
        urgency: null,
        action: null,
        activity: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        openPullRequests: 3,
        openIssues: 12,
        ci: { state: 'none', branch: 'main', url: null, at: null },
        local: null,
        lastActivityAt: '2026-03-08T18:30:00.000Z',
        stars: 412,
        aside: null,
      },
    ]);
  });

  it('says until when a project is set aside, and counts nothing against it for being quiet', () => {
    const [row] = rows({
      repos: [repo('rowan-vale/atlas-cli', { pushedAt: daysAgo(120) })],
      aside: [{ repo: 'rowan-vale/atlas-cli', until: '2026-03-19' }],
    });
    expect(row?.aside).toEqual({ until: '2026-03-19' });
    expect(row?.health.score).toBe(100);
    expect(rows({ repos: [repo()] })[0]?.aside).toBeNull();
  });

  it('shows the newest run on the default branch, the local clone and what needs the user', () => {
    const [row] = rows({
      repos: [
        repo('tidewater/harbor-web', {
          visibility: 'PRIVATE',
          isFork: true,
          parent: { nameWithOwner: 'up/stream' },
        }),
      ],
      runs: [
        run({ id: 3, head_branch: 'feat/x', conclusion: 'failure' }, 'tidewater/harbor-web'),
        run({ id: 2, conclusion: 'cancelled' }, 'tidewater/harbor-web'),
        run(
          { id: 1, status: 'in_progress', conclusion: null, updated_at: daysAgo(0.1) },
          'tidewater/harbor-web',
        ),
      ],
      clones: [
        clone({ repoId: 'tidewater/harbor-web', path: '/old', lastCommitAt: daysAgo(9) }),
        clone({
          repoId: 'tidewater/harbor-web',
          path: '/new',
          lastCommitAt: daysAgo(0.5),
          branch: 'feat/x',
          changed: 3,
          untracked: 1,
          ahead: 2,
          behind: 1,
          stashes: 1,
          unpushedBranches: ['a', 'b'],
        }),
      ],
      pullRequests: [pr({ mergeable: 'CONFLICTING' })],
    });
    expect(row).toMatchObject({
      relation: 'organization',
      isPrivate: true,
      isFork: true,
      upstream: 'up/stream',
      ci: { state: 'running', branch: 'main', at: daysAgo(0.1) },
      local: {
        path: '/new',
        branch: 'feat/x',
        changed: 3,
        untracked: 1,
        ahead: 2,
        behind: 1,
        stashes: 1,
        unpushedBranches: 2,
      },
      lastActivityAt: daysAgo(0.5),
      needs: 1,
      urgency: 'soon',
      action: { label: 'Open conflicts' },
      health: { score: 90 },
    });
  });

  it('counts the user’s commits per week for twelve weeks, the current week last', () => {
    const commits = [
      commit('2026-03-09T09:00:00Z'),
      commit('2026-03-08T12:00:00Z'),
      commit('2026-03-03T12:00:00Z'),
      commit('2025-12-22T00:00:00Z'),
      commit('2025-12-21T23:00:00Z'),
      commit('2026-03-09T09:00:00Z', 'other/repo'),
    ];
    expect(rows({ repos: [repo()], commits })[0]?.activity).toEqual([
      1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 1,
    ]);
  });

  it('adds a row for a clone with no repository on GitHub', () => {
    const local = clone({
      path: '/code/scratch',
      name: 'scratch',
      repoId: null,
      hasRemote: false,
      changed: 2,
      dirtySince: daysAgo(5),
      lastCommitAt: daysAgo(5),
    });
    expect(rows({ clones: [local] })[0]).toMatchObject({
      id: 'local:/code/scratch',
      owner: null,
      name: 'scratch',
      url: null,
      relation: 'local',
      isPrivate: true,
      language: null,
      openPullRequests: 0,
      ci: { state: 'none', branch: null },
      needs: 1,
      health: { score: 90 },
      stars: 0,
    });
  });

  it('takes a secret in uncommitted work off the health, and shows it as what needs the user', () => {
    const [row] = rows({
      repos: [repo()],
      clones: [clone({ changed: 1 })],
      findings: [
        cloneFindings([finding(), finding({ path: 'src/db.py' }), finding({ secret: false })]),
      ],
    });
    expect(row?.health.reasons[0]).toEqual({
      signal: 'secret',
      points: -40,
      text: '2 secrets in uncommitted work',
    });
    expect(row?.health.score).toBeLessThanOrEqual(60);
    expect(row).toMatchObject({
      needs: 1,
      urgency: 'now',
      action: { label: 'Open in editor', method: 'editor' },
    });

    // Findings that are no secrets cost nothing.
    const [calm] = rows({
      repos: [repo()],
      findings: [cloneFindings([finding({ secret: false })])],
    });
    expect(calm?.health.reasons.map((reason) => reason.signal)).not.toContain('secret');
  });

  it('puts what needs the user first, most urgent first, then the lowest health', () => {
    const repos = [
      repo('a/healthy'),
      repo('a/quiet', { pushedAt: daysAgo(400) }),
      repo('a/soon'),
      repo('a/now'),
      repo('a/also-healthy'),
    ];
    const need = (repoId: string, urgency: 'now' | 'soon') => ({
      id: repoId,
      kind: 'conflict' as const,
      urgency,
      repo: repoId,
      title: '',
      evidence: '',
      risk: '',
      since: daysAgo(1),
      primary: { label: 'Open', method: 'link' as const, target: 'u' },
      more: [],
    });
    const sorted = rows({ repos, needs: [need('a/now', 'now'), need('a/soon', 'soon')] });
    expect(sorted.map((row) => row.name)).toEqual([
      'now',
      'soon',
      'quiet',
      'also-healthy',
      'healthy',
    ]);
  });
});
