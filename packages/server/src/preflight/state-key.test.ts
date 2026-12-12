import { utimesSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TempRepos } from '../git/temp-repo.test-support.js';
import { stateKey } from './state-key.js';

let repos: TempRepos;
beforeAll(() => {
  repos = new TempRepos();
});
afterAll(() => {
  repos.remove();
});

/** Writes a file as if at a given second, so that two writes are never taken for one. */
function writeAt(dir: string, file: string, text: string, second: number) {
  repos.write(dir, file, text);
  utimesSync(path.join(dir, file), second, second);
}

describe('stateKey', () => {
  it('is empty for a clean clone, and for one with only untracked files', async () => {
    const dir = repos.init('clean');
    expect(await stateKey(dir)).toBe('');
    repos.write(dir, 'notes.txt', 'new and untracked\n');
    expect(await stateKey(dir)).toBe('');
  });

  it('changes when the uncommitted work changes, and not otherwise', async () => {
    const dir = repos.init('work');
    repos.commit(dir, 'src/app.py', 'print("one")\n', 'Add app');
    writeAt(dir, 'src/app.py', 'print("two")\n', 1_700_000_000);
    const first = await stateKey(dir);
    expect(first).toMatch(/^[0-9a-f]{64}$/);
    expect(await stateKey(dir)).toBe(first);

    // The same file, edited again: the list of changed files is the same, the work is not.
    writeAt(dir, 'src/app.py', 'print("three")\n', 1_700_000_100);
    const second = await stateKey(dir);
    expect(second).not.toBe(first);

    // Staging it changes what a commit would hold.
    repos.git(dir, 'add', '--', 'src/app.py');
    const staged = await stateKey(dir);
    expect(staged).not.toBe(second);

    // Another changed file, a deleted one and a renamed one each change it too.
    repos.commit(dir, 'old.txt', 'old\n', 'Add old');
    const committed = await stateKey(dir);
    expect(committed).toBe('');
    repos.git(dir, 'rm', '--quiet', '--', 'old.txt');
    const deleted = await stateKey(dir);
    expect(deleted).toMatch(/^[0-9a-f]{64}$/);
    repos.git(dir, 'mv', 'src/app.py', 'src/main.py');
    expect(await stateKey(dir)).not.toBe(deleted);
  });

  it('is null where git cannot say', async () => {
    expect(await stateKey(path.join(repos.root, 'no-such-folder'))).toBeNull();
  });
});
