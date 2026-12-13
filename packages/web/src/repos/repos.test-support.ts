import type { CheckState, RepoRow, Urgency } from '@repo-pulse/shared';

export interface RowOptions {
  needs?: number;
  urgency?: Urgency | null;
  /** The health score; the grade follows from it. */
  health?: number;
  isPrivate?: boolean;
  isFork?: boolean;
  /** The total of the twelve weeks, put in the last week. */
  activity?: number;
  prs?: number;
  issues?: number;
  ci?: CheckState;
  /** A clone on this machine, with what differs from a clean one. */
  local?: Partial<NonNullable<RepoRow['local']>> | null;
  language?: string | null;
  lastActivityAt?: string | null;
  stars?: number;
}

/** A row of the Repositories table, for tests. Every name in it is invented. */
export function repoRow(id: string, options: RowOptions = {}): RepoRow {
  const [owner = '', name = ''] = id.split('/');
  const score = options.health ?? 100;
  const needs = options.needs ?? 0;
  return {
    id,
    owner,
    name,
    url: `https://github.com/${id}`,
    relation: 'owner',
    isPrivate: options.isPrivate ?? false,
    isFork: options.isFork ?? false,
    upstream: options.isFork === true ? `upstream-org/${name}` : null,
    language: options.language === undefined ? 'TypeScript' : options.language,
    health: {
      score,
      grade: score >= 80 ? 'good' : score >= 50 ? 'fair' : 'poor',
      reasons:
        score === 100
          ? [{ signal: 'ci', points: 0, text: 'CI passing on main' }]
          : [
              { signal: 'ci', points: score - 100, text: 'CI failing on main' },
              { signal: 'activity', points: 0, text: 'Active this month' },
            ],
    },
    needs,
    urgency: options.urgency ?? (needs > 0 ? 'soon' : null),
    action:
      needs > 0
        ? {
            label: 'Review changes',
            method: 'link',
            target: `https://github.com/${id}/pull/1/files`,
          }
        : null,
    activity: [...Array.from({ length: 11 }, () => 0), options.activity ?? 0],
    openPullRequests: options.prs ?? 0,
    openIssues: options.issues ?? 0,
    ci: {
      state: options.ci ?? 'passing',
      branch: 'main',
      url: `https://github.com/${id}/actions/runs/1`,
      at: '2026-03-12T10:00:00.000Z',
    },
    local:
      options.local === undefined || options.local === null
        ? null
        : {
            path: `/home/rowan/code/${name}`,
            branch: 'main',
            changed: 0,
            untracked: 0,
            ahead: 0,
            behind: 0,
            stashes: 0,
            unpushedBranches: 0,
            ...options.local,
          },
    lastActivityAt:
      options.lastActivityAt === undefined ? '2026-03-10T10:00:00.000Z' : options.lastActivityAt,
    stars: options.stars ?? 0,
    aside: null,
  };
}
