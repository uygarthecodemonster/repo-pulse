import type { DatabaseSync } from 'node:sqlite';
import {
  API_BASE,
  type ApiError,
  type NeedItem,
  type NeedsList,
  type Overview,
} from '@repo-pulse/shared';
import type { Hono } from 'hono';
import { systemTimeZone } from '../data/calendar.js';
import { loadNeeds, loadNeedsList, loadOverview } from '../data/overview.js';

export interface DataSource {
  db: DatabaseSync;
  now?: () => Date;
  timeZone?: string;
}

/**
 * The routes a page reads its data from. Every one answers from the cache
 * alone, so none of them can be slowed down or broken by the network.
 */
export function addDataRoutes(
  app: Hono,
  { db, now = () => new Date(), timeZone = systemTimeZone() }: DataSource,
): void {
  /** The `repo` a request is narrowed to, or null for all of them. */
  const repoOf = (value: string | undefined) =>
    value === undefined || value === '' ? null : value;

  app.get(`${API_BASE}/overview`, (c) =>
    c.json<Overview>(loadOverview(db, { now: now(), timeZone, repo: repoOf(c.req.query('repo')) })),
  );

  app.get(`${API_BASE}/needs`, (c) =>
    c.json<NeedsList>(loadNeedsList(db, now(), repoOf(c.req.query('repo')))),
  );

  // An id holds a repository's name or a folder's path, so it may contain slashes.
  app.get(`${API_BASE}/needs/:id{.+}`, (c) => {
    const id = c.req.param('id');
    const need = loadNeeds(db, now()).find((entry) => entry.id === id);
    return need === undefined
      ? c.json<ApiError>({ error: 'not_found' }, 404)
      : c.json<NeedItem>(need);
  });
}
