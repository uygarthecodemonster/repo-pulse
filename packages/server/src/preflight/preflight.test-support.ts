/*
 * A synthetic sample of what `preflight check --all --format json` prints,
 * in the shape of its `schema_version` 1. It is written by hand after
 * preflight's JSON formatter; every path and value in it is invented, and
 * the "secrets" are masked the way preflight masks them.
 */
export const SAMPLE_REPORT = {
  schema_version: 1,
  tool: { name: 'git-preflight', version: '0.3.0' },
  source: { mode: 'all', base: null },
  summary: { files_checked: 4, findings: 5, errors: 3, warnings: 2, infos: 0, blocking: true },
  findings: [
    {
      rule_id: 'PF001',
      rule_name: 'secret-token',
      severity: 'error',
      path: 'config/deploy.env',
      line: 3,
      message: 'AWS access key ID',
      snippet: 'AWS_ACCESS_KEY_ID=AKIA****',
      fix: 'Remove the credential, rotate it, and load it from the environment instead.',
    },
    {
      rule_id: 'PF002',
      rule_name: 'secret-assignment',
      severity: 'error',
      path: 'src/db.py',
      line: 12,
      message: "Hardcoded credential assigned to 'password'",
      snippet: 'password = "hunt****"',
      fix: 'Load the value from the environment or a secret manager instead of hardcoding it.',
    },
    {
      rule_id: 'PF003',
      rule_name: 'secret-entropy',
      severity: 'warning',
      path: 'src/db.py',
      line: 40,
      message: 'High-entropy string that may be a secret',
      snippet: 'salt = "f3Zq****"',
      fix: 'If this is a credential, remove and rotate it; otherwise add an ignore comment.',
    },
    {
      rule_id: 'PF004',
      rule_name: 'debugger-statement',
      severity: 'error',
      path: 'src/app.py',
      line: 88,
      message: 'Debugger statement left in the code',
      snippet: 'breakpoint()',
      fix: 'Remove the debugger statement.',
    },
    {
      rule_id: 'PF007',
      rule_name: 'large-file',
      severity: 'warning',
      path: 'assets/dump.sql',
      line: null,
      message: 'File is 2.1 MB, over the 500 KB limit',
      snippet: null,
      fix: '',
    },
  ],
};

export const sampleReport = (changes: Record<string, unknown> = {}) =>
  JSON.stringify({ ...SAMPLE_REPORT, ...changes }, null, 2);

/** A report with nothing in it: what preflight prints for a change that passes. */
export const CLEAN_REPORT = sampleReport({
  summary: { files_checked: 2, findings: 0, errors: 0, warnings: 0, infos: 0, blocking: false },
  findings: [],
});
