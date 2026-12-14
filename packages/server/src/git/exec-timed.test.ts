import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { childEnvironment } from './environment.js';
import { execTimed, wasTooSlow } from './exec-timed.js';
import { busyUntilEnded, endingAtOnce, stopHolder } from './late-end.test-support.js';

describe('wasTooSlow', () => {
  it('counts only a program that the signal ended, or whose output had to be let go of', () => {
    expect(wasTooSlow({ stopped: true, letGo: false, signal: 'SIGTERM' })).toBe(true);
    expect(wasTooSlow({ stopped: true, letGo: true, signal: null })).toBe(true);
    // Its time ran out before its end was seen, but it ended with an exit code of its own.
    expect(wasTooSlow({ stopped: true, letGo: false, signal: null })).toBe(false);
    expect(wasTooSlow({ stopped: true, letGo: false, signal: undefined })).toBe(false);
    // Ended by a signal that repo-pulse did not send.
    expect(wasTooSlow({ stopped: false, letGo: false, signal: 'SIGKILL' })).toBe(false);
    expect(wasTooSlow({ stopped: false, letGo: false, signal: null })).toBe(false);
  });
});

describe('execTimed', () => {
  const node = process.execPath;
  const options = { maxBuffer: 1024 * 1024, env: childEnvironment({}) };
  let dir: string;
  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'repo-pulse-exec-'));
  });
  afterAll(() => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

  it('returns how a program ended and all it printed', async () => {
    const ran = await execTimed(node, ['-e', 'console.log("out"); process.exitCode = 3'], {
      ...options,
      timeoutMs: 10_000,
    });
    expect(ran).toMatchObject({ error: { code: 3 }, stdout: 'out\n', tooSlow: false });
  });

  it('gives a program the environment of this process when it is given none', async () => {
    vi.stubEnv('REPO_PULSE_INHERITED', 'kept');
    try {
      const ran = await execTimed(
        node,
        ['-e', 'process.stdout.write(process.env.REPO_PULSE_INHERITED ?? "")'],
        { timeoutMs: 10_000 },
      );
      expect(ran).toEqual({ error: null, stdout: 'kept', stderr: '', tooSlow: false });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('keeps as much of what a program prints as execFile does, when not told how much', async () => {
    const all = await execTimed(node, ['-e', 'process.stdout.write("x".repeat(1024 * 1024))'], {
      timeoutMs: 10_000,
    });
    expect(all.error).toBeNull();
    expect(all.stdout.length).toBe(1024 * 1024);

    const ran = await execTimed(node, ['-e', 'process.stdout.write("x".repeat(1024 * 1024 + 1))'], {
      timeoutMs: 10_000,
    });
    expect(ran.error?.code).toBe('ERR_CHILD_PROCESS_STDIO_MAXBUFFER');
  });

  it('keeps all a program printed when its end is seen only after its time ran out', async () => {
    const marker = path.join(dir, 'ended-well');
    const ran = execTimed(node, endingAtOnce(marker, { code: 0, prints: 'all of it\n' }), {
      ...options,
      timeoutMs: 1,
    });
    busyUntilEnded(marker);
    expect(await ran).toEqual({ error: null, stdout: 'all of it\n', stderr: '', tooSlow: false });
  });

  it('keeps the exit code of a program that failed at once, however late that is seen', async () => {
    const marker = path.join(dir, 'failed');
    const ran = execTimed(node, endingAtOnce(marker), { ...options, timeoutMs: 1 });
    busyUntilEnded(marker);
    expect(await ran).toMatchObject({ error: { code: 1, signal: null }, tooSlow: false });
  });

  it('stops a program that takes too long', async () => {
    // It never ends by itself, so on a machine however busy, only being stopped can end it.
    const ran = await execTimed(node, ['-e', 'setInterval(() => {}, 1000)'], {
      ...options,
      timeoutMs: 200,
    });
    expect(ran.tooSlow).toBe(true);
    expect(ran.error?.signal).toBe('SIGTERM');
  });

  it('lets go of a program whose output a program it started keeps open', async () => {
    const marker = path.join(dir, 'held');
    const ran = execTimed(node, endingAtOnce(marker, { code: 0, holdOutputMs: 15_000 }), {
      ...options,
      timeoutMs: 1,
    });
    try {
      busyUntilEnded(marker);
      // It ended well, by itself, but what it printed could not all be read in time.
      expect(await ran).toMatchObject({ error: null, tooSlow: true });
    } finally {
      stopHolder(marker);
    }
  });
});
