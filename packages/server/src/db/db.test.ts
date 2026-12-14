import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { readConfigView } from '../config/view.js';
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
      'coppicer_attention',
      'coppicer_missions',
      'coppicer_trees',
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

describe('the move of the cache to Coppicer’s name', () => {
  /** Found by version, so a later migration cannot leave the old tables unbuilt. */
  const RENAME = MIGRATIONS.findIndex((m) => m.version === 17);
  const READ_AT = '2026-03-09T10:00:00.000Z';
  const objects = (db: DatabaseSync) =>
    db
      .prepare(
        "SELECT type, name FROM sqlite_master WHERE name LIKE 'conductor%' OR name LIKE 'coppicer%' ORDER BY name",
      )
      .all()
      .map((row) => `${String(row['type'])} ${String(row['name'])}`);
  const rows = (db: DatabaseSync, table: string, order: string) =>
    db.prepare(`SELECT * FROM ${table} ORDER BY ${order}`).all();

  /** A cache as the version before the move left it, with something in every part. */
  function before(): DatabaseSync {
    const db = new DatabaseSync(':memory:');
    migrate(db, MIGRATIONS.slice(0, RENAME));
    db.exec(`
      INSERT INTO conductor_missions (id, repo, state, started_at, ended_at, gone, data, read_at) VALUES
        ('m-1', 'tidewater/harbor-api', 'running', '2026-03-09T08:00:00.000Z', NULL, 0, '{"id":"m-1"}', '${READ_AT}'),
        ('m-2', 'rowan-vale/atlas-cli', 'completed', '2026-03-02T08:00:00.000Z', '2026-03-02T09:00:00.000Z', 1, '{"id":"m-2"}', '${READ_AT}');
      INSERT INTO conductor_trees (mission, source, data, read_at) VALUES
        ('m-1', 'conductor', '[]', '${READ_AT}'),
        ('m-2', 'manifest', '[{"id":"a-1"}]', '2026-03-02T09:00:00.000Z');
      INSERT INTO conductor_attention (id, mission, repo, data, read_at) VALUES
        ('ap-1', 'm-1', 'tidewater/harbor-api', '{"id":"ap-1"}', '${READ_AT}');
      INSERT INTO sync_state (key, value, updated_at) VALUES
        ('conductor.status', '{"state":"connected"}', '${READ_AT}'),
        ('conductor.foreignSessions', '2', '${READ_AT}'),
        ('config.view', '{"conductor":{"url":"","home":""}}', '${READ_AT}');
    `);
    return db;
  }

  it('is the migration that moves the tables', () => {
    expect(MIGRATIONS[RENAME]?.name).toBe('what Coppicer said, under its new name');
  });

  it('keeps every row, under the new tables, keys and source', () => {
    const db = before();
    const missions = rows(db, 'conductor_missions', 'id');
    const attention = rows(db, 'conductor_attention', 'id');
    expect(migrate(db)).toEqual(MIGRATIONS.slice(RENAME).map((m) => m.version));

    expect(rows(db, 'coppicer_missions', 'id')).toEqual(missions);
    expect(rows(db, 'coppicer_attention', 'id')).toEqual(attention);
    expect(rows(db, 'coppicer_trees', 'mission')).toEqual([
      { mission: 'm-1', source: 'coppicer', data: '[]', read_at: READ_AT },
      {
        mission: 'm-2',
        source: 'manifest',
        data: '[{"id":"a-1"}]',
        read_at: '2026-03-02T09:00:00.000Z',
      },
    ]);
    expect(rows(db, 'sync_state', 'key').map((row) => [row['key'], row['value']])).toEqual([
      // The settings view is the next migration's to move.
      ['config.view', '{"coppicer":{"url":"","home":""}}'],
      ['coppicer.foreignSessions', '2'],
      ['coppicer.status', '{"state":"connected"}'],
    ]);
    expect(objects(db)).toEqual([
      'table coppicer_attention',
      'table coppicer_missions',
      'index coppicer_missions_by_end',
      'table coppicer_trees',
    ]);
  });

  it('holds the new tables to the same rules as the old ones', () => {
    const db = before();
    migrate(db);
    const tree = db.prepare(
      'INSERT INTO coppicer_trees (mission, source, data, read_at) VALUES (?, ?, ?, ?)',
    );
    expect(() => tree.run('m-3', 'conductor', '[]', READ_AT)).toThrow(/CHECK/);
    const mission = db.prepare(
      'INSERT INTO coppicer_missions (id, repo, state, started_at, data, read_at) VALUES (?, ?, ?, ?, ?, ?)',
    );
    expect(() => mission.run('m-1', 'x/y', 'running', READ_AT, '{}', READ_AT)).toThrow(/UNIQUE/);
    mission.run('m-3', 'x/y', 'running', READ_AT, '{}', READ_AT);
    expect(db.prepare("SELECT gone FROM coppicer_missions WHERE id = 'm-3'").get()).toEqual({
      gone: 0,
    });
  });

  it('leaves a new cache with the new tables only', () => {
    const db = new DatabaseSync(':memory:');
    migrate(db);
    expect(objects(db)).toEqual([
      'table coppicer_attention',
      'table coppicer_missions',
      'index coppicer_missions_by_end',
      'table coppicer_trees',
    ]);
  });
});

describe('the move of the settings view to Coppicer’s name', () => {
  /** Found by version, so a later migration cannot leave the view unmoved. */
  const MOVE = MIGRATIONS.findIndex((m) => m.version === 18);
  const READ_AT = '2026-03-09T10:00:00.000Z';
  const NEGLECT = { quietDays: 30, projects: ['tidewater/harbor-api=0'] };

  /** A cache as the version before the move left it, holding this as the view. */
  function before(view: string): DatabaseSync {
    const db = new DatabaseSync(':memory:');
    migrate(db, MIGRATIONS.slice(0, MOVE));
    db.prepare('INSERT INTO sync_state (key, value, updated_at) VALUES (?, ?, ?)').run(
      'config.view',
      view,
      READ_AT,
    );
    return db;
  }
  const viewIn = (db: DatabaseSync) =>
    db.prepare("SELECT value FROM sync_state WHERE key = 'config.view'").get()?.['value'];

  it('is the migration that moves the view', () => {
    expect(MIGRATIONS[MOVE]?.name).toBe('the settings view under Coppicer’s name');
  });

  it('keeps the user’s settings, with Coppicer’s part under its new name', () => {
    const db = before(
      JSON.stringify({
        conductor: { url: 'http://127.0.0.1:3000', home: '/home/sam' },
        neglect: NEGLECT,
      }),
    );
    expect(migrate(db)).toEqual(MIGRATIONS.slice(MOVE).map((m) => m.version));
    expect(JSON.parse(String(viewIn(db)))).toEqual({
      coppicer: { url: 'http://127.0.0.1:3000', home: '/home/sam' },
      neglect: NEGLECT,
    });
    expect(readConfigView(db)).toEqual({
      coppicer: { url: 'http://127.0.0.1:3000', home: '/home/sam' },
      neglect: NEGLECT,
    });
  });

  it('leaves a view that is not one under the old name as it was', () => {
    for (const view of [
      JSON.stringify({ coppicer: { url: '', home: '' }, neglect: NEGLECT }),
      JSON.stringify({ conductor: 'off', neglect: NEGLECT }),
      '"off"',
      'not json',
    ]) {
      const db = before(view);
      migrate(db);
      expect(viewIn(db)).toBe(view);
    }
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
