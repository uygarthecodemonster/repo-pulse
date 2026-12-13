import {
  compareUrgency,
  type CiRun,
  type CloneFindings,
  type Commit,
  type LocalState,
  type NeedItem,
  type ProjectAside,
  type PullRequest,
  type RepoRow,
  type Repository,
  type TrackedClone,
} from '@repo-pulse/shared';
import { asideFinder } from './aside.js';
import { addDays, localDay, mondayOf } from './calendar.js';
import { secretsByRepo } from './findings.js';
import { scoreHealth } from './health.js';
import { cloneRepoId } from './needs.js';
import { WEEKS } from './stats.js';

export interface RepoRowsInput {
  repos: readonly Repository[];
  clones: readonly TrackedClone[];
  /** The open pull requests that involve the user. */
  pullRequests: readonly PullRequest[];
  /** Newest first. */
  runs: readonly CiRun[];
  commits: readonly Commit[];
  /** Ranked, most urgent first. */
  needs: readonly NeedItem[];
  /** What preflight found in uncommitted work, clone by clone. */
  findings?: readonly CloneFindings[];
  /** The projects the user set aside: being quiet counts nothing against those. */
  aside?: readonly Pick<ProjectAside, 'repo' | 'until'>[];
  now: Date;
  timeZone: string;
}

function group<T>(items: readonly T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
  return groups;
}

const latest = (values: readonly (string | null)[]) =>
  values
    .filter((value) => value !== null)
    .sort()
    .at(-1) ?? null;

function localState(clones: readonly TrackedClone[]): LocalState | null {
  const clone = [...clones].sort((a, b) =>
    (b.lastCommitAt ?? '').localeCompare(a.lastCommitAt ?? ''),
  )[0];
  if (clone === undefined) return null;
  return {
    path: clone.path,
    branch: clone.branch,
    changed: clone.changed,
    untracked: clone.untracked,
    ahead: clone.ahead,
    behind: clone.behind,
    stashes: clone.stashes,
    unpushedBranches: clone.unpushedBranches.length,
  };
}

/**
 * One row per repository, and per clone that has no repository on GitHub.
 * The rows that need the user come first, most urgent first, then the rest
 * by health, lowest first.
 */
export function buildRepoRows({
  repos,
  clones,
  pullRequests,
  runs,
  commits,
  needs,
  findings = [],
  aside = [],
  now,
  timeZone,
}: RepoRowsInput): RepoRow[] {
  const clonesBy = group(clones, cloneRepoId);
  const pullRequestsBy = group(pullRequests, (pr) => pr.repo);
  const runsBy = group(runs, (run) => run.repo);
  const needsBy = group(needs, (need) => need.repo);
  const secretsBy = secretsByRepo(findings);
  const asideOf = asideFinder(aside);

  const firstWeek = addDays(mondayOf(localDay(now, timeZone)), -(WEEKS - 1) * 7);
  const activityBy = new Map<string, number[]>();
  for (const commit of commits) {
    const week = Math.floor(
      (Date.parse(mondayOf(localDay(commit.at, timeZone))) - Date.parse(firstWeek)) /
        (7 * 86_400_000),
    );
    if (week < 0 || week >= WEEKS) continue;
    const weeks = activityBy.get(commit.repo) ?? Array.from({ length: WEEKS }, () => 0);
    weeks[week] = (weeks[week] ?? 0) + 1;
    activityBy.set(commit.repo, weeks);
  }

  const row = (id: string, repo: Repository | null, name: string): RepoRow => {
    const here = clonesBy.get(id) ?? [];
    const repoRuns = runsBy.get(id) ?? [];
    const repoNeeds = needsBy.get(id) ?? [];
    const top = repoNeeds[0];
    const branch = repo?.defaultBranch ?? null;
    const run = repoRuns.find((entry) => entry.branch === branch && entry.state !== 'none');
    const away = asideOf(id);
    return {
      id,
      owner: repo?.owner ?? null,
      name,
      url: repo?.url ?? null,
      relation: repo?.relation ?? 'local',
      isPrivate: repo?.visibility !== 'public',
      isFork: repo?.isFork ?? false,
      upstream: repo?.upstream ?? null,
      language: repo?.language ?? null,
      health: scoreHealth({
        repo,
        clones: here,
        pullRequests: pullRequestsBy.get(id) ?? [],
        runs: repoRuns,
        secrets: secretsBy.get(id) ?? 0,
        aside: away !== null,
        now,
      }),
      needs: repoNeeds.length,
      urgency: top?.urgency ?? null,
      action: top?.primary ?? null,
      activity: activityBy.get(id) ?? Array.from({ length: WEEKS }, () => 0),
      openPullRequests: repo?.openPullRequests ?? 0,
      openIssues: repo?.openIssues ?? 0,
      ci: {
        state: run?.state ?? 'none',
        branch,
        url: run?.url ?? null,
        at: run?.updatedAt ?? null,
      },
      local: localState(here),
      lastActivityAt: latest([repo?.pushedAt ?? null, ...here.map((clone) => clone.lastCommitAt)]),
      stars: repo?.stars ?? 0,
      aside: away === null ? null : { until: away.until },
    };
  };

  const known = new Set(repos.map((repo) => repo.id));
  const localOnly = [...clonesBy.entries()].filter(([id]) => !known.has(id));
  const rows = [
    ...repos.map((repo) => row(repo.id, repo, repo.name)),
    ...localOnly.map(([id, here]) => row(id, null, here[0]?.name ?? id)),
  ];

  return rows.sort(
    (a, b) =>
      Number(b.urgency !== null) - Number(a.urgency !== null) ||
      (a.urgency !== null && b.urgency !== null ? compareUrgency(a.urgency, b.urgency) : 0) ||
      a.health.score - b.health.score ||
      a.name.localeCompare(b.name) ||
      a.id.localeCompare(b.id),
  );
}
