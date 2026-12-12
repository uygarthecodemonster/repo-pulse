import { API_BASE, REVIEW_WEEKS_BACK, type Stats, type WeeklyReview } from '@repo-pulse/shared';
import type { Hono } from 'hono';
import { loadReview } from '../data/load-review.js';
import { loadStats } from '../data/load-stats.js';
import type { ResolvedSource } from './data.js';

/** The routes of the statistics page, of the river on the overview, and of the weekly review. */
export function addStatsRoutes(app: Hono, { db, now, timeZone }: ResolvedSource): void {
  app.get(`${API_BASE}/stats`, (c) => c.json<Stats>(loadStats(db, now(), timeZone)));

  // `back` is how many weeks before the running one: 0 when left out or not a number.
  app.get(`${API_BASE}/review`, (c) => {
    const back = Number(c.req.query('back') ?? 0);
    const weeksBack = Number.isInteger(back) ? Math.min(REVIEW_WEEKS_BACK, Math.max(0, back)) : 0;
    return c.json<WeeklyReview>(loadReview(db, now(), timeZone, weeksBack));
  });
}
