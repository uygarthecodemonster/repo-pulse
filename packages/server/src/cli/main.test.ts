import http from 'node:http';
import { createServer } from 'node:net';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Overview, Settings } from '@repo-pulse/shared';
import { afterEach, describe, expect, it } from 'vitest';
import {
  fakeIo,
  freePort,
  freePortPair,
  until,
  type FakeIo,
  type FakeIoOptions,
} from './cli.test-support.js';
import { runCli, USAGE } from './main.js';

const made: FakeIo[] = [];
const closers: (() => void)[] = [];
afterEach(async () => {
  for (const close of closers.splice(0)) close();
  await Promise.all(made.splice(0).map((io) => io.remove()));
});

async function machine(
  options: FakeIoOptions = {},
  pick: () => Promise<number> = freePort,
): Promise<FakeIo & { port: number }> {
  const port = await pick();
  const io = fakeIo({ ...options, env: { REPO_PULSE_PORT: String(port), ...options.env } });
  made.push(io);
  return Object.assign(io, { port });
}

/** Runs `start` or `demo` in the background and waits until it says where it is. */
async function running(io: FakeIo, ...argv: string[]): Promise<{ done: Promise<number> }> {
  const done = runCli(argv, io);
  await until(
    () => io.lines.some((line) => line.includes('running at')) || io.errors.length > 0,
    'the server to start',
  );
  expect(io.errors).toEqual([]);
  // Wrapped, because a promise returned from here would be waited for.
  return { done };
}

const json = async <T>(url: string) => (await (await fetch(url)).json()) as T;

describe('repo-pulse start', () => {
  it('serves on the configured port until it is told to stop', async () => {
    const io = await machine();
    const { done } = await running(io, 'start');
    const url = `http://127.0.0.1:${io.port}`;
    expect(io.lines).toEqual([
      expect.stringMatching(new RegExp(`^repo-pulse \\S+ is running at ${url}$`)),
      'Press Ctrl+C to stop.',
    ]);

    // The settings view can say which file was looked for, because start passes that on.
    const settings = await json<Settings>(`${url}/api/v1/settings`);
    expect(settings.file).toEqual({ path: path.join(io.dir, 'config.toml'), found: false });
    expect(settings.settings.find((setting) => setting.key === 'port')).toMatchObject({
      value: io.port,
      source: 'environment',
    });

    io.stop();
    expect(await done).toBe(0);
    expect(io.lines.at(-1)).toBe('repo-pulse has stopped.');
    await expect(fetch(`${url}/api/v1/meta`)).rejects.toThrow();
  });

  it('is content when repo-pulse is already running', async () => {
    const io = await machine();
    const { done } = await running(io, 'start');

    const second = fakeIo({ env: { REPO_PULSE_PORT: String(io.port) } });
    made.push(second);
    expect(await runCli(['start'], second)).toBe(0);
    expect(second.lines).toEqual([`repo-pulse is already running at http://127.0.0.1:${io.port}`]);
    expect(second.servers).toHaveLength(0);

    io.stop();
    await done;
  });

  it('says so when another program has the port', async () => {
    const io = await machine();
    const other = createServer().listen(io.port, '127.0.0.1');
    closers.push(() => other.close());
    await new Promise((resolve) => other.once('listening', resolve));

    expect(await runCli(['start'], io)).toBe(1);
    expect(io.errors).toEqual([
      `Port ${io.port} is already in use. repo-pulse may already be running.`,
    ]);
  });

  it('names what is wrong in the configuration file, and starts nothing', async () => {
    const io = await machine();
    writeFileSync(path.join(io.dir, 'config.toml'), '[sync]\nlocal = "often"\n');

    for (const command of ['start', 'status', 'open', 'demo']) {
      expect(await runCli([command], io)).toBe(2);
    }
    expect(io.errors).toHaveLength(4);
    expect(io.errors[0]).toContain('sync.local');
    expect(io.servers).toHaveLength(0);
    expect(io.launched).toEqual([]);
  });
});

describe('repo-pulse status', () => {
  it('says that it is not running, and how to start it', async () => {
    const io = await machine();
    expect(await runCli(['status'], io)).toBe(1);
    expect(io.lines).toEqual([
      `repo-pulse is not running on http://127.0.0.1:${io.port}`,
      'Start it with: repo-pulse start',
    ]);
  });

  it('shows the sync and the GitHub budget of the one that is running', async () => {
    const io = await machine();
    const { done } = await running(io, 'start');
    io.lines.length = 0;

    expect(await runCli(['status'], io)).toBe(0);
    expect(io.lines[0]).toMatch(
      new RegExp(`^repo-pulse \\S+ is running at http://127\\.0\\.0\\.1:${io.port}$`),
    );
    expect(io.lines[1]).toMatch(/^ {2}Sync {5}\S/);
    expect(io.lines.at(-1)).toBe('  GitHub   not asked for anything yet');

    io.stop();
    await done;
  });

  it('answers a script in JSON, running or not', async () => {
    const io = await machine();
    expect(await runCli(['status', '--json'], io)).toBe(1);
    expect(JSON.parse(io.lines.join('\n'))).toEqual({
      running: false,
      url: `http://127.0.0.1:${io.port}`,
    });

    const { done } = await running(io, 'start');
    io.lines.length = 0;
    expect(await runCli(['status', '--json'], io)).toBe(0);
    expect(JSON.parse(io.lines.join('\n'))).toMatchObject({
      running: true,
      url: `http://127.0.0.1:${io.port}`,
      lastSyncAt: null,
      budget: null,
    });
    io.stop();
    await done;
  });

  it('does not take another program on the port for repo-pulse', async () => {
    const io = await machine();
    const other = http
      .createServer((_request, response) => {
        response.setHeader('Content-Type', 'application/json');
        response.end('{"name":"something-else"}');
      })
      .listen(io.port, '127.0.0.1');
    closers.push(() => other.close());
    await new Promise((resolve) => other.once('listening', resolve));

    expect(await runCli(['status'], io)).toBe(1);
    expect(io.lines[0]).toContain('is not running');
  });

  it('still says it is running when only the sync cannot be read', async () => {
    const io = await machine();
    const other = http
      .createServer((request, response) => {
        if (request.url?.endsWith('/meta') === true) {
          response.setHeader('Content-Type', 'application/json');
          response.end('{"name":"repo-pulse","version":"9.9.9","contract":1,"lastSyncAt":null}');
        } else {
          response.statusCode = 500;
          response.end();
        }
      })
      .listen(io.port, '127.0.0.1');
    closers.push(() => other.close());
    await new Promise((resolve) => other.once('listening', resolve));

    expect(await runCli(['status'], io)).toBe(0);
    expect(io.lines).toEqual([
      `repo-pulse 9.9.9 is running at http://127.0.0.1:${io.port}`,
      '  Sync     could not be read just now',
    ]);
  });
});

describe('repo-pulse open', () => {
  it('says how to start it when it is not running, and opens nothing', async () => {
    const io = await machine();
    expect(await runCli(['open'], io)).toBe(1);
    expect(io.errors).toEqual([
      `repo-pulse is not running on http://127.0.0.1:${io.port}. Start it with: repo-pulse start`,
    ]);
    expect(io.launched).toEqual([]);
  });

  it.each([
    ['win32', 'rundll32.exe url.dll,FileProtocolHandler'],
    ['darwin', 'open'],
    ['linux', 'xdg-open'],
  ] as const)('opens the browser the way %s does', async (platform, program) => {
    const io = await machine({ platform });
    const { done } = await running(io, 'start');
    const url = `http://127.0.0.1:${io.port}`;

    expect(await runCli(['open'], io)).toBe(0);
    expect(await runCli(['open', 'repos'], io)).toBe(0);
    expect(io.launched).toEqual([`${program} ${url}/`, `${program} ${url}/repos`]);
    expect(io.lines.at(-1)).toBe(`Opened ${url}/repos`);

    io.stop();
    await done;
  });

  it('only ever opens its own address, whatever is typed', async () => {
    const io = await machine({ platform: 'linux' });
    const { done } = await running(io, 'start');
    const url = `http://127.0.0.1:${io.port}`;

    await runCli(['open', '//elsewhere.example/stats?range=year'], io);
    await runCli(['open', 'https://elsewhere.example/'], io);
    expect(io.launched).toEqual([
      `xdg-open ${url}/stats?range=year`,
      `xdg-open ${url}/https://elsewhere.example/`,
    ]);

    io.stop();
    await done;
  });
});

describe('repo-pulse demo', () => {
  it('runs invented data on the next port and opens the browser on it', async () => {
    const io = await machine({ platform: 'linux' }, freePortPair);
    const { done } = await running(io, 'demo');
    const url = `http://127.0.0.1:${io.port + 1}`;
    expect(io.lines).toEqual([
      `The repo-pulse demo is running at ${url}`,
      'Everything in it is invented. Nothing is read from your repositories or from GitHub.',
      'Press Ctrl+C to stop.',
    ]);
    expect(io.launched).toEqual([`xdg-open ${url}`]);

    const overview = await json<Overview>(`${url}/api/v1/overview`);
    expect(overview.needs.length).toBeGreaterThan(0);
    expect((await json<Settings>(`${url}/api/v1/settings`)).token).toBe('demo');

    io.stop();
    expect(await done).toBe(0);
  });

  it('takes the port it is given and leaves the browser alone when asked', async () => {
    const io = await machine();
    const port = await freePort();
    const { done } = await running(io, 'demo', '--port', String(port), '--no-open');
    expect(io.lines[0]).toBe(`The repo-pulse demo is running at http://127.0.0.1:${port}`);
    expect(io.launched).toEqual([]);
    io.stop();
    await done;
  });

  it('refuses a port that is not one', async () => {
    const io = await machine();
    expect(await runCli(['demo', '--port', '80'], io)).toBe(2);
    expect(io.errors).toEqual(['--port must be a port from 1024 to 65535, not "80".']);
    expect(io.servers).toHaveLength(0);
  });

  it('says so when its port is taken', async () => {
    const io = await machine();
    const other = createServer().listen(io.port + 1, '127.0.0.1');
    closers.push(() => other.close());
    await new Promise((resolve) => other.once('listening', resolve));
    expect(await runCli(['demo', '--no-open'], io)).toBe(1);
    expect(io.errors[0]).toContain('already in use');
  });
});

describe('the command line', () => {
  it('shows the commands when asked, and when nothing is asked', async () => {
    for (const argv of [[], ['help'], ['--help'], ['start', '-h']]) {
      const io = await machine();
      expect(await runCli(argv, io)).toBe(0);
      expect(io.lines).toEqual([USAGE]);
    }
  });

  it('shows the version', async () => {
    const io = await machine();
    expect(await runCli(['--version'], io)).toBe(0);
    expect(io.lines).toEqual([expect.stringMatching(/^\d+\.\d+\.\d+/)]);
  });

  it('points to the help for a command or an option it does not know', async () => {
    const io = await machine();
    expect(await runCli(['frobnicate'], io)).toBe(2);
    expect(await runCli(['start', '--loud'], io)).toBe(2);
    expect(io.errors).toEqual([
      '"frobnicate" is not a repo-pulse command.',
      'Run "repo-pulse help" to see the commands.',
      expect.stringContaining('--loud'),
      'Run "repo-pulse help" to see the commands.',
    ]);
  });
});
