import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { busyUntilEnded, endingAtOnce } from '../git/late-end.test-support.js';
import { runFor, systemIo } from './io.js';

describe('the real machine', () => {
  const io = systemIo();

  it('runs a program without a shell and returns what it printed and how it ended', async () => {
    const ok = await io.run(process.execPath, ['-e', 'console.log(process.argv[1])', 'a & b']);
    expect(ok).toEqual({ code: 0, stdout: 'a & b\n', stderr: '' });

    const failed = await io.run(process.execPath, ['-e', 'console.error("no"); process.exit(3)']);
    expect(failed).toMatchObject({ code: 3, stderr: 'no\n' });
  });

  it('reports a program that does not exist as one that could not be started', async () => {
    expect((await io.run('repo-pulse-no-such-program', [])).code).toBe(-1);
  });

  it('does not fall over when a program to launch does not exist', async () => {
    io.launch('repo-pulse-no-such-program', ['x']);
    await new Promise((resolve) => setTimeout(resolve, 50));
  });

  it('knows this machine', () => {
    expect(io.environment.platform).toBe(process.platform);
    expect(io.now().getTime()).toBeGreaterThan(0);
    expect(io.session().source()).toBeNull();
  });
});

describe('runFor', () => {
  const node = process.execPath;
  let dir: string;
  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'repo-pulse-io-'));
  });
  afterAll(() => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

  it('keeps how a program ended and what it printed when its end is seen only after its time ran out', async () => {
    const marker = path.join(dir, 'ended');
    const ran = runFor(node, endingAtOnce(marker, { code: 0, prints: 'done\n' }), 1);
    busyUntilEnded(marker);
    expect(await ran).toEqual({ code: 0, stdout: 'done\n', stderr: '' });
  });

  it('ends a program that takes too long with code -1', async () => {
    // It never ends by itself, so on a machine however busy, only being stopped can end it.
    expect((await runFor(node, ['-e', 'setInterval(() => {}, 1000)'], 200)).code).toBe(-1);
  });
});
