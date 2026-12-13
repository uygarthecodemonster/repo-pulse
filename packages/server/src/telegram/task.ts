import type { DatabaseSync } from 'node:sqlite';
import type { Config, NeedItem, NeedKind, TelegramState, TelegramStatus } from '@repo-pulse/shared';
import { mondayOf } from '../data/calendar.js';
import { loadNeedsList } from '../data/load-needs.js';
import { loadReview } from '../data/load-review.js';
import { readSyncState, writeSyncState } from '../db/sync-state.js';
import { listRepos } from '../github/repo-store.js';
import { sendMessage, TelegramError } from './client.js';
import { readCredentials, type TelegramCredentials } from './credentials.js';
import { alertText, digestText, weeklyText } from './messages.js';
import { clockOf, digestDue, weeklyDue } from './schedule.js';

/** How often it is looked at whether something is to be sent. */
export const TELEGRAM_SECONDS = 60;
/** How long to wait before looking for the token and the chat again, when they were not found or not accepted. */
export const CREDENTIALS_EVERY_MS = 10 * 60_000;
/** How long something has to be gone before its return is news again. */
export const QUIET_AGAIN_MS = 6 * 60 * 60_000;

const STATE_KEY = 'telegram.state';
const SENT_KEY = 'telegram.lastSentAt';
const DIGEST_KEY = 'telegram.digest.day';
const WEEKLY_KEY = 'telegram.weekly.week';
const SEEN_KEY = 'telegram.alerts.seen';

const STATES: readonly TelegramState[] = [
  'off',
  'waiting',
  'ready',
  'no-credentials',
  'rejected',
  'unreachable',
];

/** How Telegram stands, for the settings page. It names no token and no chat. */
export function readTelegramStatus(db: DatabaseSync, enabled: boolean): TelegramStatus {
  if (!enabled) return { state: 'off', lastSentAt: null };
  const state = readSyncState(db, STATE_KEY);
  const sent = readSyncState(db, SENT_KEY);
  return {
    state: STATES.find((known) => known === state && known !== 'off') ?? 'waiting',
    lastSentAt: typeof sent === 'string' ? sent : null,
  };
}

/**
 * The kinds of need that are sent at once, by the settings that turn them
 * on. A project gone quiet never is: it has been quiet for weeks, so it can
 * wait for the morning's digest, where it is only counted.
 */
export function alertKinds(config: Config['telegram']): NeedKind[] {
  return [
    ...(config.alertSecrets ? (['secret'] as const) : []),
    // Conductor's approvals and questions wait as an agent does, and some expire.
    ...(config.alertAgents ? (['agent-waiting', 'mission-waiting'] as const) : []),
    ...(config.alertFailingCi ? (['checks-failing', 'ci-failing'] as const) : []),
  ];
}

/**
 * What makes an alert the same alert. An agent that waits again after it
 * was answered is news again, and so is a new question in a mission that
 * already asked one, so their key holds since when they wait.
 */
const alertKey = (need: NeedItem) =>
  need.kind === 'agent-waiting' || need.kind === 'mission-waiting'
    ? `${need.id}@${need.since}`
    : need.id;

/**
 * Whether a need is news. A mission's since when is its newest item's, so
 * answering that one moves it back to an older item's: one that was there
 * all along, and that was told of with the newest. So a waiting need is
 * news only when it waits since later than any time it was seen.
 */
function isNews(need: NeedItem, seen: Record<string, string>): boolean {
  const key = alertKey(need);
  if (key in seen) return false;
  if (key === need.id) return true;
  const prefix = `${need.id}@`;
  return !Object.keys(seen).some((known) => {
    if (!known.startsWith(prefix)) return false;
    const since = known.slice(prefix.length);
    return !since.includes('@') && since >= need.since;
  });
}

function readSeen(db: DatabaseSync): Record<string, string> | null {
  const stored = readSyncState(db, SEEN_KEY);
  if (typeof stored !== 'object' || stored === null) return null;
  return Object.fromEntries(
    Object.entries(stored).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string',
    ),
  );
}

export interface TelegramTaskOptions {
  db: DatabaseSync;
  config: Config['telegram'];
  now: () => Date;
  timeZone: string;
  /** Finds the bot's token and chat. */
  credentials?: () => Promise<TelegramCredentials | null>;
  send?: (credentials: TelegramCredentials, text: string) => Promise<void>;
}

/**
 * Sends what is due: an alert about what began to need the user since the
 * last look, the morning digest once a day, the weekly message once on
 * Sunday evening. It only ever sends. What was sent is remembered in the
 * cache, so a restart sends nothing twice.
 *
 * What already needed the user when alerts were first turned on is not
 * news, and neither is what the user put away on the page.
 */
export function createTelegramTask({
  db,
  config,
  now,
  timeZone,
  credentials = () => readCredentials({ env: process.env }),
  send = sendMessage,
}: TelegramTaskOptions): () => Promise<void> {
  let known: TelegramCredentials | null = null;
  let lookedAt = Number.NEGATIVE_INFINITY;
  const kinds = alertKinds(config);

  const setState = (state: TelegramState, at: Date) => {
    if (readSyncState(db, STATE_KEY) !== state) writeSyncState(db, STATE_KEY, state, at);
  };

  const mayName = (): ((repo: string) => boolean) => {
    if (config.namePrivate) return () => true;
    const open = new Set(
      listRepos(db)
        .filter((repo) => repo.visibility === 'public')
        .map((repo) => repo.id),
    );
    return (repo) => open.has(repo);
  };

  return async () => {
    const at = now();
    if (known === null) {
      if (at.getTime() - lookedAt < CREDENTIALS_EVERY_MS) return;
      lookedAt = at.getTime();
      known = await credentials();
      if (known === null) {
        setState('no-credentials', at);
        return;
      }
      // A token that was not accepted stays "not accepted" until a message gets through.
      if (readSyncState(db, STATE_KEY) !== 'rejected') setState('ready', at);
    }
    const using = known;

    /** Sends one message, and says whether it got through. */
    const deliver = async (text: string): Promise<boolean> => {
      try {
        await send(using, text);
      } catch (error) {
        if (!(error instanceof TelegramError)) throw error;
        setState(error.rejected ? 'rejected' : 'unreachable', at);
        // What was not accepted is looked for again later: the user may have put it right.
        if (error.rejected) known = null;
        return false;
      }
      setState('ready', at);
      writeSyncState(db, SENT_KEY, at.toISOString(), at);
      return true;
    };

    const clock = clockOf(at, timeZone);
    const digest =
      config.digest && digestDue(clock, config.digestTime, readSyncState(db, DIGEST_KEY));
    const weekly =
      config.weeklyReview && weeklyDue(clock, config.weeklyTime, readSyncState(db, WEEKLY_KEY));
    if (kinds.length === 0 && !digest && !weekly) return;

    const needs = loadNeedsList(db, at, null, timeZone).needs;
    const named = mayName();

    if (kinds.length > 0) {
      const present = needs.filter((need) => kinds.includes(need.kind));
      const seen = readSeen(db);
      const fresh = seen === null ? [] : present.filter((need) => isNews(need, seen));
      if (fresh.length > 0 && !(await deliver(alertText(fresh, { named })))) return;
      const stamp = at.toISOString();
      const kept = Object.entries(seen ?? {}).filter(
        ([, last]) => at.getTime() - Date.parse(last) <= QUIET_AGAIN_MS,
      );
      writeSyncState(
        db,
        SEEN_KEY,
        {
          ...Object.fromEntries(kept),
          ...Object.fromEntries(present.map((need) => [alertKey(need), stamp])),
        },
        at,
      );
    }

    if (digest) {
      if (!(await deliver(digestText(needs, { named, now: at, timeZone })))) return;
      writeSyncState(db, DIGEST_KEY, clock.day, at);
    }

    if (weekly) {
      const review = loadReview(db, at, timeZone);
      if (!(await deliver(weeklyText(review, { named, now: at, timeZone })))) return;
      writeSyncState(db, WEEKLY_KEY, mondayOf(clock.day), at);
    }
  };
}
