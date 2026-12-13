import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { WINDOWS } from '../sync/tasks.js';
import { OWN_COMMIT_DAYS, readClone } from './read-clone.js';
import { GitError } from './run.js';
import { TempRepos } from './temp-repo.test-support.js';

describe('readClone', () => {
  let repos: TempRepos;
  beforeAll(() => {
    repos = new TempRepos();
    // A global config of the tests' own, empty but for where one test sets an identity in it.
    vi.stubEnv('GIT_CONFIG_GLOBAL', repos.globalConfig);
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await repos.remove();
  });

  /** A clone with a bare repository as its `origin`, with `main` pushed and tracked. */
  function withRemote(name: string): string {
    const remote = repos.initBare(`${name}.git`);
    const dir = repos.init(name);
    repos.git(dir, 'remote', 'add', 'origin', remote);
    repos.git(dir, 'push', '--quiet', '--set-upstream', 'origin', 'main');
    return dir;
  }

  it('reads a clean clone that is level with its remote', async () => {
    const dir = withRemote('clean');
    const now = new Date('2026-03-09T10:00:00.000Z');
    const clone = await readClone(dir, now);
    expect(clone).toEqual({
      path: dir,
      name: 'clean',
      repoId: null,
      hasRemote: true,
      branch: 'main',
      upstream: 'origin/main',
      ahead: 0,
      behind: 0,
      changed: 0,
      staged: 0,
      conflicted: 0,
      untracked: 0,
      stashes: 0,
      unpushedBranches: [],
      lastCommitAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.000Z$/) as string,
      // No identity is set for it.
      ownCommitAt: null,
      scannedAt: '2026-03-09T10:00:00.000Z',
    });
  });

  it('counts commits ahead and behind', async () => {
    const dir = withRemote('diverged');
    // Two commits arrive on the remote through a second clone.
    const other = path.join(repos.root, 'diverged-other');
    repos.git(repos.root, 'clone', '--quiet', path.join(repos.root, 'diverged.git'), other);
    repos.git(other, 'config', 'commit.gpgsign', 'false');
    repos.commit(other, 'one.txt', '1\n', 'One');
    repos.commit(other, 'two.txt', '2\n', 'Two');
    repos.git(other, 'push', '--quiet');
    // Three commits are made here and not pushed.
    for (const n of ['a', 'b', 'c']) repos.commit(dir, `${n}.txt`, `${n}\n`, `Add ${n}`);
    repos.git(dir, 'fetch', '--quiet');

    expect(await readClone(dir)).toMatchObject({ ahead: 3, behind: 2, unpushedBranches: ['main'] });
  });

  it('counts uncommitted, staged and untracked files', async () => {
    const dir = withRemote('dirty');
    repos.commit(dir, 'tracked.txt', 'one\n', 'Add tracked');
    repos.write(dir, 'tracked.txt', 'two\n');
    repos.write(dir, 'README.md', '# changed\n');
    repos.git(dir, 'add', 'README.md');
    repos.write(dir, 'new file.txt', 'new\n');
    repos.write(dir, 'folder/a.txt', 'a\n');
    repos.write(dir, 'folder/b.txt', 'b\n');

    expect(await readClone(dir)).toMatchObject({
      changed: 2,
      staged: 1,
      conflicted: 0,
      untracked: 2,
      ahead: 1,
    });
  });

  it('counts stashes', async () => {
    const dir = withRemote('stashed');
    for (const text of ['first\n', 'second\n']) {
      repos.write(dir, 'README.md', text);
      repos.git(dir, 'stash', 'push', '--quiet');
    }
    expect(await readClone(dir)).toMatchObject({ stashes: 2, changed: 0 });
  });

  it('reads a detached HEAD', async () => {
    const dir = withRemote('detached');
    repos.commit(dir, 'next.txt', 'next\n', 'Next');
    repos.git(dir, 'checkout', '--quiet', '--detach', 'HEAD~1');
    expect(await readClone(dir)).toMatchObject({
      branch: null,
      upstream: null,
      ahead: null,
      behind: null,
      unpushedBranches: ['main'],
    });
  });

  it('lists a branch that was never pushed, and has nothing to compare it with', async () => {
    const dir = withRemote('no-upstream');
    repos.git(dir, 'checkout', '--quiet', '-b', 'feat/local-only');
    repos.commit(dir, 'work.txt', 'work\n', 'Work');
    expect(await readClone(dir)).toMatchObject({
      branch: 'feat/local-only',
      upstream: null,
      ahead: null,
      behind: null,
      unpushedBranches: ['feat/local-only'],
    });
  });

  it('does not list a branch whose upstream was deleted after a merge', async () => {
    const dir = withRemote('merged');
    repos.git(dir, 'checkout', '--quiet', '-b', 'feat/done');
    repos.commit(dir, 'done.txt', 'done\n', 'Done');
    repos.git(dir, 'push', '--quiet', '--set-upstream', 'origin', 'feat/done');
    repos.git(dir, 'push', '--quiet', 'origin', '--delete', 'feat/done');
    repos.git(dir, 'checkout', '--quiet', 'main');
    expect(await readClone(dir)).toMatchObject({ unpushedBranches: [] });
  });

  it('reads a repository with no remote', async () => {
    const dir = repos.init('local-only');
    repos.commit(dir, 'more.txt', 'more\n', 'More');
    expect(await readClone(dir)).toMatchObject({
      repoId: null,
      hasRemote: false,
      upstream: null,
      ahead: null,
      unpushedBranches: [],
    });
  });

  it('reads a repository with no commits yet', async () => {
    const dir = path.join(repos.root, 'empty');
    mkdirSync(dir);
    repos.git(dir, 'init', '--quiet', '--initial-branch=main');
    repos.write(dir, 'first.txt', 'first\n');
    expect(await readClone(dir)).toMatchObject({
      branch: 'main',
      lastCommitAt: null,
      ownCommitAt: null,
      untracked: 1,
      unpushedBranches: [],
    });
  });

  it('counts files in a merge conflict', async () => {
    const dir = repos.init('conflicted');
    repos.git(dir, 'checkout', '--quiet', '-b', 'other');
    repos.commit(dir, 'README.md', '# theirs\n', 'Theirs');
    repos.git(dir, 'checkout', '--quiet', 'main');
    repos.commit(dir, 'README.md', '# ours\n', 'Ours');
    expect(() => repos.git(dir, 'merge', '--quiet', 'other')).toThrow();
    expect(await readClone(dir)).toMatchObject({ changed: 1, conflicted: 1 });
  });

  it('matches a GitHub remote without keeping credentials from its address', async () => {
    const dir = repos.init('with-github');
    repos.git(dir, 'remote', 'add', 'upstream', 'https://github.com/tidewater/harbor-api.git');
    repos.git(
      dir,
      'remote',
      'add',
      'origin',
      'https://sam:not-a-real-token@github.com/Rowan-Vale/Harbor-API.git',
    );
    const clone = await readClone(dir);
    expect(clone).toMatchObject({ repoId: 'rowan-vale/harbor-api', hasRemote: true });
    expect(JSON.stringify(clone)).not.toContain('not-a-real-token');
  });

  it('uses another remote when there is no origin', async () => {
    const dir = repos.init('no-origin');
    repos.git(dir, 'remote', 'add', 'github', 'git@github.com:fernhill-labs/quillmark.git');
    expect(await readClone(dir)).toMatchObject({ repoId: 'fernhill-labs/quillmark' });
  });

  it('reads a linked worktree as a clone of its own', async () => {
    const dir = withRemote('main-tree');
    const tree = path.join(repos.root, 'linked-tree');
    repos.git(dir, 'worktree', 'add', '--quiet', '-b', 'feat/in-tree', tree);
    repos.write(tree, 'README.md', '# edited in the worktree\n');
    expect(await readClone(tree)).toMatchObject({
      name: 'linked-tree',
      branch: 'feat/in-tree',
      changed: 1,
    });
    expect(await readClone(dir)).toMatchObject({ branch: 'main', changed: 0 });
  });

  describe("when the clone's own identity last committed", () => {
    const now = new Date('2026-03-09T10:00:00.000Z');
    const ash = (at: string) => ({ email: 'ash@example.invalid', at });

    it('takes the latest on any branch, pushed or not, and on the remote', async () => {
      const dir = withRemote('own-work');
      // Set for this clone only, and spelled as people type it.
      repos.git(dir, 'config', 'user.email', 'Ash@Example.invalid');
      // A branch pushed for weeks, with no pull request: the work that counted nowhere before.
      repos.git(dir, 'checkout', '--quiet', '-b', 'feat/pushed');
      repos.commitAs(dir, 'pushed.txt', 'Pushed', ash('2026-03-02T09:00:00+01:00'));
      repos.git(dir, 'push', '--quiet', '--set-upstream', 'origin', 'feat/pushed');
      repos.git(dir, 'checkout', '--quiet', 'main');
      repos.git(dir, 'checkout', '--quiet', '-b', 'feat/older');
      repos.commitAs(dir, 'older.txt', 'Older', ash('2026-02-20T09:00:00Z'));
      // A Conductor team's branch: its agents commit as the user, and it counts by its mission.
      repos.git(dir, 'checkout', '--quiet', '-b', 'conductor/m-7f3a/team');
      repos.commitAs(dir, 'team.txt', 'Team', ash('2026-03-07T12:00:00Z'));
      repos.git(dir, 'checkout', '--quiet', 'main');
      // Someone else's later commit, and the tester's from the clone's start, are not the user's.
      repos.commitAs(dir, 'theirs.txt', 'Theirs', {
        email: 'kit@example.invalid',
        at: '2026-03-08T12:00:00Z',
      });

      expect(await readClone(dir, now)).toMatchObject({
        branch: 'main',
        ownCommitAt: '2026-03-02T08:00:00.000Z',
      });

      // Pushed from another machine, and here only as a remote-tracking branch once fetched.
      const other = path.join(repos.root, 'own-work-other');
      repos.git(repos.root, 'clone', '--quiet', path.join(repos.root, 'own-work.git'), other);
      repos.git(other, 'checkout', '--quiet', '-b', 'feat/elsewhere');
      repos.commitAs(other, 'elsewhere.txt', 'Elsewhere', ash('2026-03-05T16:30:00Z'));
      repos.git(other, 'push', '--quiet', 'origin', 'feat/elsewhere');
      repos.git(dir, 'fetch', '--quiet');
      expect(await readClone(dir, now)).toMatchObject({ ownCommitAt: '2026-03-05T16:30:00.000Z' });
    });

    it("leaves out someone else's merge of the user's work, once fetched", async () => {
      const dir = withRemote('own-merged');
      repos.git(dir, 'config', 'user.email', 'ash@example.invalid');
      repos.commitAs(dir, 'mine.txt', 'Mine', ash('2026-03-02T10:00:00Z'));
      repos.git(dir, 'push', '--quiet');
      // A collaborator squash merges the user's pull request: written by the user, as of the merge.
      const other = path.join(repos.root, 'own-merged-other');
      repos.git(repos.root, 'clone', '--quiet', path.join(repos.root, 'own-merged.git'), other);
      repos.commitAs(other, 'squashed.txt', 'Squashed', {
        ...ash('2026-03-08T15:00:00Z'),
        committedBy: 'kit@example.invalid',
      });
      repos.git(other, 'push', '--quiet', 'origin', 'main');
      repos.git(dir, 'fetch', '--quiet');
      expect(await readClone(dir, now)).toMatchObject({ ownCommitAt: '2026-03-02T10:00:00.000Z' });
    });

    it('looks back as far as the cache keeps commits, and no further', async () => {
      expect(OWN_COMMIT_DAYS).toBe(WINDOWS.commitDays);
      const dir = repos.init('own-long-ago');
      repos.git(dir, 'config', 'user.email', 'ash@example.invalid');
      repos.commitAs(dir, 'old.txt', 'Old', ash('2025-03-01T10:00:00Z'));
      expect(await readClone(dir, now)).toMatchObject({ ownCommitAt: null });
      repos.commitAs(dir, 'recent.txt', 'Recent', ash('2025-03-03T10:00:00Z'));
      expect(await readClone(dir, now)).toMatchObject({ ownCommitAt: '2025-03-03T10:00:00.000Z' });
    });

    it('matches the address as it is, whole', async () => {
      // Every commit here is the tester's, sam@example.invalid.
      const dir = repos.init('own-address');
      const ownAs = async (email: string) => {
        repos.git(dir, 'config', 'user.email', email);
        return (await readClone(dir)).ownCommitAt;
      };
      // As a pattern, the dot would match the "a" of the tester's address.
      expect(await ownAs('s.m@example.invalid')).toBeNull();
      // Part of the tester's address is not an address.
      expect(await ownAs('am@example.invalid')).toBeNull();
      expect(await ownAs('SAM@example.invalid')).toEqual(expect.any(String));
    });

    it('knows none without an identity', async () => {
      const dir = repos.init('no-identity');
      repos.commitAs(dir, 'mine.txt', 'Mine', ash('2026-03-08T10:00:00Z'));
      expect(await readClone(dir, now)).toMatchObject({ ownCommitAt: null });
    });

    it('takes the identity from the global config when the clone has none', async () => {
      const dir = repos.init('global-identity');
      repos.commitAs(dir, 'mine.txt', 'Mine', ash('2026-03-08T10:00:00Z'));
      repos.git(dir, 'config', '--file', repos.globalConfig, 'user.email', 'ash@example.invalid');
      try {
        expect(await readClone(dir, now)).toMatchObject({
          ownCommitAt: '2026-03-08T10:00:00.000Z',
        });
      } finally {
        repos.git(dir, 'config', '--file', repos.globalConfig, '--unset', 'user.email');
      }
    });

    it('dates by when the work was written, even when it was rebased later', async () => {
      const dir = repos.init('own-rebased');
      repos.git(dir, 'config', 'user.email', 'ash@example.invalid');
      repos.git(dir, 'checkout', '--quiet', '-b', 'feat/newer');
      repos.commitAs(dir, 'newer.txt', 'Newer', ash('2026-03-05T10:00:00Z'));
      repos.git(dir, 'checkout', '--quiet', 'main');
      // Written a month before, and rebased since: it is listed first, by its newer commit date.
      repos.git(dir, 'checkout', '--quiet', '-b', 'feat/rebased');
      repos.commitAs(dir, 'rebased.txt', 'Rebased', {
        ...ash('2026-02-01T10:00:00Z'),
        committedAt: '2026-03-08T10:00:00Z',
      });
      // Written well over a year ago and rebased this week: outside the window, as it was written.
      repos.commitAs(dir, 'ancient.txt', 'Ancient', {
        ...ash('2024-11-01T10:00:00Z'),
        committedAt: '2026-03-08T11:00:00Z',
      });
      expect(await readClone(dir, now)).toMatchObject({ ownCommitAt: '2026-03-05T10:00:00.000Z' });
    });

    it("leaves out a Conductor team's branch, checked out or fetched, but not a detached HEAD", async () => {
      const dir = withRemote('own-team');
      repos.git(dir, 'config', 'user.email', 'ash@example.invalid');
      repos.commitAs(dir, 'mine.txt', 'Mine', ash('2026-03-01T10:00:00Z'));
      // A team's branch pushed from Conductor's worktree, and here once fetched.
      const other = path.join(repos.root, 'own-team-other');
      repos.git(repos.root, 'clone', '--quiet', path.join(repos.root, 'own-team.git'), other);
      repos.git(other, 'checkout', '--quiet', '-b', 'conductor/m-2c9d/team');
      repos.commitAs(other, 'pushed.txt', 'Pushed', ash('2026-03-06T10:00:00Z'));
      repos.git(other, 'push', '--quiet', 'origin', 'conductor/m-2c9d/team');
      repos.git(dir, 'fetch', '--quiet');
      // The user looks over a finished team's work on its branch.
      repos.git(dir, 'checkout', '--quiet', '-b', 'conductor/m-7f3a/team');
      repos.commitAs(dir, 'team.txt', 'Team', ash('2026-03-07T10:00:00Z'));
      expect(await readClone(dir, now)).toMatchObject({
        branch: 'conductor/m-7f3a/team',
        ownCommitAt: '2026-03-01T10:00:00.000Z',
      });

      // A commit on no branch at all is the user's own.
      repos.git(dir, 'checkout', '--quiet', '--detach', 'main');
      repos.commitAs(dir, 'loose.txt', 'Loose', ash('2026-03-08T10:00:00Z'));
      expect(await readClone(dir, now)).toMatchObject({
        branch: null,
        ownCommitAt: '2026-03-08T10:00:00.000Z',
      });
    });

    it('keeps what the last scan found when the log fails, and reads the rest', async () => {
      const dir = repos.init('own-broken');
      repos.git(dir, 'config', 'user.email', 'ash@example.invalid');
      repos.commitAs(dir, 'mine.txt', 'Mine', ash('2026-03-08T10:00:00Z'));
      repos.write(dir, 'draft.txt', 'draft\n');
      // A remote-tracking branch that names a commit this clone does not have: only that log fails.
      repos.write(dir, '.git/refs/remotes/origin/broken', `${'1'.repeat(40)}\n`);
      const known = '2026-02-14T09:00:00.000Z';
      expect(await readClone(dir, now, known)).toMatchObject({
        branch: 'main',
        untracked: 1,
        lastCommitAt: '2026-03-08T10:00:00.000Z',
        ownCommitAt: known,
      });
      expect(await readClone(dir, now)).toMatchObject({ untracked: 1, ownCommitAt: null });
    });
  });

  it('rejects a folder that is not a repository', async () => {
    await expect(readClone(repos.root)).rejects.toBeInstanceOf(GitError);
  });

  it('leaves the repository exactly as it found it', async () => {
    const dir = withRemote('untouched');
    repos.write(dir, 'README.md', '# dirty\n');
    const before = [
      repos.git(dir, 'status', '--porcelain=v2', '--branch'),
      repos.git(dir, 'stash', 'list'),
    ];
    await readClone(dir);
    expect([
      repos.git(dir, 'status', '--porcelain=v2', '--branch'),
      repos.git(dir, 'stash', 'list'),
    ]).toEqual(before);
  });
});
