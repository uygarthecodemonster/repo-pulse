import { API_BASE, type Agents } from '@repo-pulse/shared';
import type { Hono } from 'hono';
import { loadAgents } from '../data/load-agents.js';
import type { ResolvedSource } from './data.js';

/** The route of the Agents view. */
export function addAgentRoutes(
  app: Hono,
  { db, now, timeZone }: ResolvedSource,
  enabled: boolean,
): void {
  app.get(`${API_BASE}/agents`, (c) => c.json<Agents>(loadAgents(db, now(), timeZone, enabled)));
}
