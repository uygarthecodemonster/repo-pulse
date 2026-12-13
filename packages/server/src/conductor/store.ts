import type { DatabaseSync } from 'node:sqlite';
import {
  OPEN_MISSION_STATES,
  type AttentionItem,
  type IsoDateTime,
  type Mission,
  type MissionState,
  type TreeAgent,
} from '@repo-pulse/shared';
import { inTransaction, text, type Row } from '../db/rows.js';
import { META_KEY, SKIPPED_KEY } from './status.js';

/*
 * What Conductor said, as the cache keeps it. Everything here was checked
 * and cleaned by `schemas.ts` before it got here, and only the sync task
 * writes it. When each thing was read is kept beside it rather than in it,
 * so reading the same answer again changes no data and raises no update.
 */

const DAY = 24 * 60 * 60 * 1000;

/** How long a finished mission is kept, for the history of what was done. */
export const KEEP_ENDED_DAYS = 400;
/** How long a mission that Conductor stopped listing is kept after it was last read. */
export const KEEP_GONE_DAYS = 30;
/** The most missions kept. Past it, the oldest go first. */
export const MISSIONS_MAX = 5000;

/** Where a team's tree came from: the status API, or the manifest Conductor leaves on disk. */
export type TreeSource = 'conductor' | 'manifest';

/** The last known team of one mission. */
export interface StoredTree {
  mission: string;
  source: TreeSource;
  agents: TreeAgent[];
  /** When it was read from Conductor, or when the manifest was last written. */
  readAt: IsoDateTime;
}

/** A mission as the cache keeps it: with whether Conductor still lists it. */
export interface StoredMission extends Mission {
  /** True when it was still open and Conductor stopped listing it, so it is no longer taken as under way. */
  gone: boolean;
}

/** A JSON column, or null when it cannot be read: the row is then left out rather than breaking a page. */
function json(row: Row, column: string): unknown {
  const value = text(row, column);
  if (value === null) return null;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}

/** A mission without the time it was read, which is kept in its own column. */
function missionData({ readAt: _readAt, ...mission }: Mission): string {
  return JSON.stringify(mission);
}

/**
 * Keeps each mission as it was read, in place of what was there, and brings
 * back one that was gone. Returns true when any of them is new or not what
 * it was.
 */
export function saveMissions(db: DatabaseSync, missions: readonly Mission[]): boolean {
  const before = db.prepare('SELECT data, gone FROM conductor_missions WHERE id = ?');
  const save = db.prepare(
    `INSERT INTO conductor_missions (id, repo, state, started_at, ended_at, gone, data, read_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?)
     ON CONFLICT (id) DO UPDATE SET
       repo = excluded.repo, state = excluded.state, started_at = excluded.started_at,
       ended_at = excluded.ended_at, gone = 0, data = excluded.data, read_at = excluded.read_at`,
  );
  return inTransaction(db, () => {
    let changed = false;
    for (const mission of missions) {
      const data = missionData(mission);
      const row = before.get(mission.id);
      if (row?.['data'] !== data || row['gone'] !== 0) changed = true;
      save.run(
        mission.id,
        mission.repo,
        mission.state,
        mission.startedAt,
        mission.endedAt,
        data,
        mission.readAt,
      );
    }
    return changed;
  });
}

/**
 * Moves the time of reading of missions read again exactly as they were,
 * in one statement rather than a write of each. Returns false unless each
 * of them is kept and not gone: then the list has to be saved in full.
 */
export function touchMissions(
  db: DatabaseSync,
  ids: readonly string[],
  readAt: IsoDateTime,
): boolean {
  const { changes } = db
    .prepare(
      `UPDATE conductor_missions SET read_at = ?
       WHERE gone = 0 AND id IN (SELECT value FROM json_each(?))`,
    )
    .run(readAt, JSON.stringify(ids));
  return Number(changes) === new Set(ids).size;
}

/** The states in which a mission has ended. Any other, `unknown` included, may still be under way. */
const ENDED = ['completed', 'failed', 'stopped'] as const;

/**
 * Marks as gone every mission that had not ended and is not among `listed`,
 * the ids of a full list Conductor just gave. Without this, a mission
 * Conductor forgot (after its data was reset, say) would look under way
 * for ever. Returns how many were marked.
 */
export function markGone(db: DatabaseSync, listed: ReadonlySet<string>): number {
  const open = db
    .prepare(
      `SELECT id FROM conductor_missions
       WHERE gone = 0 AND state NOT IN (${ENDED.map(() => '?').join(', ')})`,
    )
    .all(...ENDED)
    .map((row) => String(row['id']))
    .filter((id) => !listed.has(id));
  const mark = db.prepare('UPDATE conductor_missions SET gone = 1 WHERE id = ?');
  inTransaction(db, () => {
    for (const id of open) mark.run(id);
  });
  return open.length;
}

function missionOf(row: Row): StoredMission[] {
  const mission = json(row, 'data') as Omit<Mission, 'readAt'> | null;
  const readAt = text(row, 'read_at');
  if (mission === null || readAt === null) return [];
  return [{ ...mission, readAt, gone: row['gone'] === 1 }];
}

/** Every mission in the cache, newest first. */
export function listMissions(db: DatabaseSync): StoredMission[] {
  return db
    .prepare('SELECT * FROM conductor_missions ORDER BY started_at DESC, id')
    .all()
    .flatMap(missionOf);
}

/** When a mission started, made progress and ended, and in which repository. */
export type MissionTimes = Pick<Mission, 'repo' | 'startedAt' | 'endedAt' | 'lastProgressAt'>;

/**
 * The times of every mission in the cache, gone ones too, without the rest
 * of what was said of them: all that the user's last work in each project
 * takes, from up to {@link MISSIONS_MAX} missions.
 */
export function listMissionTimes(db: DatabaseSync): MissionTimes[] {
  return db
    .prepare(
      `SELECT repo, started_at, ended_at,
         CASE WHEN json_valid(data) THEN json_extract(data, '$.lastProgressAt') END AS progress_at
       FROM conductor_missions ORDER BY started_at DESC, id`,
    )
    .all()
    .map((row) => ({
      repo: text(row, 'repo') ?? '',
      startedAt: text(row, 'started_at') ?? '',
      endedAt: text(row, 'ended_at'),
      lastProgressAt: text(row, 'progress_at'),
    }));
}

/** Which missions {@link findMissions} reads: any one of these lets a mission in. */
export interface MissionQuery {
  ids?: readonly string[];
  states?: readonly MissionState[];
  /** Missions that ended at this time or later. */
  endedSince?: IsoDateTime;
}

/**
 * The missions in the cache that are among `ids`, in one of `states`, or
 * ended since `endedSince`, newest first. A page that needs a few of them
 * reads only those, not the history of hundreds.
 */
export function findMissions(
  db: DatabaseSync,
  { ids = [], states = [], endedSince }: MissionQuery,
): StoredMission[] {
  return db
    .prepare(
      `SELECT * FROM conductor_missions
       WHERE id IN (SELECT value FROM json_each(?)) OR state IN (SELECT value FROM json_each(?))
         OR (ended_at IS NOT NULL AND ended_at >= ?)
       ORDER BY started_at DESC, id`,
    )
    .all(JSON.stringify(ids), JSON.stringify(states), endedSince ?? null)
    .flatMap(missionOf);
}

/**
 * The missions that completed at `since` or later, newest first: what a
 * week of finished work is made of. A mission is dated as Done dates it, by
 * when its result ended, else by when the mission did: a team that stopped
 * last week may have had its result merged this week. One that completed
 * without saying when is among them, so it is not lost.
 */
export function listCompletedMissions(db: DatabaseSync, since: IsoDateTime): StoredMission[] {
  return db
    .prepare(
      `SELECT * FROM (
         SELECT *, COALESCE(json_extract(data, '$.result.endedAt'), ended_at) AS finished_at
         FROM conductor_missions WHERE state = 'completed'
       )
       WHERE finished_at IS NULL OR finished_at >= ?
       ORDER BY finished_at DESC, id`,
    )
    .all(since)
    .flatMap(missionOf);
}

/**
 * The missions whose team can still change (open and not gone), the ones
 * whose tree was read longest ago first, and those never read before them.
 */
export function openMissionIds(db: DatabaseSync): string[] {
  return db
    .prepare(
      `SELECT m.id FROM conductor_missions m
       LEFT JOIN conductor_trees t ON t.mission = m.id
       WHERE m.gone = 0 AND m.state IN (${OPEN_MISSION_STATES.map(() => '?').join(', ')})
       ORDER BY t.read_at IS NOT NULL, t.read_at, m.started_at DESC, m.id`,
    )
    .all(...OPEN_MISSION_STATES)
    .map((row) => String(row['id']));
}

/** Replaces everything that waits for the operator with what was just read. Returns true when it is not what it was. */
export function replaceAttention(
  db: DatabaseSync,
  items: readonly AttentionItem[],
  readAt: IsoDateTime,
): boolean {
  const data = (item: AttentionItem) => JSON.stringify(item);
  const before = new Map(
    db
      .prepare('SELECT id, data FROM conductor_attention')
      .all()
      .map((row) => [String(row['id']), row['data']]),
  );
  const changed =
    before.size !== items.length || items.some((item) => before.get(item.id) !== data(item));
  // The same again, as on most rounds: nothing is written.
  if (!changed) return false;
  const save = db.prepare(
    'INSERT INTO conductor_attention (id, mission, repo, data, read_at) VALUES (?, ?, ?, ?, ?)',
  );
  inTransaction(db, () => {
    db.exec('DELETE FROM conductor_attention');
    for (const item of items) save.run(item.id, item.mission, item.repo, data(item), readAt);
  });
  return true;
}

/** Everything that waits for the operator, as last read, oldest first. */
export function listAttention(db: DatabaseSync): AttentionItem[] {
  return db
    .prepare('SELECT data FROM conductor_attention ORDER BY id')
    .all()
    .flatMap((row) => {
      const item = json(row, 'data') as AttentionItem | null;
      return item === null ? [] : [item];
    })
    .sort((a, b) => a.since.localeCompare(b.since) || a.id.localeCompare(b.id));
}

/** Keeps a mission's team as it was read, in place of what was there. Returns true when it is not what it was. */
export function saveTree(db: DatabaseSync, tree: StoredTree): boolean {
  const data = JSON.stringify(tree.agents);
  const row = db
    .prepare('SELECT source, data FROM conductor_trees WHERE mission = ?')
    .get(tree.mission);
  db.prepare(
    `INSERT INTO conductor_trees (mission, source, data, read_at) VALUES (?, ?, ?, ?)
     ON CONFLICT (mission) DO UPDATE SET
       source = excluded.source, data = excluded.data, read_at = excluded.read_at`,
  ).run(tree.mission, tree.source, data, tree.readAt);
  return row?.['source'] !== tree.source || row['data'] !== data;
}

function treeOf(row: Row): StoredTree | null {
  const agents = json(row, 'data') as TreeAgent[] | null;
  const mission = text(row, 'mission');
  const readAt = text(row, 'read_at');
  const source = text(row, 'source');
  if (agents === null || mission === null || readAt === null) return null;
  if (source !== 'conductor' && source !== 'manifest') return null;
  return { mission, source, agents, readAt };
}

/** The last known team of one mission, or null when none was read. */
export function getTree(db: DatabaseSync, mission: string): StoredTree | null {
  const row = db.prepare('SELECT * FROM conductor_trees WHERE mission = ?').get(mission);
  return row === undefined ? null : treeOf(row);
}

/** The last known teams of the missions among `ids`, by mission. */
export function findTrees(db: DatabaseSync, ids: readonly string[]): Map<string, StoredTree> {
  const trees = new Map<string, StoredTree>();
  const rows = db
    .prepare('SELECT * FROM conductor_trees WHERE mission IN (SELECT value FROM json_each(?))')
    .all(JSON.stringify(ids));
  for (const row of rows) {
    const tree = treeOf(row);
    if (tree !== null) trees.set(tree.mission, tree);
  }
  return trees;
}

/** Every team in the cache. */
export function listTrees(db: DatabaseSync): StoredTree[] {
  return db
    .prepare('SELECT * FROM conductor_trees ORDER BY mission')
    .all()
    .flatMap((row) => {
      const tree = treeOf(row);
      return tree === null ? [] : [tree];
    });
}

/**
 * Forgets everything a Conductor said, when the one at the configured
 * address is another: its missions, teams and what waited would otherwise
 * be shown as this one's, with links to a port that may now be anything.
 * Returns true when there was something to forget.
 */
export function forgetConductorData(db: DatabaseSync): boolean {
  return inTransaction(db, () => {
    let removed = 0;
    for (const table of ['conductor_missions', 'conductor_trees', 'conductor_attention']) {
      removed += Number(db.prepare(`DELETE FROM ${table}`).run().changes);
    }
    removed += Number(
      db.prepare('DELETE FROM sync_state WHERE key IN (?, ?)').run(META_KEY, SKIPPED_KEY).changes,
    );
    return removed > 0;
  });
}

/**
 * Drops what is no longer worth keeping: missions that ended more than
 * {@link KEEP_ENDED_DAYS} ago, missions gone from Conductor and not read for
 * {@link KEEP_GONE_DAYS}, the oldest past {@link MISSIONS_MAX}, and the
 * teams of all of these. Returns how many missions were dropped.
 */
export function removeOldConductorData(db: DatabaseSync, now: Date): number {
  const ago = (days: number) => new Date(now.getTime() - days * DAY).toISOString();
  const old = db
    .prepare(
      `SELECT id FROM conductor_missions
       WHERE (ended_at IS NOT NULL AND ended_at < ?) OR (gone = 1 AND read_at < ?)
       UNION
       SELECT id FROM (
         SELECT id FROM conductor_missions ORDER BY started_at DESC, id LIMIT -1 OFFSET ?
       )`,
    )
    .all(ago(KEEP_ENDED_DAYS), ago(KEEP_GONE_DAYS), MISSIONS_MAX)
    .map((row) => String(row['id']));
  const mission = db.prepare('DELETE FROM conductor_missions WHERE id = ?');
  const tree = db.prepare('DELETE FROM conductor_trees WHERE mission = ?');
  inTransaction(db, () => {
    for (const id of old) {
      mission.run(id);
      tree.run(id);
    }
    // A team whose mission is no longer known, and that was not read for as long.
    db.prepare(
      `DELETE FROM conductor_trees
       WHERE read_at < ? AND mission NOT IN (SELECT id FROM conductor_missions)`,
    ).run(ago(KEEP_GONE_DAYS));
  });
  return old.length;
}
