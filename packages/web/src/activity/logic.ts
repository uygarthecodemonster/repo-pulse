import type { FeedEntry, FeedKind } from '@repo-pulse/shared';
import { localDay } from '../overview/logic';

/** The types the feed can be filtered by. Each covers one or more kinds of entry. */
export const FEED_TYPES = [
  { key: 'pushes', label: 'Pushes', kinds: ['push'] },
  { key: 'prs', label: 'Pull requests', kinds: ['pr-opened', 'pr-merged', 'pr-closed'] },
  { key: 'issues', label: 'Issues', kinds: ['issue-opened', 'issue-closed'] },
  { key: 'comments', label: 'Comments', kinds: ['comment', 'review-comment'] },
  { key: 'reviews', label: 'Reviews', kinds: ['review'] },
  { key: 'releases', label: 'Releases', kinds: ['release'] },
  { key: 'ci', label: 'CI results', kinds: ['ci'] },
] as const satisfies readonly { key: string; label: string; kinds: readonly FeedKind[] }[];
export type FeedType = (typeof FEED_TYPES)[number]['key'];

/** What the feed shows, as it is written in the address. */
export interface FeedView {
  repo: string | null;
  types: readonly FeedType[];
  me: boolean;
}

export function readFeedView(params: URLSearchParams): FeedView {
  const asked = (params.get('type') ?? '').split(',');
  return {
    repo: params.get('repo'),
    types: FEED_TYPES.map((type) => type.key).filter((key) => asked.includes(key)),
    me: params.get('me') === '1',
  };
}

export function writeFeedView(view: FeedView): URLSearchParams {
  const params = new URLSearchParams();
  if (view.repo !== null) params.set('repo', view.repo);
  if (view.types.length > 0) params.set('type', view.types.join(','));
  if (view.me) params.set('me', '1');
  return params;
}

export function toggleType(view: FeedView, type: FeedType): FeedView {
  const on = view.types.includes(type)
    ? view.types.filter((key) => key !== type)
    : [...view.types, type];
  return { ...view, types: FEED_TYPES.map((entry) => entry.key).filter((key) => on.includes(key)) };
}

/** The kinds of entry a view asks the server for. None means all of them. */
export function kindsOf(view: FeedView): FeedKind[] {
  return FEED_TYPES.filter((type) => view.types.includes(type.key)).flatMap((type) => [
    ...type.kinds,
  ]);
}

const VERB: Record<FeedKind, string> = {
  push: 'pushed to',
  'pr-opened': 'opened',
  'pr-merged': 'merged',
  'pr-closed': 'closed',
  'issue-opened': 'opened issue',
  'issue-closed': 'closed issue',
  comment: 'commented on',
  review: 'reviewed',
  'review-comment': 'commented on the code of',
  release: 'released',
  ci: 'ran',
};

export interface FeedSentence {
  actor: string;
  verb: string;
  /** The number of the pull request or issue, as `#482`, or null. */
  number: string | null;
  /** What it happened to. A branch is code-like; a title is not. */
  object: string;
  code: boolean;
  /** For a CI result: whether it passed. Null for everything else. */
  passed: boolean | null;
  /** A few more words: a review's verdict, the start of a comment, the size of a push. */
  detail: string | null;
}

/** An entry as a sentence: who did what to what. */
export function sentenceOf(entry: FeedEntry): FeedSentence {
  return {
    actor: entry.actor,
    verb: VERB[entry.kind],
    number: entry.number === null ? null : `#${entry.number}`,
    object: entry.title,
    code: entry.kind === 'push',
    passed: entry.kind === 'ci' ? entry.detail === 'Passed' : null,
    detail: entry.detail,
  };
}

export interface FeedDay {
  day: string;
  label: string;
  entries: FeedEntry[];
}

const DAY = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const DAY_AND_YEAR = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/** The feed in days on the user's calendar, newest first, each with its name. */
export function groupByDay(entries: readonly FeedEntry[], now: Date): FeedDay[] {
  const today = localDay(now);
  const yesterday = localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const days: FeedDay[] = [];
  for (const entry of entries) {
    const at = new Date(entry.at);
    const day = localDay(at);
    let group = days.at(-1);
    if (group?.day !== day) {
      const label =
        day === today
          ? 'Today'
          : day === yesterday
            ? 'Yesterday'
            : (at.getFullYear() === now.getFullYear() ? DAY : DAY_AND_YEAR).format(at);
      group = { day, label, entries: [] };
      days.push(group);
    }
    group.entries.push(entry);
  }
  return days;
}

/**
 * What the reader has seen. While they are reading further down, newer
 * entries wait behind a count instead of pushing the list; `held` is that
 * count, and `shown` is the list as it was.
 */
export interface Seen {
  /** The view the ids belong to. Another view starts afresh. */
  key: string;
  ids: ReadonlySet<string>;
}

export function splitNew(
  entries: readonly FeedEntry[],
  seen: Seen | null,
  key: string,
): { shown: readonly FeedEntry[]; held: number } {
  if (seen?.key !== key) return { shown: entries, held: 0 };
  const shown = entries.filter((entry) => seen.ids.has(entry.id));
  return { shown, held: entries.length - shown.length };
}
