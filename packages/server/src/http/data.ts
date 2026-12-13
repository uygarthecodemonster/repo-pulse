import type { DatabaseSync } from 'node:sqlite';
import {
  API_BASE,
  type ApiError,
  type NeedItem,
  type NeedsList,
  type Overview,
  type Topic,
} from '@repo-pulse/shared';
import type { Context, Hono } from 'hono';
import { z } from 'zod';
import { needRef, REF_PATTERN } from '../conductor/send-a-team.js';
import { systemTimeZone } from '../data/calendar.js';
import { loadNeeds, loadNeedsList, loadOverview } from '../data/overview.js';
import { clearItemState, setItemState } from '../db/item-state.js';
import { addActivityRoutes } from './activity-routes.js';
import { addAgentRoutes } from './agent-routes.js';
import { addAsideRoutes } from './aside-routes.js';
import { addConductorRoutes } from './conductor-routes.js';
import { addRepoRoutes } from './repo-routes.js';
import { addStatsRoutes } from './stats-routes.js';

export interface DataSource {
  db: DatabaseSync;
  /** Told when a route changed something that open pages show. */
  changed?: (topics: Topic[]) => void;
  now?: () => Date;
  timeZone?: string;
  /** False when reading agent sessions is turned off, so the page can say so. */
  agents?: boolean;
  /** Told when a hook in an agent said something. */
  onAgentEvent?: () => void;
  /** Conductor's home, whose worktrees say which team a session works for. */
  conductorHome?: string;
}

/** The cache and the clock, as every group of routes gets them. */
export type ResolvedSource = Required<Pick<DataSource, 'db' | 'now' | 'timeZone'>>;

/**
 * The routes a page reads its data from. Every one answers from the cache
 * alone, so none of them can be slowed down or broken by the network.
 */
export function addDataRoutes(
  app: Hono,
  {
    db,
    changed,
    now = () => new Date(),
    timeZone = systemTimeZone(),
    agents = true,
    onAgentEvent,
    conductorHome = '',
  }: DataSource,
): void {
  const source = { db, now, timeZone };
  addRepoRoutes(app, source);
  addActivityRoutes(app, source);
  addStatsRoutes(app, source);
  addConductorRoutes(app, source);
  addAsideRoutes(app, source, changed);
  addAgentRoutes(app, source, {
    enabled: agents,
    conductorHome,
    onEvent: () => {
      // A session that waits is something that needs the user.
      changed?.(['agents', 'needs']);
      onAgentEvent?.();
    },
  });

  /** The `repo` a request is narrowed to, or null for all of them. */
  const repoOf = (value: string | undefined) =>
    value === undefined || value === '' ? null : value;

  app.get(`${API_BASE}/overview`, (c) =>
    c.json<Overview>(loadOverview(db, { now: now(), timeZone, repo: repoOf(c.req.query('repo')) })),
  );

  app.get(`${API_BASE}/needs`, (c) =>
    c.json<NeedsList>(loadNeedsList(db, now(), repoOf(c.req.query('repo')), timeZone)),
  );

  // An id holds a repository's name or a folder's path, so it may contain slashes.
  // A ref, which a Send a team link carries instead of the id, finds its need
  // too: the answer is the need, with its full id.
  app.get(`${API_BASE}/needs/:id{.+}`, (c) => {
    const id = c.req.param('id');
    const matches = REF_PATTERN.test(id)
      ? (entry: NeedItem) => needRef(entry.id) === id
      : (entry: NeedItem) => entry.id === id;
    const need = loadNeeds(db, now(), timeZone).find(matches);
    return need === undefined
      ? c.json<ApiError>({ error: 'not_found' }, 404)
      : c.json<NeedItem>(need);
  });

  /** The body of a request, or null when it is not JSON. */
  const bodyOf = async (c: Context): Promise<unknown> => {
    try {
      const body: unknown = await c.req.json();
      return body;
    } catch {
      return null;
    }
  };

  // Putting an item away is kept on this machine only. Nothing is written to GitHub.
  const putAway = (c: Context, id: string, until: Date | null) => {
    const at = now();
    if (until !== null && until <= at) return c.json<ApiError>({ error: 'bad_request' }, 400);
    if (!loadNeeds(db, at, timeZone).some((need) => need.id === id)) {
      return c.json<ApiError>({ error: 'not_found' }, 404);
    }
    setItemState(db, id, until, at);
    changed?.(['needs']);
    return c.body(null, 204);
  };

  app.post(`${API_BASE}/needs/snooze`, async (c) => {
    const request = SNOOZE.safeParse(await bodyOf(c));
    if (!request.success) return c.json<ApiError>({ error: 'bad_request' }, 400);
    return putAway(c, request.data.id, new Date(request.data.until));
  });

  app.post(`${API_BASE}/needs/dismiss`, async (c) => {
    const request = TARGET.safeParse(await bodyOf(c));
    if (!request.success) return c.json<ApiError>({ error: 'bad_request' }, 400);
    return putAway(c, request.data.id, null);
  });

  app.post(`${API_BASE}/needs/restore`, async (c) => {
    const request = TARGET.safeParse(await bodyOf(c));
    if (!request.success) return c.json<ApiError>({ error: 'bad_request' }, 400);
    if (!clearItemState(db, request.data.id)) return c.json<ApiError>({ error: 'not_found' }, 404);
    changed?.(['needs']);
    return c.body(null, 204);
  });
}

const TARGET = z.object({ id: z.string().min(1).max(1000) });
const SNOOZE = TARGET.extend({ until: z.iso.datetime({ offset: true }) });
