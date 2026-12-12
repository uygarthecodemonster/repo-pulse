import type { RepoRow } from '@repo-pulse/shared';

/** The fixed filters of the Repositories table. Each is a question with a yes or no answer. */
export const REPO_FILTERS = ['needs', 'dirty', 'ci', 'private'] as const;
export type RepoFilter = (typeof REPO_FILTERS)[number];

export const FILTER_LABEL: Record<RepoFilter, string> = {
  needs: 'Needs you',
  dirty: 'Unsaved work',
  ci: 'CI failing',
  private: 'Private',
};

const MATCHES: Record<RepoFilter, (row: RepoRow) => boolean> = {
  needs: (row) => row.needs > 0,
  // Work that exists on this machine only: not committed, or not pushed.
  dirty: (row) =>
    row.local !== null &&
    (row.local.changed > 0 ||
      row.local.untracked > 0 ||
      (row.local.ahead ?? 0) > 0 ||
      row.local.unpushedBranches > 0),
  ci: (row) => row.ci.state === 'failing',
  private: (row) => row.isPrivate,
};

/** The columns the table can be ordered by. Without one, what needs the user comes first. */
export const SORT_KEYS = ['name', 'health', 'activity', 'prs', 'issues', 'last'] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export type SortDirection = 'asc' | 'desc';

/** The direction a column starts in: the one that puts what matters at the top. */
export const FIRST_DIRECTION: Record<SortKey, SortDirection> = {
  name: 'asc',
  health: 'asc',
  activity: 'desc',
  prs: 'desc',
  issues: 'desc',
  last: 'desc',
};

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

const COMPARE: Record<SortKey, (a: RepoRow, b: RepoRow) => number> = {
  name: (a, b) => a.name.localeCompare(b.name),
  health: (a, b) => a.health.score - b.health.score,
  activity: (a, b) => sum(a.activity) - sum(b.activity),
  prs: (a, b) => a.openPullRequests - b.openPullRequests,
  issues: (a, b) => a.openIssues - b.openIssues,
  last: (a, b) => (a.lastActivityAt ?? '').localeCompare(b.lastActivityAt ?? ''),
};

/** What the table shows, as it is written in the address. */
export interface RepoView {
  text: string;
  filters: readonly RepoFilter[];
  sort: SortKey | null;
  direction: SortDirection;
}

export function readView(params: URLSearchParams): RepoView {
  const sort = SORT_KEYS.find((key) => key === params.get('sort')) ?? null;
  const direction = params.get('dir');
  return {
    text: params.get('q') ?? '',
    filters: REPO_FILTERS.filter((filter) => params.get(filter) === '1'),
    sort,
    direction:
      direction === 'asc' || direction === 'desc'
        ? direction
        : sort === null
          ? 'asc'
          : FIRST_DIRECTION[sort],
  };
}

/** The address for a view. What is at its default is left out, so the plain table has a plain address. */
export function writeView(view: RepoView): URLSearchParams {
  const params = new URLSearchParams();
  if (view.text !== '') params.set('q', view.text);
  for (const filter of view.filters) params.set(filter, '1');
  if (view.sort !== null) {
    params.set('sort', view.sort);
    if (view.direction !== FIRST_DIRECTION[view.sort]) params.set('dir', view.direction);
  }
  return params;
}

/** The view after a click on a column: first its own direction, then the other, then back to the default order. */
export function nextSort(view: RepoView, key: SortKey): RepoView {
  if (view.sort !== key) return { ...view, sort: key, direction: FIRST_DIRECTION[key] };
  if (view.direction === FIRST_DIRECTION[key]) {
    return { ...view, direction: view.direction === 'asc' ? 'desc' : 'asc' };
  }
  return { ...view, sort: null, direction: 'asc' };
}

export function toggleFilter(view: RepoView, filter: RepoFilter): RepoView {
  return {
    ...view,
    filters: view.filters.includes(filter)
      ? view.filters.filter((entry) => entry !== filter)
      : REPO_FILTERS.filter((entry) => entry === filter || view.filters.includes(entry)),
  };
}

/** The rows a view shows, in its order. The rows arrive with what needs the user first. */
export function applyView(rows: readonly RepoRow[], view: RepoView): RepoRow[] {
  const words = view.text.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = rows.filter(
    (row) =>
      view.filters.every((filter) => MATCHES[filter](row)) &&
      words.every((word) =>
        `${row.owner ?? ''}/${row.name} ${row.language ?? ''}`.toLowerCase().includes(word),
      ),
  );
  if (view.sort === null) return shown;
  const compare = COMPARE[view.sort];
  const sign = view.direction === 'asc' ? 1 : -1;
  // Equal rows keep the order they came in, so a sort never shuffles them.
  return shown
    .map((row, index) => ({ row, index }))
    .sort((a, b) => sign * compare(a.row, b.row) || a.index - b.index)
    .map((entry) => entry.row);
}

/** How many rows each filter would match, for the number on its button. */
export function filterCounts(rows: readonly RepoRow[]): Record<RepoFilter, number> {
  return Object.fromEntries(
    REPO_FILTERS.map((filter) => [filter, rows.filter(MATCHES[filter]).length]),
  ) as Record<RepoFilter, number>;
}

/** The state of a clone in a few words: what is unsaved, then how it compares with its upstream. */
export function localWords(local: NonNullable<RepoRow['local']>): string[] {
  const parts: string[] = [];
  const changed = local.changed + local.untracked;
  if (changed > 0) parts.push(`${changed} changed`);
  if (local.unpushedBranches > 0) {
    parts.push(
      local.unpushedBranches === 1
        ? '1 branch not pushed'
        : `${local.unpushedBranches} branches not pushed`,
    );
  }
  if ((local.ahead ?? 0) > 0) parts.push(`${local.ahead} to push`);
  if ((local.behind ?? 0) > 0) parts.push(`${local.behind} to pull`);
  if (local.stashes > 0) parts.push(local.stashes === 1 ? '1 stash' : `${local.stashes} stashes`);
  return parts;
}
