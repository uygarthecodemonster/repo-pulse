import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { readTranscript } from './read-transcript.js';
import { getSession, saveSession } from './session-store.js';

export interface ScanSessionsOptions {
  /** Claude Code's folder, which holds `projects`. */
  dir: string;
  /** Whether to keep session titles. */
  titles: boolean;
}

export interface ScanSessionsResult {
  /** Transcript files found. */
  found: number;
  /** Of those, the ones that had changed and were read. */
  read: number;
  /** Files that could not be read at all. They are tried again next time. */
  failed: number;
}

async function entries(dir: string) {
  try {
    return await readdir(dir, { withFileTypes: true });
  } catch {
    // No such folder: Claude Code is not used here, which is fine.
    return [];
  }
}

/** The transcript files: `projects/<folder>/<session>.jsonl`. Files of helper agents lie deeper and are left out. */
export async function transcriptFiles(dir: string): Promise<string[]> {
  const projects = path.join(dir, 'projects');
  const files: string[] = [];
  for (const project of await entries(projects)) {
    if (!project.isDirectory()) continue;
    for (const entry of await entries(path.join(projects, project.name))) {
      if (entry.isFile() && entry.name.endsWith('.jsonl')) {
        files.push(path.join(projects, project.name, entry.name));
      }
    }
  }
  return files.sort();
}

/**
 * Reads every transcript that changed since it was last read, one at a
 * time, and only the part that was added. It opens the files for reading
 * and changes nothing in Claude Code's folder.
 */
export async function scanSessions(
  db: DatabaseSync,
  { dir, titles }: ScanSessionsOptions,
): Promise<ScanSessionsResult> {
  const files = await transcriptFiles(dir);
  const result: ScanSessionsResult = { found: files.length, read: 0, failed: 0 };
  for (const file of files) {
    try {
      const { size, mtimeMs } = await stat(file);
      const modifiedMs = Math.floor(mtimeMs);
      const known = getSession(db, file);
      const sameSettings = known?.withTitles === titles;
      if (known && sameSettings && known.size === size && known.modifiedMs === modifiedMs) continue;

      // Titles turned on or off: what was kept no longer fits, so the file is read from its start.
      const from = known && sameSettings ? { offset: known.readTo, tally: known.tally } : null;
      const state = await readTranscript(file, from, { titles });
      saveSession(db, {
        file,
        id: path.basename(file, '.jsonl'),
        size,
        modifiedMs,
        readTo: state.offset,
        withTitles: titles,
        tally: state.tally,
      });
      result.read++;
    } catch {
      result.failed++;
    }
  }
  return result;
}
