import { describe, expect, it } from 'vitest';
import { systemIo } from './io.js';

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
