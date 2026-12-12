import { API_BASE, FEED_KINDS, type FeedKind, type FeedList } from '@repo-pulse/shared';
import type { Hono } from 'hono';
import { loadFeed } from '../data/activity.js';
import type { ResolvedSource } from './data.js';

const isKind = (value: string): value is FeedKind =>
  (FEED_KINDS as readonly string[]).includes(value);

/** The route of the activity page. Its filters are the ones the page keeps in its address. */
export function addActivityRoutes(app: Hono, { db }: ResolvedSource): void {
  app.get(`${API_BASE}/activity`, (c) => {
    const repo = c.req.query('repo');
    const limit = Number(c.req.query('limit'));
    return c.json<FeedList>({
      entries: loadFeed(db, {
        repo: repo === undefined || repo === '' ? null : repo.toLowerCase(),
        // A kind this version does not know is ignored, so an old link still opens.
        kinds: (c.req.query('kind') ?? '').split(',').filter(isKind),
        involvesMe: c.req.query('me') === '1',
        ...(Number.isInteger(limit) && limit > 0 && { limit }),
      }),
    });
  });
}
