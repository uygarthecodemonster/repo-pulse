import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { FAKE_TOKEN, printEnvironment, type SeenEnvironment } from './environment.test-support.js';
import { busyUntilEnded, endingAtOnce } from './late-end.test-support.js';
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
  afterAll(() => repos.remove());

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

  describe('the environment', () => {
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it('holds no token, and the settings that keep git quiet', async () => {
      const secrets = {
        GITHUB_TOKEN: FAKE_TOKEN,
        GH_TOKEN: FAKE_TOKEN,
        REPO_PULSE_TELEGRAM_TOKEN: FAKE_TOKEN,
        REPO_PULSE_TELEGRAM_CHAT: '1234',
        REPO_PULSE_CONDUCTOR_TOKEN: FAKE_TOKEN,
      };
      for (const [name, value] of Object.entries(secrets)) vi.stubEnv(name, value);
      vi.stubEnv('REPO_PULSE_DATA_DIR', 'kept');
      const printed = await runUnchecked(
        [
          '-e',
          printEnvironment([
            'REPO_PULSE_DATA_DIR',
            'GIT_OPTIONAL_LOCKS',
            'GIT_TERMINAL_PROMPT',
            'LC_ALL',
          ]),
        ],
        {
          cwd: repo,
          program: process.execPath,
        },
      );
      const seen = JSON.parse(printed) as SeenEnvironment;
      expect(seen.leaked).toBe(false);
      // Named here, not by isSecretVariable, so the check does not trust the code it checks.
      const names = seen.names.map((name) => name.toUpperCase());
      for (const name of Object.keys(secrets)) expect(names, name).not.toContain(name);
      expect(seen.picked).toEqual({
        REPO_PULSE_DATA_DIR: 'kept',
        GIT_OPTIONAL_LOCKS: '0',
        GIT_TERMINAL_PROMPT: '0',
        LC_ALL: 'C',
      });
    });
  });

  it('stops a command that takes too long', async () => {
    // It never ends by itself, so on a machine however busy, only being stopped can end it.
    const error = await runUnchecked(['-e', 'setInterval(() => {}, 1000)'], {
      cwd: repo,
      program: process.execPath,
      timeoutMs: 200,
    }).catch((e: unknown) => e);
    expect((error as GitError).failure).toBe('timeout');
  });

  it('calls a command that failed at once a failure, even when that is seen after its time', async () => {
    const marker = path.join(repos.root, 'failed-at-once');
    const ran = runUnchecked(endingAtOnce(marker), {
      cwd: repo,
      program: process.execPath,
      timeoutMs: 1,
    }).catch((e: unknown) => e);
    busyUntilEnded(marker);
    const error = await ran;
    expect((error as GitError).failure).toBe('failed');
    expect((error as GitError).message).toBe('git exited with code 1.');
  });
});
