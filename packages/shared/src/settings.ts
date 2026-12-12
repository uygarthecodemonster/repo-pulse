import type { ConfigSource } from './config.js';

export type SettingValue = string | number | boolean | string[];

/** One setting as the settings page shows it: what is in effect, and where that came from. */
export interface Setting {
  /** Its name in the configuration file, such as `sync.local_seconds`. */
  key: string;
  value: SettingValue;
  source: ConfigSource;
}

/**
 * Where the GitHub token was found: the GitHub CLI, the `GITHUB_TOKEN`
 * variable, or nowhere. The demo never looks for one. The token itself
 * never leaves the server.
 */
export type TokenFrom = 'gh' | 'environment' | 'none' | 'demo';

/** `GET /api/v1/settings`: the configuration in effect. It can be read here and changed only in the file. */
export interface Settings {
  settings: Setting[];
  /** The configuration file, or null when the server was started without one to look for. */
  file: { path: string; found: boolean } | null;
  token: TokenFrom;
  /** The folder that holds the cache, or null when the cache is kept in memory. */
  dataDir: string | null;
  version: string;
}
