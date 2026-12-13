import {
  AGENT_EVENTS,
  API_BASE,
  CONDUCTOR_AGENT_NAME,
  CONDUCTOR_DEPTH_MAX,
  CONDUCTOR_ID,
  CONDUCTOR_PROJECT,
  type Agents,
  type ApiError,
} from '@repo-pulse/shared';
import type { Hono } from 'hono';
import { z } from 'zod';
import { saveAgentEvent } from '../claude/live-store.js';
import { takeMarks } from '../conductor/marks.js';
import { loadAgents } from '../data/load-agents.js';
import type { ResolvedSource } from './data.js';

const id = z.string().regex(CONDUCTOR_ID).nullable();

/**
 * What a hook may send: the kind of event, the session's id and its
 * folder, and Conductor's marks when the session is one of its agents.
 * Anything else in the body is refused, so that no text from a session can
 * arrive here even by mistake.
 */
const EVENT = z.strictObject({
  event: z.enum(AGENT_EVENTS),
  session: z.string().regex(/^[\w.-]{1,100}$/),
  cwd: z.string().min(1).max(1000).nullable(),
  conductor: z
    .strictObject({
      contract: z.number().int().min(0).max(999_999),
      mission: id,
      agent: id,
      parent: id,
      depth: z.number().int().min(1).max(CONDUCTOR_DEPTH_MAX).nullable(),
      name: z.string().regex(CONDUCTOR_AGENT_NAME).nullable(),
      project: z.string().regex(CONDUCTOR_PROJECT).nullable(),
    })
    .nullable()
    .optional(),
});

export interface AgentRouteOptions {
  /** False when reading agent sessions is turned off. */
  enabled: boolean;
  /** Told when a hook said something, so open pages and the scan can follow at once. */
  onEvent?: () => void;
  /** Conductor's home, whose worktrees say which of its teams a session works for. Empty when not known. */
  conductorHome?: string;
}

/** The routes of the Agents view, and the one hooks report to. */
export function addAgentRoutes(
  app: Hono,
  { db, now, timeZone }: ResolvedSource,
  { enabled, onEvent, conductorHome = '' }: AgentRouteOptions,
): void {
  app.get(`${API_BASE}/agents`, (c) => c.json<Agents>(loadAgents(db, now(), timeZone, enabled)));

  app.post(`${API_BASE}/agent-events`, async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      body = null;
    }
    const event = EVENT.safeParse(body);
    if (!event.success) return c.json<ApiError>({ error: 'bad_request' }, 400);
    const at = now();
    saveAgentEvent(db, event.data, at);
    takeMarks(db, event.data, conductorHome, at);
    onEvent?.();
    return c.body(null, 204);
  });
}
