import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { migrate } from '../db/migrate.js';
import { MIGRATIONS } from '../db/migrations.js';
import { openDatabase } from '../db/open.js';
import { latestCommits, saveCommits } from './commit-store.js';

/* The repositories here are invented. */

const commit = (repo: string, oid: string, at: string, committedByUser?: boolean) => ({
  repo,
  oid,
  at,
  additions: 1,
  deletions: 1,
  ...(committedByUser === undefined ? {} : { committedByUser }),
});

describe('latestCommits', () => {
  it("reads the time of each repository's latest commit, once each", () => {
    const db = openDatabase(':memory:');
    saveCommits(db, [
      commit('rowan-vale/atlas-cli', 'a1', '2026-03-01T09:00:00.000Z'),
      commit('rowan-vale/atlas-cli', 'a2', '2026-03-07T18:30:00.000Z'),
      commit('rowan-vale/atlas-cli', 'a3', '2026-02-11T08:00:00.000Z'),
      commit('tidewater/harbor-api', 'h1', '2026-01-20T12:00:00.000Z'),
    ]);
    expect(latestCommits(db).sort((a, b) => a.repo.localeCompare(b.repo, 'en'))).toEqual([
      {
        repo: 'rowan-vale/atlas-cli',
        at: '2026-03-07T18:30:00.000Z',
        selfCommittedAt: '2026-03-07T18:30:00.000Z',
      },
      {
        repo: 'tidewater/harbor-api',
        at: '2026-01-20T12:00:00.000Z',
        selfCommittedAt: '2026-01-20T12:00:00.000Z',
      },
    ]);
  });

  it('also reads the latest commit the user committed themselves, when someone else merged later ones', () => {
    const db = openDatabase(':memory:');
    saveCommits(db, [
      commit('rowan-vale/atlas-cli', 'a1', '2026-03-01T09:00:00.000Z', true),
      commit('rowan-vale/atlas-cli', 'a2', '2026-03-07T18:30:00.000Z', false),
      commit('tidewater/harbor-api', 'h1', '2026-01-20T12:00:00.000Z', false),
    ]);
    expect(latestCommits(db).sort((a, b) => a.repo.localeCompare(b.repo, 'en'))).toEqual([
      {
        repo: 'rowan-vale/atlas-cli',
        at: '2026-03-07T18:30:00.000Z',
        selfCommittedAt: '2026-03-01T09:00:00.000Z',
      },
      { repo: 'tidewater/harbor-api', at: '2026-01-20T12:00:00.000Z', selfCommittedAt: null },
    ]);
  });

  it("takes the commits stored before it knew who committed them as the user's own, as they were", () => {
    const db = new DatabaseSync(':memory:');
    const before = MIGRATIONS.findIndex((m) => m.name.includes('committed a commit themselves'));
    migrate(db, MIGRATIONS.slice(0, before));
    db.prepare(
      "INSERT INTO commits (repo, oid, at, additions, deletions) VALUES ('rowan-vale/atlas-cli', 'a1', ?, 1, 1)",
    ).run('2026-03-01T09:00:00.000Z');
    migrate(db);
    expect(latestCommits(db)).toEqual([
      {
        repo: 'rowan-vale/atlas-cli',
        at: '2026-03-01T09:00:00.000Z',
        selfCommittedAt: '2026-03-01T09:00:00.000Z',
      },
    ]);
  });

  it('is empty with no commits', () => {
    expect(latestCommits(openDatabase(':memory:'))).toEqual([]);
  });
});
