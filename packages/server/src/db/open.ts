import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathsFor, type ConfigEnvironment } from '../config/paths.js';
import { migrate, schemaVersion } from './migrate.js';
import { MIGRATIONS } from './migrations.js';

/**
 * Where repo-pulse keeps its data: `%LOCALAPPDATA%\repo-pulse` on Windows and
 * `~/.local/share/repo-pulse` elsewhere. `REPO_PULSE_DATA_DIR` overrides both.
 */
export function dataDir({ env, platform, homeDir }: Omit<ConfigEnvironment, 'readFile'>): string {
  const paths = pathsFor(platform);
  const override = env['REPO_PULSE_DATA_DIR'];
  if (override) return paths.resolve(override);

  const base =
    platform === 'win32'
      ? (env['LOCALAPPDATA'] ?? paths.join(homeDir, 'AppData', 'Local'))
      : (env['XDG_DATA_HOME'] ?? paths.join(homeDir, '.local', 'share'));
  return paths.join(base, 'repo-pulse');
}

/** The cache file inside the data folder. */
export function databaseFile(dir: string): string {
  return path.join(dir, 'repo-pulse.db');
}

/**
 * Opens the cache and brings its schema up to date. Pass `:memory:` for a
 * database that lives only as long as the connection, as the tests do.
 */
export function openDatabase(file: string): DatabaseSync {
  const inMemory = file === ':memory:';
  if (!inMemory) mkdirSync(path.dirname(file), { recursive: true });

  const db = new DatabaseSync(file);
  try {
    // Write-ahead logging lets the `rp` command read while the server writes.
    if (!inMemory) db.exec('PRAGMA journal_mode = WAL');
    db.exec('PRAGMA synchronous = NORMAL');
    db.exec('PRAGMA foreign_keys = ON');
    db.exec('PRAGMA busy_timeout = 5000');
    migrate(db);
  } catch (error) {
    db.close();
    throw error;
  }
  return db;
}

/** The cache, opened for reading only, or one plain sentence on why it cannot be read. */
export type ReadOnlyCache = { db: DatabaseSync; problem?: never } | { db?: never; problem: string };

/**
 * Opens the cache for a program that only reads it, such as `rp`. It never
 * creates the file and never changes the schema: that is the server's job,
 * and this may run while the server writes.
 */
export function openReadOnly(file: string): ReadOnlyCache {
  if (!existsSync(file)) {
    return {
      problem: 'repo-pulse has not run on this machine yet. Start it with: repo-pulse start',
    };
  }
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    db.exec('PRAGMA busy_timeout = 1000');
    const version = schemaVersion(db);
    if (version === MIGRATIONS.length) return { db };
    db.close();
    return {
      problem:
        version < MIGRATIONS.length
          ? 'The cache was written by an older repo-pulse. Start the new one once to bring it up to date: repo-pulse start'
          : 'The cache was written by a newer repo-pulse than this command.',
    };
  } catch (error) {
    db.close();
    throw error;
  }
}
