import type { FeedEntry } from '@repo-pulse/shared';
import { Link } from 'react-router';
import { cn } from '../lib/cn';
import { shortName } from '../overview/logic';
import { repoPath } from '../repos/marks';
import { Age } from '../ui/age';
import { Glyph } from '../ui/glyph';
import { FEED_ICON, Icon } from '../ui/icons';
import { sentenceOf } from './logic';

export interface FeedRowProps {
  entry: FeedEntry;
  now: Date;
  /** Left out where every row is in the same repository. */
  showRepo?: boolean;
  /** True for a row that arrived while the page was open: it is tinted for a moment. */
  fresh?: boolean;
}

/** One thing that happened, as a sentence: its kind, who did what to what, where and when. */
export function FeedRow({ entry, now, showRepo = true, fresh = false }: FeedRowProps) {
  const { actor, verb, number, object, code, passed, detail } = sentenceOf(entry);
  return (
    <li
      className={cn(
        'flex min-h-9 items-center gap-x-3 border-b border-line-subtle px-2 py-1.5 max-sm:flex-wrap max-sm:items-start',
        fresh && 'fresh',
      )}
    >
      <span className="flex-none text-muted max-sm:pt-0.5">
        <Icon icon={FEED_ICON[entry.kind]} />
      </span>
      {/* On a phone the sentence wraps, and a word longer than the screen, an address, breaks. */}
      <p className="min-w-0 flex-1 sm:truncate max-sm:[overflow-wrap:anywhere]">
        <span className="font-medium">{actor}</span> <span className="text-muted">{verb}</span>{' '}
        <a href={entry.url} target="_blank" rel="noopener noreferrer" className="hover:underline">
          {number !== null && <span className="text-muted">{number}</span>}
          {number !== null && ' '}
          {code ? <span className="mono">{object}</span> : object}
        </a>
        {passed !== null && (
          <span className="ml-2 inline-flex items-center gap-1 align-middle">
            <Glyph kind={passed ? 'ok' : 'fail'} size={14} />
            <span className={passed ? 'text-muted' : 'font-medium'}>
              {passed ? 'Passed' : 'Failed'}
            </span>
          </span>
        )}
        {passed === null && detail !== null && (
          <span className="ml-2 text-sm text-muted">{detail}</span>
        )}
      </p>
      {showRepo && (
        <Link
          to={repoPath(entry.repo)}
          className="flex-none text-sm text-muted hover:text-fg hover:underline max-sm:order-last max-sm:basis-full max-sm:pl-7"
        >
          <span className="mono">{shortName(entry.repo)}</span>
        </Link>
      )}
      <Age at={entry.at} now={now} className="min-w-[30px] text-right" />
    </li>
  );
}
