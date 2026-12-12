import type { DatabaseSync } from 'node:sqlite';
import type { Involvement } from '@repo-pulse/shared';
import { inTransaction } from '../db/rows.js';
import type { GitHubClient } from './client.js';
import { eachPage } from './pages.js';
import {
  endedSearches,
  mapIssue,
  mapPullRequest,
  OPEN_SEARCHES,
  WORK_NODES_QUERY,
  WORK_SEARCH_QUERY,
  type IssueNode,
  type PullRequestNode,
  type WorkNode,
  type WorkPage,
  type WorkSearch,
} from './work-query.js';
import {
  listIssues,
  listPullRequests,
  removeWork,
  removeWorkClosedBefore,
  saveWork,
  type WorkItem,
} from './work-store.js';

export interface WorkSyncResult {
  /** How many items the searches found. */
  found: number;
  /** The ids of items that are new or differ from what was cached. */
  changed: string[];
  /** The ids of items that were dropped from the cache. */
  removed: string[];
}

const NOTHING: Involvement = {
  mine: false,
  reviewRequested: false,
  assigned: false,
  mentioned: false,
  reviewed: false,
};

/**
 * Fetches every open pull request and issue that involves the user. An item
 * that was open in the cache and is in no search any more is looked up by
 * id: if it was merged or closed it is kept as ended, and if it is still
 * open it no longer involves the user and is dropped.
 *
 * Nothing is written until every request has succeeded.
 */
export async function syncOpenWork(
  db: DatabaseSync,
  github: GitHubClient,
  now: () => Date = () => new Date(),
): Promise<WorkSyncResult> {
  const found = await runSearches(github, OPEN_SEARCHES, now);
  const cached = cachedItems(db);

  const missing = [...cached.values()]
    .filter(({ item }) => item.state === 'open' && !found.has(item.id))
    .map(({ item }) => item.id);
  const removed: string[] = [];
  for (let start = 0; start < missing.length; start += 50) {
    const ids = missing.slice(start, start + 50);
    const data = await github.graphql<{ nodes: WorkNode[] }>(WORK_NODES_QUERY, { ids });
    const ended = new Map<string, WorkItem>();
    for (const node of data.nodes) {
      const previous = isWork(node) ? cached.get(node.id) : undefined;
      if (previous === undefined || !isWork(node)) continue;
      const item = mapNode(node, previous.item.involvement, now());
      if (item.item.state !== 'open') ended.set(item.item.id, item);
    }
    for (const id of ids) {
      const item = ended.get(id);
      if (item === undefined) removed.push(id);
      else found.set(id, item);
    }
  }

  return store(db, found, cached, removed);
}

/**
 * Fetches what was merged or closed since `since`, for "done this week" and
 * for the statistics, and forgets what ended before that.
 */
export async function syncEndedWork(
  db: DatabaseSync,
  github: GitHubClient,
  since: Date,
  now: () => Date = () => new Date(),
): Promise<WorkSyncResult> {
  const found = await runSearches(github, endedSearches(since.toISOString().slice(0, 10)), now);
  const cached = cachedItems(db);
  for (const [id, { kind, item }] of found) {
    // An item that was open in the cache keeps how it involved the user.
    const previous = cached.get(id)?.item.involvement ?? NOTHING;
    const involvement = combine(previous, item.involvement);
    found.set(id, { kind, item: { ...item, involvement } } as WorkItem);
  }
  const result = store(db, found, cached, []);
  removeWorkClosedBefore(db, since);
  return result;
}

async function runSearches(
  github: GitHubClient,
  searches: readonly WorkSearch[],
  now: () => Date,
): Promise<Map<string, WorkItem>> {
  const found = new Map<string, WorkItem>();
  for (const search of searches) {
    await eachPage(async (cursor) => {
      const data = await github.graphql<{ search: WorkPage }>(WORK_SEARCH_QUERY, {
        q: search.q,
        cursor,
      });
      for (const node of data.search.nodes) {
        if (!isWork(node)) continue;
        const earlier = found.get(node.id)?.item.involvement ?? NOTHING;
        const involvement = { ...earlier, [search.involvement]: true };
        found.set(node.id, mapNode(node, involvement, now()));
      }
      return data.search.pageInfo;
    });
  }
  return found;
}

function isWork(node: WorkNode): node is PullRequestNode | IssueNode {
  return node !== null && (node.__typename === 'PullRequest' || node.__typename === 'Issue');
}

function mapNode(node: PullRequestNode | IssueNode, involvement: Involvement, now: Date): WorkItem {
  return node.__typename === 'PullRequest'
    ? { kind: 'pr', item: mapPullRequest(node, involvement, now) }
    : { kind: 'issue', item: mapIssue(node, involvement, now) };
}

function combine(a: Involvement, b: Involvement): Involvement {
  return {
    mine: a.mine || b.mine,
    reviewRequested: a.reviewRequested || b.reviewRequested,
    assigned: a.assigned || b.assigned,
    mentioned: a.mentioned || b.mentioned,
    reviewed: a.reviewed || b.reviewed,
  };
}

function cachedItems(db: DatabaseSync): Map<string, WorkItem> {
  const items = new Map<string, WorkItem>();
  for (const item of listPullRequests(db)) items.set(item.id, { kind: 'pr', item });
  for (const item of listIssues(db)) items.set(item.id, { kind: 'issue', item });
  return items;
}

function store(
  db: DatabaseSync,
  found: Map<string, WorkItem>,
  cached: Map<string, WorkItem>,
  removed: string[],
): WorkSyncResult {
  const changed = [...found.values()]
    .filter(({ item }) => fingerprint(cached.get(item.id)?.item) !== fingerprint(item))
    .map(({ item }) => item.id);
  inTransaction(db, () => {
    saveWork(db, [...found.values()]);
    removeWork(db, removed);
  });
  return { found: found.size, changed: changed.sort(), removed: removed.sort() };
}

/** An item as text, without the time it was fetched, so two fetches can be compared. */
function fingerprint(item: WorkItem['item'] | undefined): string {
  return item === undefined ? '' : JSON.stringify({ ...item, syncedAt: null });
}
