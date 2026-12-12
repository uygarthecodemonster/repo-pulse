import { readdir } from 'node:fs/promises';
import path from 'node:path';

export interface ScanResult {
  /** The folder of every repository found, sorted. */
  clones: string[];
  /** Roots that do not exist or cannot be read. They are skipped, not errors. */
  missingRoots: string[];
}

/** Folders that are never worth opening: they hold dependencies, not the user's repositories. */
const SKIPPED = new Set(['node_modules', '$RECYCLE.BIN', 'System Volume Information']);

/**
 * Finds the git repositories below the given folders, looking at most
 * `maxDepth` folders deep (a root itself is depth 0).
 *
 * - A folder is a repository when it holds a `.git` folder, or a `.git`
 *   file, which is what a linked worktree has.
 * - The search does not go inside a repository, so submodules and vendored
 *   clones are not reported as repositories of their own.
 * - Hidden folders and symbolic links are not followed. Links are skipped so
 *   that a loop cannot trap the scan.
 *
 * It only lists folders. It never runs git and never opens a file.
 */
export async function scanForClones(
  roots: readonly string[],
  maxDepth: number,
): Promise<ScanResult> {
  const clones = new Set<string>();
  const missingRoots: string[] = [];

  for (const root of roots) {
    const start = path.resolve(root);
    if ((await list(start)) === null) {
      missingRoots.push(start);
      continue;
    }
    let level = [start];
    for (let depth = 0; depth <= maxDepth && level.length > 0; depth++) {
      const next: string[] = [];
      for (const dir of level) {
        const entries = await list(dir);
        if (entries === null) continue;
        if (entries.some((entry) => entry.name === '.git')) {
          clones.add(dir);
          continue;
        }
        for (const entry of entries) {
          if (entry.isDirectory() && !entry.name.startsWith('.') && !SKIPPED.has(entry.name)) {
            next.push(path.join(dir, entry.name));
          }
        }
      }
      level = next;
    }
  }
  return { clones: [...clones].sort(), missingRoots };
}

/** The entries of a folder, or null when it is missing, is not a folder or may not be read. */
async function list(dir: string) {
  try {
    return await readdir(dir, { withFileTypes: true });
  } catch {
    return null;
  }
}
