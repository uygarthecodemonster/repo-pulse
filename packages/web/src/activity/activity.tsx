import { ArrowUp } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { cn } from '../lib/cn';
import { useNow } from '../lib/now';
import { useActivity, useRepos } from '../lib/queries';
import { plural } from '../lib/time';
import { Button } from '../ui/button';
import { FeedRow } from './feed-row';
import {
  FEED_TYPES,
  groupByDay,
  kindsOf,
  readFeedView,
  splitNew,
  toggleType,
  writeFeedView,
  type FeedView,
  type Seen,
} from './logic';

const CHIP =
  'flex h-8 cursor-pointer items-center rounded-md border px-2 text-sm transition-colors duration-100';
const chip = (on: boolean) =>
  cn(
    CHIP,
    on
      ? 'border-fg bg-selected font-medium text-fg'
      : 'border-line text-muted hover:border-line-strong hover:text-fg',
  );

/** True while the reader is further down the page than its top. */
function useScrolled(): boolean {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const listener = () => {
      setScrolled(window.scrollY > 80);
    };
    window.addEventListener('scroll', listener, { passive: true });
    return () => {
      window.removeEventListener('scroll', listener);
    };
  }, []);
  return scrolled;
}

/**
 * One feed of everything that happened, across all repositories, newest
 * first and grouped by day. The filters are in the address. What arrives
 * while the reader is further down waits behind a count, so the list never
 * moves under them.
 */
export function ActivityPage() {
  const [params, setParams] = useSearchParams();
  const view = readFeedView(params);
  const key = params.toString();
  const feed = useActivity({ repo: view.repo, kinds: kindsOf(view), me: view.me });
  const repos = useRepos().data?.repos ?? [];
  const now = useNow();
  const scrolled = useScrolled();
  const [seen, setSeen] = useState<Seen | null>(null);
  /** What was on the page when it was opened: anything else arrived live, and is tinted as it comes in. */
  const [first, setFirst] = useState<Seen | null>(null);

  const entries = feed.data?.entries;
  // While the answer for a new filter is on its way, the list of the old one stays on the page.
  const settled = entries !== undefined && !feed.isPlaceholderData;
  const { shown, held } = settled
    ? splitNew(entries, seen, key)
    : { shown: entries ?? [], held: 0 };
  const accept = () => {
    if (settled) setSeen({ key, ids: new Set(entries.map((entry) => entry.id)) });
  };
  // At the top of the page, or in a view not seen yet, what arrives is shown at once.
  if (settled && (seen?.key !== key || (held > 0 && !scrolled))) accept();
  if (settled && first?.key !== key)
    setFirst({ key, ids: new Set(entries.map((entry) => entry.id)) });

  const set = (next: FeedView) => {
    setParams(writeFeedView(next), { replace: true });
  };
  const days = groupByDay(shown, now);
  const filtering = view.repo !== null || view.types.length > 0 || view.me;

  return (
    <>
      <header className="mb-3 flex flex-wrap items-end gap-x-6 gap-y-2">
        <div className="mr-auto">
          <h1 className="text-xl font-semibold tracking-[-0.01em]">Activity</h1>
          <p className="text-sm text-muted">
            {entries === undefined
              ? 'Reading the cache'
              : `${plural(shown.length, 'entry', 'entries')}${filtering ? ' with this filter' : ', newest first'}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Repository"
            value={view.repo ?? ''}
            className="h-8 max-w-56 cursor-pointer rounded-md border border-line bg-surface px-2 text-sm hover:border-line-strong"
            onChange={(event) => {
              set({ ...view, repo: event.target.value === '' ? null : event.target.value });
            }}
          >
            <option value="">All repositories</option>
            {[...repos]
              .filter((repo) => repo.relation !== 'local')
              .sort((a, b) => a.id.localeCompare(b.id))
              .map((repo) => (
                <option key={repo.id} value={repo.id}>
                  {repo.id}
                </option>
              ))}
          </select>
          {FEED_TYPES.map((type) => (
            <button
              key={type.key}
              type="button"
              aria-pressed={view.types.includes(type.key)}
              className={chip(view.types.includes(type.key))}
              onClick={() => {
                set(toggleType(view, type.key));
              }}
            >
              {type.label}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={view.me}
            className={chip(view.me)}
            onClick={() => {
              set({ ...view, me: !view.me });
            }}
          >
            Involves me
          </button>
        </div>
      </header>

      {held > 0 && (
        <div className="sticky top-2 z-10 mb-2 flex justify-center">
          <Button
            icon={ArrowUp}
            className="shadow-popover"
            onClick={() => {
              accept();
              window.scrollTo({ top: 0 });
            }}
          >
            {held} new
          </Button>
        </div>
      )}

      {entries === undefined ? (
        feed.isError ? (
          <p className="py-12 text-muted">
            repo-pulse is not answering. This page fills in by itself when it is back.
          </p>
        ) : (
          <div aria-busy="true" aria-label="Loading the activity">
            {Array.from({ length: 14 }, (_, index) => (
              <div key={index} className="h-9 border-b border-line-subtle" />
            ))}
          </div>
        )
      ) : days.length === 0 ? (
        <div className="grid justify-items-start gap-2 py-12">
          <p className="text-muted">
            {filtering
              ? 'Nothing in the feed matches this filter.'
              : 'Nothing has happened yet. Pushes, pull requests, comments, reviews, releases and CI results appear here after the first sync.'}
          </p>
          {filtering && (
            <Button
              onClick={() => {
                set({ repo: null, types: [], me: false });
              }}
            >
              Clear the filter
            </Button>
          )}
        </div>
      ) : (
        days.map((day) => (
          <section key={day.day} aria-labelledby={`day-${day.day}`} className="mb-4">
            <h2
              id={`day-${day.day}`}
              className="border-b border-line px-2 pb-1 text-sm font-semibold"
            >
              {day.label}
              <span className="ml-2 font-normal text-muted">{day.entries.length}</span>
            </h2>
            <ul>
              {day.entries.map((entry) => (
                <FeedRow
                  key={entry.id}
                  entry={entry}
                  now={now}
                  showRepo={view.repo === null}
                  fresh={first?.key === key && !first.ids.has(entry.id)}
                />
              ))}
            </ul>
          </section>
        ))
      )}
    </>
  );
}
