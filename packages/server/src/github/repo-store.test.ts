import type { Repository } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/open.js';
import { listRepos, replaceRepos } from './repo-store.js';
import { mapRepo } from './repos-query.js';
import { repoNode } from './repos.test-support.js';

const NOW = new Date('2026-03-09T10:00:00.000Z');
const repo = (nameWithOwner: string, changes: Partial<Repository> = {}): Repository => ({
  ...mapRepo(
    repoNode({ nameWithOwner, name: nameWithOwner.split('/')[1] ?? '' }),
    'rowan-vale',
    NOW,
  ),
  ...changes,
});

describe('replaceRepos and listRepos', () => {
  it('returns what was stored, field for field', () => {
    const db = openDatabase(':memory:');
    const full = repo('rowan-vale/atlas-cli');
    const sparse = repo('tidewater/harbor-api', {
      description: null,
      visibility: 'private',
      relation: 'organization',
      isFork: true,
      upstream: 'someone/harbor-api',
      isArchived: true,
      defaultBranch: null,
      language: null,
      pushedAt: null,
    });
    expect(replaceRepos(db, [sparse, full])).toBe(0);
    expect(listRepos(db)).toEqual([full, sparse]);
  });

  it('updates a repository that is already there', () => {
    const db = openDatabase(':memory:');
    replaceRepos(db, [repo('rowan-vale/atlas-cli', { stars: 1 })]);
    replaceRepos(db, [repo('rowan-vale/atlas-cli', { stars: 2, openPullRequests: 9 })]);
    expect(listRepos(db)).toMatchObject([{ stars: 2, openPullRequests: 9 }]);
  });

  it('drops the repositories that are no longer in the list, and says how many', () => {
    const db = openDatabase(':memory:');
    replaceRepos(db, [repo('a/one'), repo('a/two'), repo('a/three')]);
    expect(replaceRepos(db, [repo('a/two')])).toBe(2);
    expect(listRepos(db).map((r) => r.id)).toEqual(['a/two']);
  });

  it('stores all of a list or none of it', () => {
    const db = openDatabase(':memory:');
    replaceRepos(db, [repo('a/one')]);
    const broken = repo('a/two', { relation: 'stranger' as Repository['relation'] });
    expect(() => replaceRepos(db, [repo('a/three'), broken])).toThrow(/CHECK/);
    expect(listRepos(db).map((r) => r.id)).toEqual(['a/one']);
  });
});
