import { API_BASE, type Stats } from '@repo-pulse/shared';
import type { Hono } from 'hono';
import { loadStats } from '../data/load-stats.js';
import type { ResolvedSource } from './data.js';

/** The route of the statistics page and of the river on the overview. */
export function addStatsRoutes(app: Hono, { db, now, timeZone }: ResolvedSource): void {
  app.get(`${API_BASE}/stats`, (c) => c.json<Stats>(loadStats(db, now(), timeZone)));
}
