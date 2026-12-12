import type { DatabaseSync } from 'node:sqlite';
import type { CloneFindings, Preflight, TrackedClone } from '@repo-pulse/shared';
import { listClones } from '../git/clone-store.js';
import { listChecks, readStatus, type StoredCheck } from '../preflight/store.js';
import { cloneRepoId } from './needs.js';

/** The most serious first, and within one severity by file and line. */
const SEVERITY_ORDER = { error: 0, warning: 1, info: 2 } as const;

/** What preflight found, clone by clone, each filed under its repository. A check of a folder that is no clone any more is left out. */
export function describeChecks(
  checks: readonly StoredCheck[],
  clones: readonly TrackedClone[],
): CloneFindings[] {
  const byPath = new Map(clones.map((clone) => [clone.path, clone]));
  return checks.flatMap((check) => {
    const clone = byPath.get(check.clone);
    if (clone === undefined) return [];
    return [
      {
        clone: check.clone,
        repo: cloneRepoId(clone),
        checkedAt: check.checkedAt,
        ok: check.ok,
        findings: [...check.findings].sort(
          (a, b) =>
            Number(b.secret) - Number(a.secret) ||
            SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
            a.path.localeCompare(b.path) ||
            (a.line ?? 0) - (b.line ?? 0),
        ),
      },
    ];
  });
}

export function loadFindings(
  db: DatabaseSync,
  clones: readonly TrackedClone[] = listClones(db),
): CloneFindings[] {
  return describeChecks(listChecks(db), clones);
}

/** Whether preflight is there, and what it found: everywhere, or in one repository. */
export function loadPreflight(db: DatabaseSync, repo: string | null = null): Preflight {
  const found = loadFindings(db);
  return {
    ...readStatus(db),
    clones: repo === null ? found : found.filter((entry) => entry.repo === repo),
  };
}

/** How many secrets preflight found in each repository's uncommitted work. */
export function secretsByRepo(found: readonly CloneFindings[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const entry of found) {
    const secrets = entry.findings.filter((finding) => finding.secret).length;
    if (secrets > 0) counts.set(entry.repo, (counts.get(entry.repo) ?? 0) + secrets);
  }
  return counts;
}
