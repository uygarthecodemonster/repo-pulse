import { rmSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openDatabase } from '../db/open.js';
import { listClones } from './clone-store.js';
import { refreshClones } from './refresh.js';
import { TempRepos } from './temp-repo.test-support.js';

describe('refreshClones', () => {
  let repos: TempRepos;
  let one: string;
  let two: string;
  const options = () => ({
    roots: [path.join(repos.root, 'code'), path.join(repos.root, 'none')],
    maxDepth: 2,
  });

  beforeAll(() => {
    repos = new TempRepos();
    one = repos.init('code/one');
    two = repos.init('code/group/two');
  });
  afterAll(() => repos.remove());

  it('finds, reads and stores every clone, then reports only what changes', async () => {
    const db = openDatabase(':memory:');

    const first = await refreshClones(db, options());
    expect(first).toEqual({
      total: 2,
      changed: [two, one].sort(),
      removed: 0,
      failed: [],
      missingRoots: [path.join(repos.root, 'none')],
    });
    expect(
      listClones(db)
        .map((clone) => clone.name)
        .sort(),
    ).toEqual(['one', 'two']);

    // Nothing happened on disk, so nothing is reported, even though time has passed.
    const later = () => new Date('2030-01-01T00:00:00.000Z');
    expect(await refreshClones(db, { ...options(), now: later })).toMatchObject({
      total: 2,
      changed: [],
    });

    repos.write(one, 'README.md', '# edited\n');
    const second = await refreshClones(db, { ...options(), concurrency: 1 });
    expect(second.changed).toEqual([one]);
    expect(listClones(db).find((clone) => clone.path === one)).toMatchObject({ changed: 1 });
  });

  it('keeps going when one clone cannot be read, and keeps what it knew', async () => {
    const db = openDatabase(':memory:');
    await refreshClones(db, options());

    // A folder that looks like a repository to the scan and is not one to git: a worktree whose
    // repository is gone. Git fails there at once, without looking for a repository in the
    // folders above, which a test cannot know.
    const broken = path.join(repos.root, 'code', 'broken');
    repos.write(broken, '.git', 'gitdir: gone\n');
    try {
      const result = await refreshClones(db, { ...options(), concurrency: 0 });
      expect(result.failed).toEqual([{ path: broken, failure: 'failed' }]);
      expect(result.total).toBe(2);
    } finally {
      rmSync(broken, { recursive: true, force: true });
    }
  });

  it('keeps when the user last committed when only that cannot be read', async () => {
    const db = openDatabase(':memory:');
    const dir = repos.init('own/clone');
    repos.git(dir, 'config', 'user.email', 'ash@example.invalid');
    repos.commitAs(dir, 'mine.txt', 'Mine', {
      email: 'ash@example.invalid',
      at: '2026-03-08T10:00:00Z',
    });
    const own = {
      roots: [path.join(repos.root, 'own')],
      maxDepth: 2,
      now: () => new Date('2026-03-09T10:00:00.000Z'),
    };
    await refreshClones(db, own);
    expect(listClones(db)).toMatchObject([{ ownCommitAt: '2026-03-08T10:00:00.000Z' }]);

    // A remote-tracking branch that names a commit the clone does not have fails that log alone.
    repos.write(dir, '.git/refs/remotes/origin/broken', `${'1'.repeat(40)}\n`);
    expect(await refreshClones(db, own)).toMatchObject({ changed: [], failed: [] });
    expect(listClones(db)).toMatchObject([{ ownCommitAt: '2026-03-08T10:00:00.000Z' }]);
  });

  it('forgets a clone that is no longer on disk', async () => {
    const db = openDatabase(':memory:');
    await refreshClones(db, options());
    const result = await refreshClones(db, {
      roots: [path.join(repos.root, 'code', 'group')],
      maxDepth: 2,
    });
    expect(result).toMatchObject({ total: 1, removed: 1, changed: [] });
    expect(listClones(db).map((clone) => clone.name)).toEqual(['two']);
  });

  it('passes on an error that is not about git', async () => {
    const db = openDatabase(':memory:');
    db.close();
    await expect(refreshClones(db, options())).rejects.toThrow();
  });
});
