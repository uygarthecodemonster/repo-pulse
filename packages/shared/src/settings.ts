import type { ConductorStatus } from './conductor.js';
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

/**
 * How Telegram stands: turned off, not looked at yet, ready to send, the
 * token or the chat not found, not accepted by Telegram, or Telegram not
 * reached at the last try.
 */
export type TelegramState =
  'off' | 'waiting' | 'ready' | 'no-credentials' | 'rejected' | 'unreachable';

export interface TelegramStatus {
  state: TelegramState;
  /** When a message last got through. */
  lastSentAt: string | null;
}

/**
 * The credential store repo-pulse reads secrets from: the one of the system
 * the server runs on, which need not be the browser's (WSL, a container).
 */
export type CredentialStore = 'windows' | 'mac' | 'linux';

/** `GET /api/v1/settings`: the configuration in effect. It can be read here and changed only in the file. */
export interface Settings {
  settings: Setting[];
  /** The configuration file, or null when the server was started without one to look for. */
  file: { path: string; found: boolean } | null;
  token: TokenFrom;
  telegram: TelegramStatus;
  /** How Conductor is read, and where its token came from. Never the token. */
  conductor: ConductorStatus;
  /** The credential store a secret is looked for in, or null when this system has none repo-pulse can read. */
  store: CredentialStore | null;
  /** The folder that holds the cache, or null when the cache is kept in memory. */
  dataDir: string | null;
  version: string;
}
