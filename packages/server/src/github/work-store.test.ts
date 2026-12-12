import type { Involvement } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/open.js';
import { mapIssue, mapPullRequest } from './work-query.js';
import {
  listIssues,
  listPullRequests,
  removeWork,
  removeWorkClosedBefore,
  saveWork,
  type WorkItem,
} from './work-store.js';
import { issueNode, prNode } from './work.test-support.js';

const NOW = new Date('2026-03-09T10:00:00.000Z');
const involvement: Involvement = {
  mine: true,
  reviewRequested: false,
  assigned: false,
  mentioned: false,
  reviewed: false,
};
const pr = (changes: Parameters<typeof prNode>[0] = {}): WorkItem => ({
  kind: 'pr',
  item: mapPullRequest(prNode(changes), involvement, NOW),
});
const issue = (changes: Parameters<typeof issueNode>[0] = {}): WorkItem => ({
  kind: 'issue',
  item: mapIssue(issueNode(changes), involvement, NOW),
});

describe('the store of pull requests and issues', () => {
  it('returns what was stored, whole, and keeps the two kinds apart', () => {
    const db = openDatabase(':memory:');
    const [one, two] = [pr(), issue()];
    saveWork(db, [one, two]);
    expect(listPullRequests(db)).toEqual([one.item]);
    expect(listIssues(db)).toEqual([two.item]);
  });

  it('replaces an item that is already there', () => {
    const db = openDatabase(':memory:');
    saveWork(db, [pr({ title: 'Old title' })]);
    saveWork(db, [pr({ title: 'New title' })]);
    expect(listPullRequests(db).map((item) => item.title)).toEqual(['New title']);
  });

  it('lists the most recently updated first, and filters by state and repository', () => {
    const db = openDatabase(':memory:');
    saveWork(db, [
      pr({ id: 'a', updatedAt: '2026-03-01T00:00:00Z' }),
      pr({
        id: 'b',
        updatedAt: '2026-03-05T00:00:00Z',
        state: 'MERGED',
        mergedAt: '2026-03-05T00:00:00Z',
      }),
      pr({
        id: 'c',
        updatedAt: '2026-03-03T00:00:00Z',
        repository: { nameWithOwner: 'Rowan-Vale/Tinycron' },
      }),
    ]);
    expect(listPullRequests(db).map((item) => item.id)).toEqual(['b', 'c', 'a']);
    expect(listPullRequests(db, { state: 'open' }).map((item) => item.id)).toEqual(['c', 'a']);
    expect(listPullRequests(db, { repo: 'rowan-vale/tinycron' }).map((item) => item.id)).toEqual([
      'c',
    ]);
    expect(listPullRequests(db, { state: 'merged', repo: 'rowan-vale/tinycron' })).toEqual([]);
  });

  it('forgets items by id', () => {
    const db = openDatabase(':memory:');
    saveWork(db, [pr({ id: 'a' }), pr({ id: 'b' }), issue({ id: 'c' })]);
    removeWork(db, ['a', 'c', 'not-there']);
    expect(listPullRequests(db).map((item) => item.id)).toEqual(['b']);
    expect(listIssues(db)).toEqual([]);
  });

  it('forgets what ended long ago, and never what is still open', () => {
    const db = openDatabase(':memory:');
    saveWork(db, [
      pr({ id: 'old-open', createdAt: '2020-01-01T00:00:00Z' }),
      pr({ id: 'old-merged', state: 'MERGED', mergedAt: '2025-11-01T00:00:00Z' }),
      pr({ id: 'new-merged', state: 'MERGED', mergedAt: '2026-03-01T00:00:00Z' }),
      issue({ id: 'old-closed', state: 'CLOSED', closedAt: '2025-11-01T00:00:00Z' }),
    ]);
    expect(removeWorkClosedBefore(db, new Date('2026-01-01T00:00:00Z'))).toBe(2);
    expect(
      listPullRequests(db)
        .map((item) => item.id)
        .sort(),
    ).toEqual(['new-merged', 'old-open']);
    expect(listIssues(db)).toEqual([]);
  });
});
