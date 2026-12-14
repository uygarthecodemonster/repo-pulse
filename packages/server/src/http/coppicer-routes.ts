import { API_BASE, type CoppicerOverview } from '@repo-pulse/shared';
import type { Hono } from 'hono';
import { loadCoppicerOverview } from '../data/coppicer.js';
import type { ResolvedSource } from './data.js';

/** How Coppicer is read, from the cache. Coppicer itself is never asked on a page's behalf. */
export function addCoppicerRoutes(app: Hono, { db, now }: ResolvedSource): void {
  app.get(`${API_BASE}/coppicer`, (c) => c.json<CoppicerOverview>(loadCoppicerOverview(db, now())));
}
