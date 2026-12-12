import type { FeedEntry, FeedKind } from '@repo-pulse/shared';

let next = 1;

/** An entry of the activity feed, for tests. Every name in it is invented. */
export function feedEntry(kind: FeedKind, changes: Partial<FeedEntry> = {}): FeedEntry {
  const repo = changes.repo ?? 'tidewater/harbor-api';
  const number = changes.number ?? null;
  return {
    id: `entry-${next++}`,
    kind,
    repo,
    actor: 'rowan-vale',
    at: '2026-03-12T10:00:00.000Z',
    title: kind === 'push' ? 'main' : 'A change',
    number,
    detail: null,
    url: `https://github.com/${repo}${number === null ? '' : `/pull/${number}`}`,
    involvesMe: true,
    ...changes,
  };
}
