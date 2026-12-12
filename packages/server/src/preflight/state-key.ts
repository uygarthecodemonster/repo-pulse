import { createHash } from 'node:crypto';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { runGit } from '../git/run.js';

/** A change with more files than this is told apart by its first ones. */
const MAX_FILES = 2000;

/** The paths `git status --porcelain=v1 -z` lists, with the state of each. */
function entries(output: string): { state: string; path: string }[] {
  const parts = output.split('\0').filter((part) => part !== '');
  const found: { state: string; path: string }[] = [];
  for (let index = 0; index < parts.length; index++) {
    const part = parts[index] ?? '';
    const state = part.slice(0, 2);
    found.push({ state, path: part.slice(3) });
    // A rename or a copy is followed by the path it came from.
    if (state.includes('R') || state.includes('C')) index++;
  }
  return found;
}

/**
 * A fingerprint of a clone's uncommitted changes to tracked files: which
 * files, in which state, and when each was last written. It changes when
 * the work changes and not otherwise, so preflight runs again only then.
 *
 * It is made from git's list of changed files and each file's size and
 * time; no file is opened. An empty string means there is nothing
 * uncommitted for preflight to look at, and null that git could not say.
 */
export async function stateKey(folder: string): Promise<string | null> {
  let status: string;
  try {
    // Untracked files are left out because preflight does not look at them either.
    status = await runGit(['status', '--porcelain=v1', '-z', '--untracked-files=no'], {
      cwd: folder,
    });
  } catch {
    return null;
  }
  const changed = entries(status);
  if (changed.length === 0) return '';
  const hash = createHash('sha256');
  for (const entry of changed.slice(0, MAX_FILES)) {
    const file = await stat(path.join(folder, entry.path)).catch(() => null);
    hash.update(`${entry.state}\0${entry.path}\0`);
    hash.update(file === null ? 'gone' : `${String(file.mtimeMs)}:${String(file.size)}`);
    hash.update('\0');
  }
  hash.update(String(changed.length));
  return hash.digest('hex');
}
