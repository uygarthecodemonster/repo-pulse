import type { DatabaseSync } from 'node:sqlite';
import type { LiveEvent, Topic } from '@repo-pulse/shared';
import type { Bus } from '../sync/bus.js';
import { systemTimeZone } from './calendar.js';
import { recordNeeds, removeClearedBefore, type NeedChanges } from './need-log.js';
import { loadNeeds } from './overview.js';

export interface TrackOptions {
  db: DatabaseSync;
  bus: Bus<LiveEvent>;
  now?: () => Date;
  /** The user's time zone; the machine's unless said. */
  timeZone?: string;
  /** Told what started and stopped needing the user, each time something did. */
  onChange?: (changes: NeedChanges) => void;
  onError?: (error: unknown) => void;
}

/** The kinds of data a need can come from. */
const SOURCES: readonly Topic[] = [
  'clones',
  'repos',
  'work',
  'ci',
  'agents',
  'findings',
  'conductor',
];
/** How long a cleared problem is remembered. */
export const KEEP_CLEARED_DAYS = 90;

/**
 * Keeps the log of needs up to date: looks once at the start, then again
 * each time the sync reports a change a need can come from. Call the
 * returned function to stop.
 *
 * What is found at the start is the baseline, and is not reported as a
 * change: a problem that was already there when repo-pulse started is not
 * news.
 */
export function trackNeeds({
  db,
  bus,
  now = () => new Date(),
  timeZone = systemTimeZone(),
  onChange,
  onError,
}: TrackOptions): () => void {
  const look = (report: boolean) => {
    try {
      const at = now();
      const changes = recordNeeds(db, loadNeeds(db, at, timeZone), at);
      if (report && changes.appeared.length + changes.cleared.length > 0) onChange?.(changes);
    } catch (error) {
      onError?.(error);
    }
  };

  try {
    removeClearedBefore(db, new Date(now().getTime() - KEEP_CLEARED_DAYS * 24 * 60 * 60 * 1000));
  } catch (error) {
    onError?.(error);
  }
  look(false);
  return bus.subscribe((event) => {
    if (event.type === 'changed' && event.topics.some((topic) => SOURCES.includes(topic)))
      look(true);
  });
}
