import type { Finding, FindingSeverity } from '@repo-pulse/shared';
import { FINDING_SEVERITIES } from '@repo-pulse/shared';

/*
 * The adapter for the report of git-preflight: what
 * `preflight check --all --format json` prints.
 *
 * The shape is preflight's `schema_version` 1:
 *
 *   {
 *     "schema_version": 1,
 *     "tool": { "name": "git-preflight", "version": "0.3.0" },
 *     "source": { "mode": "all", "base": null },
 *     "summary": { "files_checked", "findings", "errors", "warnings", "infos", "blocking" },
 *     "findings": [
 *       { "rule_id", "rule_name", "severity", "path", "line", "message", "snippet", "fix" }
 *     ]
 *   }
 *
 * preflight promises to change that number only when a field is removed or
 * changes meaning, so the adapter reads what it knows and ignores the rest:
 * a field it does not know is skipped, a finding it cannot read is counted
 * and left out, and a report it cannot read at all is a problem in words.
 */

/** The version of the report's shape this adapter was written against. */
export const SCHEMA_VERSION = 1;

export interface Report {
  /** The report's `schema_version`, or null when it names none. */
  schemaVersion: number | null;
  /** True when the report is of a newer shape than this adapter knows. It is read as far as it can be. */
  newer: boolean;
  toolVersion: string | null;
  findings: Finding[];
  /** Findings that could not be read and were left out. */
  skipped: number;
}

export type ParsedReport = (Report & { problem?: never }) | { problem: string };

/** The most findings kept for one clone. A change with more than this has other problems. */
export const MAX_FINDINGS = 500;
const MAX_TEXT = 300;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Text from the report, as one line of bounded length. */
function text(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const line = value.replace(/\p{Cc}+/gu, ' ').trim();
  return line === '' ? null : line.slice(0, MAX_TEXT);
}

/**
 * Whether a rule looks for credentials. preflight's rules for that are
 * PF001 to PF003, named `secret-…`; a rule added later is recognised by
 * its name.
 */
export function isSecretRule(rule: string, name: string | null): boolean {
  return name?.startsWith('secret') === true || /^PF00[123]$/.test(rule);
}

function finding(raw: unknown): Finding | null {
  if (!isObject(raw)) return null;
  const rule = text(raw['rule_id']);
  const path = text(raw['path']);
  if (rule === null || path === null) return null;
  const name = text(raw['rule_name']);
  // A severity this adapter does not know is shown, and blocks nothing.
  const severity: FindingSeverity =
    FINDING_SEVERITIES.find((known) => known === raw['severity']) ?? 'info';
  const line = raw['line'];
  return {
    rule,
    name,
    severity,
    path: path.replaceAll('\\', '/'),
    line: typeof line === 'number' && Number.isInteger(line) && line > 0 ? line : null,
    message: text(raw['message']) ?? name ?? rule,
    fix: text(raw['fix']),
    // Only what preflight itself would block on: its guess at a random-looking string is a warning.
    secret: severity === 'error' && isSecretRule(rule, name),
    // `snippet` is left where it is. preflight masks a secret in it, but the
    // line is the user's code, and nothing here needs it.
  };
}

/** Reads a report. It never throws: what cannot be read is a problem in words. */
export function parseReport(output: string): ParsedReport {
  let data: unknown;
  try {
    data = JSON.parse(output);
  } catch {
    return { problem: 'preflight did not print JSON.' };
  }
  if (!isObject(data) || !Array.isArray(data['findings'])) {
    return { problem: 'The format of preflight’s report was not recognised.' };
  }
  const version = data['schema_version'];
  const schemaVersion = typeof version === 'number' ? version : null;
  const tool = data['tool'];
  const read = data['findings'].map(finding);
  const findings = read.filter((entry) => entry !== null);
  return {
    schemaVersion,
    newer: schemaVersion !== null && schemaVersion > SCHEMA_VERSION,
    toolVersion: isObject(tool) ? text(tool['version']) : null,
    findings: findings.slice(0, MAX_FINDINGS),
    skipped: read.length - findings.length,
  };
}
