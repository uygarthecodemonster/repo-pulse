import {
  API_BASE,
  ASIDE_DAYS_MAX,
  ASIDE_REASON_MAX,
  type ApiError,
  type Topic,
} from '@repo-pulse/shared';
import type { Context, Hono } from 'hono';
import { z } from 'zod';
import { text } from '../conductor/text.js';
import { addDays, localDay } from '../data/calendar.js';
import { projectKey } from '../data/last-activity.js';
import { knownProject } from '../data/load-aside.js';
import { clearPause, listPauses, setPause } from '../db/project-pauses.js';
import type { ResolvedSource } from './data.js';

/**
 * A day as `YYYY-MM-DD` that is on the calendar: no 31 April, and no
 * month 13, which makes no date at all and so is checked for first.
 */
const DAY = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((day) => {
    const date = new Date(`${day}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(day);
  });

/**
 * The reason in the user's words, kept as any other text that is shown:
 * on one line, with nothing invisible or reordering in it. It is cut one
 * character past the longest allowed, so that one too long is refused
 * rather than shortened behind the user's back.
 */
const REASON = z
  .string()
  .max(ASIDE_REASON_MAX * 4)
  .transform((value) => text(value, ASIDE_REASON_MAX + 1))
  .refine((value) => value !== '' && Array.from(value).length <= ASIDE_REASON_MAX);

const PROJECT = z.object({ repo: z.string().min(1).max(1000) });
const SET_ASIDE = PROJECT.extend({ reason: REASON, until: DAY, endsOnActivity: z.boolean() });

/**
 * Setting a project aside and taking it up again. Both are kept on this
 * machine only, like a snooze. The last day is on the user's calendar: from
 * today, which a page in a zone behind the server's may still call
 * tomorrow, to {@link ASIDE_DAYS_MAX} days ahead.
 */
export function addAsideRoutes(
  app: Hono,
  { db, now, timeZone }: ResolvedSource,
  changed?: (topics: Topic[]) => void,
): void {
  const bodyOf = async (c: Context): Promise<unknown> => {
    try {
      const body: unknown = await c.req.json();
      return body;
    } catch {
      return null;
    }
  };

  app.post(`${API_BASE}/projects/set-aside`, async (c) => {
    const request = SET_ASIDE.safeParse(await bodyOf(c));
    if (!request.success) return c.json<ApiError>({ error: 'bad_request' }, 400);
    const { repo, reason, until, endsOnActivity } = request.data;
    const at = now();
    const today = localDay(at, timeZone);
    if (until < today || until > addDays(today, ASIDE_DAYS_MAX)) {
      return c.json<ApiError>({ error: 'bad_request' }, 400);
    }
    const id = knownProject(db, repo);
    if (id === null) return c.json<ApiError>({ error: 'not_found' }, 404);
    setPause(db, { repo: id, reason, until, endsOnActivity }, at);
    changed?.(['needs']);
    return c.body(null, 204);
  });

  app.post(`${API_BASE}/projects/resume`, async (c) => {
    const request = PROJECT.safeParse(await bodyOf(c));
    if (!request.success) return c.json<ApiError>({ error: 'bad_request' }, 400);
    const key = projectKey(request.data.repo);
    const pause = listPauses(db).find((entry) => projectKey(entry.repo) === key);
    if (pause === undefined || !clearPause(db, pause.repo)) {
      return c.json<ApiError>({ error: 'not_found' }, 404);
    }
    changed?.(['needs']);
    return c.body(null, 204);
  });
}
