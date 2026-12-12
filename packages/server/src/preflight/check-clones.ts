import type { DatabaseSync } from 'node:sqlite';
import type { Config } from '@repo-pulse/shared';
import { listClones } from '../git/clone-store.js';
import {
  checkClone,
  DEFAULT_PROGRAM,
  detect,
  execProgram,
  type Detected,
  type Exec,
} from './run.js';
import { stateKey as readStateKey } from './state-key.js';
import { getCheck, removeChecksExcept, saveCheck, writeStatus } from './store.js';

/** At most this many clones are checked in one pass. The others wait for the next. */
export const MAX_CHECKS_PER_PASS = 3;
/** How long an answer to "is preflight installed?" is believed. */
export const DETECT_EVERY_MS = 10 * 60_000;

export interface CheckClonesOptions {
  db: DatabaseSync;
  config: Config['preflight'];
  now: () => Date;
  exec?: Exec;
  /** The fingerprint of a clone's uncommitted work. */
  stateKey?: (folder: string) => Promise<string | null>;
}

export interface CheckClonesResult {
  /** How many clones preflight was run for. */
  checked: number;
  /** True when anything in the cache is different from before. */
  changed: boolean;
}

/**
 * Makes the function the sync calls again and again. Each pass looks at
 * the clones with uncommitted changes to tracked files and runs preflight
 * for the ones whose changes are not the ones it last checked: one clone
 * at a time, a few per pass. A clone that is clean again loses its
 * findings.
 *
 * When preflight is not installed nothing is run and nothing fails: the
 * cache says so, and it is looked for again every ten minutes.
 */
export function createClonesChecker({
  db,
  config,
  now,
  exec = execProgram,
  stateKey = readStateKey,
}: CheckClonesOptions): () => Promise<CheckClonesResult> {
  const program = config.path === '' ? DEFAULT_PROGRAM : config.path;
  let detected: (Detected & { at: number }) | null = null;

  return async () => {
    if (!config.enabled) {
      const removed = removeChecksExcept(db, []);
      const changed = writeStatus(db, { state: 'off', version: null }, now());
      return { checked: 0, changed: changed || removed > 0 };
    }
    if (detected === null || now().getTime() - detected.at >= DETECT_EVERY_MS) {
      detected = { ...(await detect(exec, program)), at: now().getTime() };
    }
    let changed = writeStatus(
      db,
      { state: detected.state, version: detected.state === 'ready' ? detected.version : null },
      now(),
    );
    if (detected.state !== 'ready') return { checked: 0, changed };

    const dirty = listClones(db).filter((clone) => clone.changed > 0 || clone.staged > 0);
    changed =
      removeChecksExcept(
        db,
        dirty.map((clone) => clone.path),
      ) > 0 || changed;

    let checked = 0;
    for (const clone of dirty) {
      if (checked >= MAX_CHECKS_PER_PASS) break;
      const key = await stateKey(clone.path);
      // Git could not say, or the scan is a moment behind and the clone is clean by now.
      if (key === null || key === '') continue;
      if (getCheck(db, clone.path)?.stateKey === key) continue;
      const report = await checkClone(exec, program, clone.path);
      checked++;
      changed = true;
      saveCheck(db, {
        clone: clone.path,
        stateKey: key,
        checkedAt: now().toISOString(),
        ok: report.problem === undefined,
        findings: report.problem === undefined ? report.findings : [],
      });
      // It was there a moment ago and is gone now: look for it again on the next pass.
      if (report.problem === 'preflight is not installed.') detected = null;
    }
    return { checked, changed };
  };
}
