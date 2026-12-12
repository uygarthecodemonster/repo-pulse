import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readClone } from './read-clone.js';
import { GitError } from './run.js';
import { TempRepos } from './temp-repo.test-support.js';

describe('readClone', () => {
  let repos: TempRepos;
  beforeAll(() => {
    repos = new TempRepos();
  });
  afterAll(() => {
    repos.remove();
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
