import { API_BASE, type ConductorOverview } from '@repo-pulse/shared';
import type { Hono } from 'hono';
import { loadConductorOverview } from '../data/conductor.js';
import type { ResolvedSource } from './data.js';

/** How Conductor is read, from the cache. Conductor itself is never asked on a page's behalf. */
export function addConductorRoutes(app: Hono, { db, now }: ResolvedSource): void {
  app.get(`${API_BASE}/conductor`, (c) =>
    c.json<ConductorOverview>(loadConductorOverview(db, now())),
  );
}
