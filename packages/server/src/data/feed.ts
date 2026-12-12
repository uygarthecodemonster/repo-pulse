import type { CiRun, FeedEntry, FeedEvent, FeedKind, Issue, PullRequest } from '@repo-pulse/shared';

export interface FeedInput {
  viewer: string | null;
  /** Newest first. */
  events: readonly FeedEvent[];
  runs: readonly CiRun[];
  /** The pull requests and issues that involve the user. */
  pullRequests: readonly PullRequest[];
  issues: readonly Issue[];
}

export interface FeedFilter {
  repo?: string | null;
  /** Only these kinds. An empty list means all kinds. */
  kinds?: readonly FeedKind[];
  involvesMe?: boolean;
  limit?: number;
}

/**
 * One feed across all repositories, newest first: what GitHub reported as
 * events, and the results of workflow runs, which GitHub does not report as
 * events.
 */
export function buildFeed(
  { viewer, events, runs, pullRequests, issues }: FeedInput,
  { repo = null, kinds = [], involvesMe = false, limit = 200 }: FeedFilter = {},
): FeedEntry[] {
  const me = viewer?.toLowerCase();
  const mine = new Set(
    [...pullRequests, ...issues].map((item) => `${item.repo}#${String(item.number)}`),
  );
  const myBranches = new Set(
    pullRequests.filter((pr) => pr.involvement.mine).map((pr) => `${pr.repo}@${pr.headRef}`),
  );

  const results: FeedEntry[] = runs
    .filter((run) => run.state === 'passing' || run.state === 'failing')
    .map((run) => ({
      id: `ci:${String(run.id)}`,
      kind: 'ci',
      repo: run.repo,
      actor: run.actor ?? 'ghost',
      at: run.updatedAt,
      title: run.branch === null ? run.workflow : `${run.workflow} on ${run.branch}`,
      number: null,
      detail: run.state === 'passing' ? 'Passed' : 'Failed',
      url: run.url,
      involvesMe:
        run.actor?.toLowerCase() === me || myBranches.has(`${run.repo}@${run.branch ?? ''}`),
    }));

  const reported: FeedEntry[] = events.map((event) => ({
    ...event,
    involvesMe:
      event.actor.toLowerCase() === me ||
      (event.number !== null && mine.has(`${event.repo}#${String(event.number)}`)),
  }));

  return [...reported, ...results]
    .filter(
      (entry) =>
        (repo === null || entry.repo === repo) &&
        (kinds.length === 0 || kinds.includes(entry.kind)) &&
        (!involvesMe || entry.involvesMe),
    )
    .sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id))
    .slice(0, Math.max(0, limit));
}
