import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

/**
 * Temporary git repositories for tests. They are cut off from the machine's
 * own git settings, so a test behaves the same everywhere and can never
 * touch the real configuration, and they use an invented identity.
 */
export class TempRepos {
  readonly root = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'repo-pulse-git-')));
  private readonly env: NodeJS.ProcessEnv;

  constructor() {
    const emptyConfig = path.join(this.root, 'empty.gitconfig');
    writeFileSync(emptyConfig, '');
    this.env = {
      ...process.env,
      GIT_CONFIG_GLOBAL: emptyConfig,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_AUTHOR_NAME: 'Sam Tester',
      GIT_AUTHOR_EMAIL: 'sam@example.invalid',
      GIT_COMMITTER_NAME: 'Sam Tester',
      GIT_COMMITTER_EMAIL: 'sam@example.invalid',
    };
  }

  /** Runs any git command in a folder under the root. This is the tests' own git, not the product's. */
  git(dir: string, ...args: string[]): string {
    return execFileSync('git', args, { cwd: dir, env: this.env, encoding: 'utf8' }).trim();
  }

  /** Creates a repository with one commit on `main`. */
  init(name: string): string {
    const dir = path.join(this.root, name);
    mkdirSync(dir, { recursive: true });
    this.git(dir, 'init', '--quiet', '--initial-branch=main');
    this.git(dir, 'config', 'core.autocrlf', 'false');
    this.git(dir, 'config', 'commit.gpgsign', 'false');
    this.commit(dir, 'README.md', '# test\n', 'Add readme');
    return dir;
  }

  /** Creates a bare repository to act as a remote. */
  initBare(name: string): string {
    const dir = path.join(this.root, name);
    mkdirSync(dir, { recursive: true });
    this.git(dir, 'init', '--quiet', '--bare', '--initial-branch=main');
    return dir;
  }

  write(dir: string, file: string, text: string): void {
    const target = path.join(dir, file);
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, text);
  }

  commit(dir: string, file: string, text: string, message: string): void {
    this.write(dir, file, text);
    this.git(dir, 'add', '--', file);
    this.git(dir, 'commit', '--quiet', '-m', message);
  }

  /**
   * On Windows a folder cannot be removed while something still holds it, such as the watcher or a
   * git of a server under test. Their handles are let go of only once the event loop runs again, so
   * the retries wait without blocking it.
   */
  remove(): Promise<void> {
    return rm(this.root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}
