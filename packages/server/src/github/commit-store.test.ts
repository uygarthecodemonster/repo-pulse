import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/open.js';
import { latestCommits, saveCommits } from './commit-store.js';

/* The repositories here are invented. */

const commit = (repo: string, oid: string, at: string) => ({
  repo,
  oid,
  at,
  additions: 1,
  deletions: 1,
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
      { repo: 'rowan-vale/atlas-cli', at: '2026-03-07T18:30:00.000Z' },
      { repo: 'tidewater/harbor-api', at: '2026-01-20T12:00:00.000Z' },
    ]);
  });

  it('is empty with no commits', () => {
    expect(latestCommits(openDatabase(':memory:'))).toEqual([]);
  });
});
