import type { SyncStatus } from '@repo-pulse/shared';
import { RefreshCw } from 'lucide-react';
import { CONDUCTOR_WORDS, conductorMeaning } from '../lib/conductor';
import { useLink, type Link } from '../lib/live';
import { useNow } from '../lib/now';
import { useNeedActions, useStatus } from '../lib/queries';
import { ageWords, exact } from '../lib/time';
import { IconButton } from '../ui/button';
import { Glyph, type GlyphKind } from '../ui/glyph';
import { Tip } from '../ui/tooltip';

const CLOCK = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });

/** "12s ago" under a minute, then the usual words. */
function since(at: string, now: Date): string {
  const seconds = Math.max(0, Math.round((now.getTime() - Date.parse(at)) / 1000));
  return seconds < 60 ? `${seconds}s ago` : ageWords(at, now);
}

export interface Freshness {
  glyph: GlyphKind;
  /** The words always on screen. */
  text: string;
  /** More, one hover away: what is wrong and what to do, then the budget. */
  detail: string[];
  /** A muted note beside the text while Conductor cannot be read, or null. Never a warning. */
  conductor: string | null;
}

/**
 * What the header says of Conductor: a muted note while something is in
 * the way, and its age one hover away. Conductor not running is a normal
 * state, so it never turns the mark into a warning; the settings page
 * says the rest.
 */
export function describeConductor(
  conductor: SyncStatus['conductor'],
  now: Date,
): { note: string | null; detail: string[] } {
  if (conductor === null || conductor.state === 'off') return { note: null, detail: [] };
  const { state, readAt } = conductor;
  if (state === 'connected') {
    return { note: null, detail: readAt === null ? [] : [`Conductor read ${since(readAt, now)}.`] };
  }
  if (state === 'connecting') return { note: null, detail: ['Connecting to Conductor.'] };
  return {
    note: CONDUCTOR_WORDS[state].header,
    detail: [
      conductorMeaning(conductor),
      readAt === null
        ? 'Nothing has been read from Conductor yet.'
        : `Last read from Conductor ${since(readAt, now)}.`,
      'Settings has the details.',
    ],
  };
}

/** How fresh the data is, in words. A problem is said plainly, with the age of what is shown. */
export function describeFreshness(
  status: SyncStatus | undefined,
  link: Link,
  now: Date,
): Freshness {
  if (link === 'lost') {
    return {
      glyph: 'none',
      text: 'repo-pulse is not answering',
      detail: ['The page shows what it last loaded.', 'Start it again with "repo-pulse start".'],
      conductor: null,
    };
  }
  if (status === undefined)
    return { glyph: 'none', text: 'Connecting', detail: [], conductor: null };

  const from =
    status.lastSyncAt === null ? 'No data yet' : `Data from ${since(status.lastSyncAt, now)}`;
  const retry =
    status.retryAt === null ? [] : [`Next try at ${CLOCK.format(new Date(status.retryAt))}.`];
  const budgets = status.budgets.map(
    (budget) =>
      `GitHub ${budget.resource}: ${budget.remaining.toLocaleString('en')} of ${budget.limit.toLocaleString('en')} requests left, refilled at ${CLOCK.format(new Date(budget.resetAt))}.`,
  );
  const stale = status.tasks
    .filter((task) => !task.ok)
    .map((task) => `The ${task.name} sync failed last time, so that part may be out of date.`);
  const problem = status.problem === null ? [] : [status.problem];
  const synced = status.lastSyncAt === null ? [] : [`Last synced ${exact(status.lastSyncAt)}.`];
  const { note: conductor, detail: aboutConductor } = describeConductor(status.conductor, now);
  const detail = [...problem, ...retry, ...stale, ...synced, ...aboutConductor, ...budgets];

  switch (status.state) {
    case 'offline':
      return { glyph: 'warn', text: `Offline. ${from}`, detail, conductor };
    case 'rate-limited':
      return { glyph: 'warn', text: `GitHub limit reached. ${from}`, detail, conductor };
    case 'signed-out':
      return { glyph: 'warn', text: 'Not signed in to GitHub', detail, conductor };
    case 'syncing':
      return { glyph: 'run', text: 'Syncing', detail, conductor };
    case 'starting':
      return { glyph: 'run', text: 'Starting', detail, conductor };
    case 'idle':
      return status.lastSyncAt === null
        ? { glyph: 'none', text: 'Not synced yet', detail, conductor }
        : {
            glyph: stale.length > 0 ? 'warn' : 'ok',
            text: `Synced ${since(status.lastSyncAt, now)}`,
            detail,
            conductor,
          };
  }
}

/** Always on screen: how old the data is, with the GitHub budget one hover away. */
export function FreshnessMark() {
  const status = useStatus().data;
  const link = useLink();
  const now = useNow(5000);
  const { syncNow } = useNeedActions();
  const { glyph, text, detail, conductor } = describeFreshness(status, link, now);
  const busy = status?.state === 'syncing' || status?.state === 'starting';

  return (
    <div className="flex min-w-0 items-center gap-1 text-sm text-muted">
      <Tip
        side="bottom"
        text={
          detail.length === 0 ? null : (
            <span className="grid gap-1">
              {detail.map((line) => (
                <span key={line}>{line}</span>
              ))}
            </span>
          )
        }
      >
        {/* Focusable, so that the detail can be reached from the keyboard too. */}
        {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
        <span tabIndex={0} className="flex min-w-0 items-center gap-2 rounded-md px-1">
          <Glyph kind={glyph} size={12} />
          <span
            className={
              glyph === 'warn' || link === 'lost' ? 'truncate font-medium text-fg' : 'truncate'
            }
          >
            {text}
          </span>
          {/* Muted and inline, from the status the header already has, so nothing moves when it loads.
              In a tight header it gives way long before the sync time does. */}
          {conductor !== null && (
            <span className="shrink-100 truncate max-sm:hidden">
              <span aria-hidden="true">· </span>
              {conductor}
            </span>
          )}
        </span>
      </Tip>
      <IconButton
        icon={RefreshCw}
        label="Sync now"
        className="max-sm:hidden"
        disabled={busy || link === 'lost'}
        onClick={() => void syncNow()}
      />
    </div>
  );
}
