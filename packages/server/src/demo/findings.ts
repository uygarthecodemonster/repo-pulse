import type { DatabaseSync } from 'node:sqlite';
import type { Finding } from '@repo-pulse/shared';
import { saveCheck, writeStatus } from '../preflight/store.js';

/*
 * What git-preflight found in the demo's uncommitted work. Like the rest
 * of the demo it is invented: preflight is not run, and the checks are
 * written through the store the real pass uses.
 */

const MINUTE = 60_000;

const finding = (
  rule: string,
  name: string,
  severity: Finding['severity'],
  path: string,
  line: number | null,
  message: string,
  fix: string | null,
): Finding => ({
  rule,
  name,
  severity,
  path,
  line,
  message,
  fix,
  secret: severity === 'error' && name.startsWith('secret'),
});

/** The work in progress an agent is in the middle of: leftovers, nothing dangerous. */
const NOTES_ENGINE: Finding[] = [
  finding(
    'PF004',
    'debugger-statement',
    'error',
    'src/sync/merge.py',
    118,
    "Debugger statement 'breakpoint'",
    'Remove the debugger call before committing.',
  ),
  finding(
    'PF005',
    'debug-print',
    'warning',
    'src/sync/merge.py',
    131,
    "Debug output 'print'",
    'Remove it or use the logger.',
  ),
  finding(
    'PF010',
    'missing-test',
    'warning',
    'src/sync/vector_clock.py',
    null,
    'New source file has no matching test change (expected tests/test_vector_clock.py)',
    null,
  ),
];

/** Old uncommitted work, with a credential written into a file. */
const HOMELAB: Finding[] = [
  finding(
    'PF002',
    'secret-assignment',
    'error',
    'ansible/group_vars/all.yml',
    12,
    "Hardcoded credential assigned to 'backup_password'",
    'Remove the value and load it from the environment or a secret manager.',
  ),
  finding(
    'PF007',
    'large-file',
    'warning',
    'backups/router-export.tar',
    null,
    'Large file (38.2 MB)',
    'Keep it out of the repository or track it with Git LFS.',
  ),
  finding(
    'PF006',
    'todo-comment',
    'info',
    'ansible/site.yml',
    27,
    "Comment 'TODO' left in the change",
    null,
  ),
];

/** Writes what preflight would have found in the demo's two clones with uncommitted changes. */
export function seedDemoFindings(db: DatabaseSync, now: Date): void {
  writeStatus(db, { state: 'ready', version: '0.1.0' }, now);
  const check = (name: string, minutes: number, findings: Finding[]) => {
    saveCheck(db, {
      clone: `/home/rowan/code/${name}`,
      stateKey: 'demo',
      checkedAt: new Date(now.getTime() - minutes * MINUTE).toISOString(),
      ok: true,
      findings,
    });
  };
  check('notes-engine', 3, NOTES_ENGINE);
  check('homelab', 55, HOMELAB);
}
