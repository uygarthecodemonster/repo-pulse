import { describe, expect, it } from 'vitest';
import { CLEAN_REPORT, SAMPLE_REPORT, sampleReport } from './preflight.test-support.js';
import { isSecretRule, MAX_FINDINGS, parseReport, SCHEMA_VERSION, type Report } from './report.js';

const read = (output: string): Report => {
  const report = parseReport(output);
  if (report.problem !== undefined) throw new Error(report.problem);
  return report;
};

describe('the contract with preflight’s JSON report', () => {
  it('reads schema version 1 as preflight writes it', () => {
    const report = read(sampleReport());
    expect(report).toMatchObject({
      schemaVersion: SCHEMA_VERSION,
      newer: false,
      toolVersion: '0.3.0',
      skipped: 0,
    });
    expect(report.findings).toEqual([
      {
        rule: 'PF001',
        name: 'secret-token',
        severity: 'error',
        path: 'config/deploy.env',
        line: 3,
        message: 'AWS access key ID',
        fix: 'Remove the credential, rotate it, and load it from the environment instead.',
        secret: true,
      },
      {
        rule: 'PF002',
        name: 'secret-assignment',
        severity: 'error',
        path: 'src/db.py',
        line: 12,
        message: "Hardcoded credential assigned to 'password'",
        fix: 'Load the value from the environment or a secret manager instead of hardcoding it.',
        secret: true,
      },
      {
        rule: 'PF003',
        name: 'secret-entropy',
        severity: 'warning',
        path: 'src/db.py',
        line: 40,
        message: 'High-entropy string that may be a secret',
        fix: 'If this is a credential, remove and rotate it; otherwise add an ignore comment.',
        secret: false,
      },
      {
        rule: 'PF004',
        name: 'debugger-statement',
        severity: 'error',
        path: 'src/app.py',
        line: 88,
        message: 'Debugger statement left in the code',
        fix: 'Remove the debugger statement.',
        secret: false,
      },
      {
        rule: 'PF007',
        name: 'large-file',
        severity: 'warning',
        path: 'assets/dump.sql',
        line: null,
        message: 'File is 2.1 MB, over the 500 KB limit',
        fix: null,
        secret: false,
      },
    ]);
  });

  it('never keeps the line a finding was found in', () => {
    const kept = JSON.stringify(read(sampleReport()));
    for (const { snippet } of SAMPLE_REPORT.findings) {
      if (snippet !== null) expect(kept).not.toContain(snippet);
    }
    expect(kept).not.toContain('snippet');
    expect(kept).not.toContain('****');
  });

  it('reads a report with no findings', () => {
    expect(read(CLEAN_REPORT)).toMatchObject({ findings: [], skipped: 0, newer: false });
  });

  it('uses every field of a finding that the formatter writes, and no other', () => {
    // If preflight adds or renames a field, this is where it shows.
    expect(Object.keys(SAMPLE_REPORT.findings[0] ?? {}).sort()).toEqual([
      'fix',
      'line',
      'message',
      'path',
      'rule_id',
      'rule_name',
      'severity',
      'snippet',
    ]);
    expect(Object.keys(SAMPLE_REPORT).sort()).toEqual([
      'findings',
      'schema_version',
      'source',
      'summary',
      'tool',
    ]);
  });
});

describe('a report that is not quite what was expected', () => {
  it('ignores fields it does not know', () => {
    const report = read(
      sampleReport({
        generated_at: '2026-03-04T12:00:00Z',
        findings: [{ ...SAMPLE_REPORT.findings[0], column: 7, confidence: 'high' }],
      }),
    );
    expect(report.findings).toHaveLength(1);
    expect(report.findings[0]).not.toHaveProperty('column');
  });

  it('reads a newer shape as far as it can, and says that it is newer', () => {
    const report = read(sampleReport({ schema_version: 2 }));
    expect(report).toMatchObject({ schemaVersion: 2, newer: true });
    expect(report.findings).toHaveLength(5);
    expect(read(sampleReport({ schema_version: undefined, tool: 'preflight' }))).toMatchObject({
      schemaVersion: null,
      newer: false,
      toolVersion: null,
    });
  });

  it('leaves out a finding it cannot read, and counts it', () => {
    const report = read(
      sampleReport({
        findings: [
          'not an object',
          { rule_id: 'PF006', severity: 'warning', message: 'no path' },
          { path: 'a.py', severity: 'warning', message: 'no rule' },
          { rule_id: 'PF006', path: 'src\\notes\\todo.py' },
          null,
        ],
      }),
    );
    expect(report.skipped).toBe(4);
    expect(report.findings).toEqual([
      {
        rule: 'PF006',
        name: null,
        severity: 'info',
        path: 'src/notes/todo.py',
        line: null,
        message: 'PF006',
        fix: null,
        secret: false,
      },
    ]);
  });

  it('takes a severity it does not know as the least serious, and a strange line as none', () => {
    const [first, second] = read(
      sampleReport({
        findings: [
          { ...SAMPLE_REPORT.findings[0], severity: 'critical', line: '3' },
          { ...SAMPLE_REPORT.findings[1], line: 0, rule_name: 42, message: '' },
        ],
      }),
    ).findings;
    // An unknown severity blocks nothing, so it is not raised to the top as a secret either.
    expect(first).toMatchObject({ severity: 'info', line: null, secret: false });
    expect(second).toMatchObject({ line: null, name: null, message: 'PF002', secret: true });
  });

  it('keeps text on one line and of bounded length, and the list bounded', () => {
    const [finding] = read(
      sampleReport({
        findings: [
          { ...SAMPLE_REPORT.findings[3], message: `two\nlines\u001b[2J ${'x'.repeat(500)}` },
        ],
      }),
    ).findings;
    // The character that would steer a terminal is gone; what is left of it is plain text.
    expect(finding?.message.startsWith('two lines [2J xxx')).toBe(true);
    expect(finding?.message).toHaveLength(300);

    const many = Array.from({ length: MAX_FINDINGS + 20 }, (_, index) => ({
      ...SAMPLE_REPORT.findings[3],
      line: index + 1,
    }));
    expect(read(sampleReport({ findings: many })).findings).toHaveLength(MAX_FINDINGS);
  });

  it('says in words what is wrong with something that is no report', () => {
    expect(parseReport('')).toEqual({ problem: 'preflight did not print JSON.' });
    expect(parseReport('preflight: error: not a git repository')).toEqual({
      problem: 'preflight did not print JSON.',
    });
    for (const output of ['[]', '"text"', 'null', '{}', '{"findings": {}}']) {
      expect(parseReport(output)).toEqual({
        problem: 'The format of preflight’s report was not recognised.',
      });
    }
  });
});

describe('isSecretRule', () => {
  it('knows the rules for credentials by id and by name', () => {
    expect(isSecretRule('PF001', null)).toBe(true);
    expect(isSecretRule('PF003', 'secret-entropy')).toBe(true);
    expect(isSecretRule('PF031', 'secret-webhook-url')).toBe(true);
    expect(isSecretRule('PF004', 'debugger-statement')).toBe(false);
    expect(isSecretRule('PF010', null)).toBe(false);
  });
});
