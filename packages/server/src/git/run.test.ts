import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GitError, isReadOnly, runGit, runUnchecked } from './run.js';
import { TempRepos } from './temp-repo.test-support.js';

describe('isReadOnly', () => {
  it('allows the commands that only read', () => {
    for (const args of [
      ['status', '--porcelain=v2'],
      ['log', '-1'],
      ['rev-parse', 'HEAD'],
      ['for-each-ref', 'refs/heads'],
      ['stash', 'list'],
      ['config', '--get', 'remote.origin.url'],
      ['remote', 'get-url', 'origin'],
      ['remote'],
      ['worktree', 'list', '--porcelain'],
    ]) {
      expect(isReadOnly(args), args.join(' ')).toBe(true);
    }
  });

  it('refuses everything that can write', () => {
    for (const args of [
      [],
      ['commit', '-m', 'x'],
      ['push'],
      ['fetch'],
      ['pull'],
      ['checkout', 'main'],
      ['reset', '--hard'],
      ['clean', '-fd'],
      ['gc'],
      ['add', '.'],
      ['stash'],
      ['stash', 'pop'],
      ['stash', 'drop'],
      ['config', 'user.name', 'x'],
      ['config', '--unset', 'user.name'],
      ['remote', 'add', 'x', 'y'],
      ['remote', 'set-url', 'origin', 'y'],
      ['worktree', 'add', '../x'],
      ['worktree', 'prune'],
      ['-c', 'alias.status=!rm -rf .', 'status'],
      ['log', '--output=notes.txt'],
      ['log', '-1', '--output', 'notes.txt'],
      ['toString'],
    ]) {
      expect(isReadOnly(args), args.join(' ')).toBe(false);
    }
  });
});

describe('runGit', () => {
  let repos: TempRepos;
  let repo: string;
  beforeAll(() => {
    repos = new TempRepos();
    repo = repos.init('plain');
  });
  afterAll(() => {
    repos.remove();
  });

  it('returns what git printed', async () => {
    expect((await runGit(['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: repo })).trim()).toBe(
      'main',
    );
  });

  it('does not run a command that could write, and leaves the repository alone', async () => {
    const before = repos.git(repo, 'rev-parse', 'HEAD');
    await expect(runGit(['commit', '--allow-empty', '-m', 'x'], { cwd: repo })).rejects.toThrow(
      'not a read-only command',
    );
    expect(repos.git(repo, 'rev-parse', 'HEAD')).toBe(before);
  });

  it('does not rewrite the index when reading the status', async () => {
    repos.write(repo, 'README.md', '# changed\n');
    const index = path.join(repo, '.git', 'index');
    const before = { bytes: readFileSync(index), mtime: statSync(index).mtimeMs };
    await runGit(['status', '--porcelain=v2'], { cwd: repo });
    expect(readFileSync(index).equals(before.bytes)).toBe(true);
    expect(statSync(index).mtimeMs).toBe(before.mtime);
  });

  it('reports a folder that is not a repository as a failure, with git’s words kept apart', async () => {
    const error = await runGit(['rev-parse', 'HEAD'], { cwd: repos.root }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GitError);
    expect((error as GitError).failure).toBe('failed');
    expect((error as GitError).message).toBe('git exited with code 128.');
    expect((error as GitError).stderr).toContain('not a git repository');
  });

  it('says so when git is not installed', async () => {
    const error = await runGit(['status'], { cwd: repo, program: 'git-is-not-here' }).catch(
      (e: unknown) => e,
    );
    expect((error as GitError).failure).toBe('not-installed');
  });

  it('stops a command that takes too long', async () => {
    const error = await runUnchecked(['-e', 'setTimeout(() => {}, 10000)'], {
      cwd: repo,
      program: process.execPath,
      timeoutMs: 200,
    }).catch((e: unknown) => e);
    expect((error as GitError).failure).toBe('timeout');
  });
});
