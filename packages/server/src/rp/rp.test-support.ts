import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll } from 'vitest';
import { databaseFile, openDatabase } from '../db/open.js';
import { seedDemo } from '../demo/seed.js';
import { runRp, type RpIo } from './run.js';

export const NOW = new Date('2026-03-04T12:00:00.000Z');
/** The folder that holds this test file's caches. */
export let dir: string;

/** Call once in a test file: makes the caches before its tests and removes them after. */
export function useCaches(): void {
  beforeAll(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'repo-pulse-rp-'));
    const db = openDatabase(databaseFile(path.join(dir, 'demo')));
    seedDemo(db, NOW, 'UTC');
    db.close();
    openDatabase(databaseFile(path.join(dir, 'empty'))).close();
  });
  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });
}

export interface Run {
  code: number;
  lines: string[];
  errors: string[];
  opened: string[];
}

/** Runs `rp` against one of the test's caches: the demo's world, an empty cache, or none at all. */
export async function rp(
  argv: string[],
  cache = 'demo',
  options: Partial<RpIo> = {},
): Promise<Run> {
  const run: Run = { code: -1, lines: [], errors: [], opened: [] };
  run.code = await runRp(argv, {
    out: (line) => run.lines.push(line),
    err: (line) => run.errors.push(line),
    environment: {
      env: { REPO_PULSE_DATA_DIR: path.join(dir, cache) },
      platform: process.platform,
      homeDir: dir,
    },
    now: () => NOW,
    timeZone: 'UTC',
    width: 200,
    color: false,
    open: (view) => {
      run.opened.push(view);
      return Promise.resolve(0);
    },
    ...options,
  });
  return run;
}

export const json = (run: Run): unknown => JSON.parse(run.lines.join('\n'));
