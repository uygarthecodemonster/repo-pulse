import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  FAKE_TOKEN,
  printEnvironment,
  type SeenEnvironment,
} from '../git/environment.test-support.js';
import { busyUntilEnded, endingAtOnce } from '../git/late-end.test-support.js';
import { CLEAN_REPORT, sampleReport } from './preflight.test-support.js';
import { checkClone, detect, execProgram, type Exec, type Ran } from './run.js';

/** A stand-in for running a program: answers from a function and remembers what it was asked. */
function fakeExec(answer: (args: readonly string[]) => Ran) {
  const calls: { program: string; args: readonly string[]; cwd: string | undefined }[] = [];
  const exec: Exec = (program, args, { cwd }) => {
    calls.push({ program, args, cwd });
    return Promise.resolve(answer(args));
  };
  return { exec, calls };
}

describe('detect', () => {
  it('finds preflight by its version', async () => {
    const { exec, calls } = fakeExec(() => ({ code: 0, stdout: 'git-preflight 0.3.0\n' }));
    expect(await detect(exec, 'preflight')).toEqual({ state: 'ready', version: '0.3.0' });
    expect(calls).toEqual([{ program: 'preflight', args: ['--version'], cwd: undefined }]);
    const odd = fakeExec(() => ({ code: 0, stdout: 'preflight, development build\n' }));
    expect(await detect(odd.exec, 'preflight')).toEqual({ state: 'ready', version: null });
  });

  it('says so when there is no such program, or it does not answer', async () => {
    for (const ran of ['missing', 'timeout', { code: 2, stdout: '' }] as const) {
      expect(await detect(fakeExec(() => ran).exec, 'preflight')).toEqual({
        state: 'not-installed',
      });
    }
  });
});

describe('checkClone', () => {
  it('runs the check of all uncommitted changes in the clone, as JSON', async () => {
    const { exec, calls } = fakeExec(() => ({ code: 1, stdout: sampleReport() }));
    const report = await checkClone(exec, '/opt/preflight', '/code/harbor-api');
    expect(calls).toEqual([
      {
        program: '/opt/preflight',
        args: ['check', '--all', '--format', 'json'],
        cwd: '/code/harbor-api',
      },
    ]);
    expect(report.problem).toBeUndefined();
    expect(report).toMatchObject({ toolVersion: '0.3.0' });
  });

  it('reads the report of a change that passes', async () => {
    const report = await checkClone(
      fakeExec(() => ({ code: 0, stdout: CLEAN_REPORT })).exec,
      'preflight',
      '/code/x',
    );
    expect(report).toMatchObject({ findings: [] });
  });

  it('says in words why there is no report', async () => {
    const problem = async (ran: Ran) =>
      (await checkClone(fakeExec(() => ran).exec, 'preflight', '/code/x')).problem;
    expect(await problem('missing')).toBe('preflight is not installed.');
    expect(await problem('timeout')).toBe('preflight took too long.');
    // 2 is preflight's "could not run": bad usage, an invalid config, a git error.
    expect(await problem({ code: 2, stdout: '' })).toBe('preflight could not check this folder.');
    expect(await problem({ code: -1, stdout: sampleReport() })).toBe(
      'preflight could not check this folder.',
    );
    expect(await problem({ code: 0, stdout: 'Traceback (most recent call last):' })).toBe(
      'preflight did not print JSON.',
    );
  });
});

describe('execProgram', () => {
  const node = process.execPath;

  it('returns what a program printed and how it ended', async () => {
    expect(await execProgram(node, ['-e', 'console.log("out")'], { timeoutMs: 10_000 })).toEqual({
      code: 0,
      stdout: 'out\n',
    });
    expect(
      await execProgram(
        node,
        ['-e', 'console.log("report"); console.error("noise"); process.exit(1)'],
        { timeoutMs: 10_000 },
      ),
    ).toEqual({ code: 1, stdout: 'report\n' });
  });

  it('keeps git from rewriting the index or asking for a password', async () => {
    const ran = await execProgram(
      node,
      [
        '-e',
        'console.log(process.env.GIT_OPTIONAL_LOCKS + process.env.GIT_TERMINAL_PROMPT + process.cwd())',
      ],
      { timeoutMs: 10_000, cwd: process.cwd() },
    );
    expect(ran).toEqual({ code: 0, stdout: `00${process.cwd()}\n` });
  });

  describe('the environment', () => {
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it('holds no token: preflight reads a clone and needs none', async () => {
      const secrets = [
        'GITHUB_TOKEN',
        'GH_ENTERPRISE_TOKEN',
        'REPO_PULSE_TELEGRAM_TOKEN',
        'REPO_PULSE_CONDUCTOR_TOKEN',
      ];
      for (const name of secrets) vi.stubEnv(name, FAKE_TOKEN);
      vi.stubEnv('REPO_PULSE_CONFIG', 'kept');
      const ran = await execProgram(
        node,
        ['-e', printEnvironment(['REPO_PULSE_CONFIG', 'NO_COLOR'])],
        { timeoutMs: 10_000 },
      );
      if (typeof ran === 'string') throw new Error(`node did not run: ${ran}`);
      const seen = JSON.parse(ran.stdout) as SeenEnvironment;
      expect(seen.leaked).toBe(false);
      // Named here, not by isSecretVariable, so the check does not trust the code it checks.
      const names = seen.names.map((name) => name.toUpperCase());
      for (const name of secrets) expect(names, name).not.toContain(name);
      expect(seen.picked).toEqual({ REPO_PULSE_CONFIG: 'kept', NO_COLOR: '1' });
    });
  });

  it('says so when the program is not there, or takes too long', async () => {
    expect(await execProgram('repo-pulse-no-such-program', [], { timeoutMs: 5000 })).toBe(
      'missing',
    );
    // It never ends by itself, so on a machine however busy, only being stopped can end it.
    expect(await execProgram(node, ['-e', 'setInterval(() => {}, 1000)'], { timeoutMs: 300 })).toBe(
      'timeout',
    );
  });

  it('says how a program ended by itself, even when that is seen after its time', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'repo-pulse-preflight-'));
    try {
      const marker = path.join(dir, 'failed-at-once');
      const ran = execProgram(node, endingAtOnce(marker), { timeoutMs: 1 });
      busyUntilEnded(marker);
      expect(await ran).toEqual({ code: 1, stdout: '' });
    } finally {
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    }
  });
});
