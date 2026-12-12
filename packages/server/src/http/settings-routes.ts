import { API_BASE, type Settings } from '@repo-pulse/shared';
import type { Hono } from 'hono';

/** What is in effect right now. Asked on every request, because the token's source is only known once it was looked for. */
export type SettingsSource = () => Settings;

/**
 * The route of the settings page. It only reads: a setting is changed in the
 * configuration file. Nothing here is a secret: the token is named by where
 * it was found, never by its value.
 */
export function addSettingsRoutes(app: Hono, source: SettingsSource): void {
  app.get(`${API_BASE}/settings`, (c) => c.json<Settings>(source()));
}
