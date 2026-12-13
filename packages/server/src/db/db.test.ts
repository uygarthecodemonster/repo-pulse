import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { migrate, schemaVersion } from './migrate.js';
import { MIGRATIONS, type Migration } from './migrations.js';
import { databaseFile, dataDir, openDatabase, openReadOnly } from './open.js';

const tables = (db: DatabaseSync) =>
  db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
    .all()
    .map((row) => String(row['name']));

const pragma = (db: DatabaseSync, name: string) =>
  Object.values(db.prepare(`PRAGMA ${name}`).get() ?? {})[0];

describe('migrate', () => {
  it('brings an empty database to the newest schema', () => {
    const db = new DatabaseSync(':memory:');
    expect(schemaVersion(db)).toBe(0);
    expect(migrate(db)).toEqual(MIGRATIONS.map((m) => m.version));
    expect(schemaVersion(db)).toBe(MIGRATIONS.length);
    expect(tables(db)).toEqual([
      'agent_live',
      'agent_marks',
      'agent_sessions',
      'ci_runs',
      'clones',
      'commits',
      'conductor_attention',
      'conductor_missions',
      'conductor_trees',
      'events',
      'item_state',
      'need_log',
      'preflight_checks',
      'project_pauses',
      'repos',
      'sync_state',
      'work_items',
    ]);
  });

  it('does nothing when the schema is already up to date', () => {
    const db = new DatabaseSync(':memory:');
    migrate(db);
    expect(migrate(db)).toEqual([]);
  });

  it('applies only the migrations a database has not seen', () => {
    const db = new DatabaseSync(':memory:');
    const first: Migration = { version: 1, name: 'one', sql: 'CREATE TABLE one (id INTEGER)' };
    const second: Migration = { version: 2, name: 'two', sql: 'CREATE TABLE two (id INTEGER)' };
    expect(migrate(db, [first])).toEqual([1]);
    expect(migrate(db, [first, second])).toEqual([2]);
    expect(tables(db)).toEqual(['one', 'two']);
  });

  it('rolls a failed migration back completely and says which one failed', () => {
    const db = new DatabaseSync(':memory:');
    const good: Migration = { version: 1, name: 'good', sql: 'CREATE TABLE good (id INTEGER)' };
    const bad: Migration = {
      version: 2,
      name: 'half done',
      sql: 'CREATE TABLE half (id INTEGER); CREATE TABLE good (id INTEGER);',
    };
    expect(() => migrate(db, [good, bad])).toThrow(/Migration 2 \(half done\) failed: .*good/);
    expect(schemaVersion(db)).toBe(1);
    expect(tables(db)).toEqual(['good']);
  });

  it('refuses a database written by a newer version', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('PRAGMA user_version = 99');
    expect(() => migrate(db)).toThrow('written by a newer version');
  });

  it('refuses a list of migrations with a gap in it', () => {
    const db = new DatabaseSync(':memory:');
    const skipped: Migration = { version: 3, name: 'skipped ahead', sql: 'SELECT 1' };
    expect(() => migrate(db, [skipped])).toThrow('"skipped ahead" should be version 1');
  });
});

describe('the schema', () => {
  it('rejects values outside the fixed vocabularies', () => {
    const db = openDatabase(':memory:');
    const insert = db.prepare(
      'INSERT INTO repos (id, name, relation, synced_at) VALUES (?, ?, ?, ?)',
    );
    insert.run('rowan-vale/atlas-cli', 'atlas-cli', 'owner', '2026-03-09T10:00:00.000Z');
    expect(() => insert.run('x/y', 'y', 'stranger', '2026-03-09T10:00:00.000Z')).toThrow(/CHECK/);
    expect(() =>
      db
        .prepare('INSERT INTO item_state (item_id, state, created_at) VALUES (?, ?, ?)')
        .run('n1', 'forgotten', '2026-03-09T10:00:00.000Z'),
    ).toThrow(/CHECK/);
  });

  it('rejects a value of the wrong type', () => {
    const db = openDatabase(':memory:');
    expect(() =>
      db
        .prepare('INSERT INTO repos (id, name, relation, stars, synced_at) VALUES (?, ?, ?, ?, ?)')
        .run('a/b', 'b', 'owner', 'many', '2026-03-09T10:00:00.000Z'),
    ).toThrow();
  });
});

describe('openDatabase', () => {
  let dir: string | undefined;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  });

  it('creates the folder and the file, and keeps the data between opens', () => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'repo-pulse-db-'));
    const file = databaseFile(path.join(dir, 'nested', 'data'));

    const first = openDatabase(file);
    expect(pragma(first, 'journal_mode')).toBe('wal');
    expect(pragma(first, 'foreign_keys')).toBe(1);
    first
      .prepare('INSERT INTO sync_state (key, value, updated_at) VALUES (?, ?, ?)')
      .run('repos.cursor', '"abc"', '2026-03-09T10:00:00.000Z');
    first.close();

    const second = openDatabase(file);
    expect(schemaVersion(second)).toBe(MIGRATIONS.length);
    expect(second.prepare('SELECT value FROM sync_state').get()).toEqual({ value: '"abc"' });
    second.close();
  });

  it('closes the connection when the schema cannot be brought up to date', () => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'repo-pulse-db-'));
    const file = databaseFile(dir);
    const newer = new DatabaseSync(file);
    newer.exec('PRAGMA user_version = 99');
    newer.close();

    expect(() => openDatabase(file)).toThrow('written by a newer version');
    // The file is free again, so removing the folder works on Windows too.
    rmSync(dir, { recursive: true });
    dir = undefined;
  });
});

describe('openReadOnly', () => {
  let dir: string | undefined;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  });

  it('reads what the server wrote, while the server has the cache open, and cannot write', () => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'repo-pulse-db-'));
    const file = databaseFile(dir);
    const server = openDatabase(file);
    server
      .prepare('INSERT INTO sync_state (key, value, updated_at) VALUES (?, ?, ?)')
      .run('repos.cursor', '"abc"', '2026-03-09T10:00:00.000Z');

    const { db, problem } = openReadOnly(file);
    expect(problem).toBeUndefined();
    expect(db?.prepare('SELECT value FROM sync_state').get()).toEqual({ value: '"abc"' });
    expect(() => db?.exec("DELETE FROM sync_state WHERE key = 'repos.cursor'")).toThrow();
    db?.close();
    server.close();
  });

  it('creates nothing where there is no cache, and says how to get one', () => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'repo-pulse-db-'));
    const file = databaseFile(path.join(dir, 'never'));
    expect(openReadOnly(file)).toEqual({
      problem: 'repo-pulse has not run on this machine yet. Start it with: repo-pulse start',
    });
    expect(existsSync(path.join(dir, 'never'))).toBe(false);
  });

  it('leaves a cache with another schema alone, and says which side is behind', () => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'repo-pulse-db-'));
    const file = databaseFile(dir);
    const other = new DatabaseSync(file);
    other.exec('PRAGMA user_version = 99');
    other.close();
    expect(openReadOnly(file).problem).toBe(
      'The cache was written by a newer repo-pulse than this command.',
    );

    const older = new DatabaseSync(file);
    older.exec('PRAGMA user_version = 0');
    older.close();
    expect(openReadOnly(file).problem).toContain('written by an older repo-pulse');
    // Nothing was brought up to date behind the server's back.
    const check = new DatabaseSync(file);
    expect(schemaVersion(check)).toBe(0);
    check.close();
  });
});

describe('dataDir', () => {
  it('uses %LOCALAPPDATA% on Windows', () => {
    const env = { LOCALAPPDATA: 'C:\\Users\\sam\\AppData\\Local' };
    expect(dataDir({ env, platform: 'win32', homeDir: 'C:\\Users\\sam' })).toBe(
      'C:\\Users\\sam\\AppData\\Local\\repo-pulse',
    );
    expect(dataDir({ env: {}, platform: 'win32', homeDir: 'C:\\Users\\sam' })).toBe(
      'C:\\Users\\sam\\AppData\\Local\\repo-pulse',
    );
  });

  it('uses the XDG data folder elsewhere', () => {
    expect(dataDir({ env: {}, platform: 'linux', homeDir: '/home/sam' })).toBe(
      '/home/sam/.local/share/repo-pulse',
    );
    expect(
      dataDir({ env: { XDG_DATA_HOME: '/data' }, platform: 'darwin', homeDir: '/Users/sam' }),
    ).toBe('/data/repo-pulse');
  });

  it('lets REPO_PULSE_DATA_DIR override the location', () => {
    const env = { REPO_PULSE_DATA_DIR: '/var/lib/rp' };
    expect(dataDir({ env, platform: 'linux', homeDir: '/home/sam' })).toBe('/var/lib/rp');
  });
});
