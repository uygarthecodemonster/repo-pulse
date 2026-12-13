import http from 'node:http';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Overview, RepoList, RepoRow, Settings, SyncStatus } from '@repo-pulse/shared';
import { afterAll, describe, expect, it } from 'vitest';
import { defaultConfig } from './config/schema.js';
import { readConfigView } from './config/view.js';
import { openDatabase } from './db/open.js';
import { TempRepos } from './git/temp-repo.test-support.js';
import { GitHubSession } from './github/session.js';
import { startServer, type Server } from './server.js';
import { storeOf } from './telegram/credentials.js';

const repos = new TempRepos();
afterAll(() => repos.remove());

const signedOut = () => new GitHubSession(() => Promise.resolve(null));

function config() {
  const value = defaultConfig();
  value.scan.roots = [path.join(repos.root, 'projects')];
  return value;
}

/** A GET with full control over the headers, which `fetch` does not give. */
function get(server: Server, route: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    http
      .get({ host: '127.0.0.1', port: server.port, path: route }, (response) => {
        let body = '';
        response.on('data', (chunk: Buffer) => (body += chunk.toString()));
        response.on('end', () => {
          resolve({ status: response.statusCode ?? 0, body });
        });
      })
      .on('error', reject);
  });
}

async function statusWhen(
  server: Server,
  done: (status: SyncStatus) => boolean,
): Promise<SyncStatus> {
  for (let attempt = 0; attempt < 200; attempt++) {
    const status = JSON.parse((await get(server, '/api/v1/status')).body) as SyncStatus;
    if (done(status)) return status;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('the status never got there');
}

describe('startServer', () => {
  it('serves the API and runs the local scan without a GitHub token', async () => {
    repos.init('projects/sample');
    const server = await startServer({
      config: config(),
      dataDir: ':memory:',
      version: '1.2.3',
      port: 0,
      session: signedOut(),
    });
    try {
      expect(server.url).toBe(`http://127.0.0.1:${String(server.port)}`);
      expect(JSON.parse((await get(server, '/api/v1/meta')).body)).toMatchObject({
        name: 'repo-pulse',
        version: '1.2.3',
      });

      const status = await statusWhen(server, (value) => value.state === 'signed-out');
      expect(status.problem).toBe('Not signed in to GitHub. Run "gh auth login".');
      expect(status.tasks.find((task) => task.name === 'local')).toMatchObject({ ok: true });
      expect(status.lastSyncAt).toBeNull();

      const settings = JSON.parse((await get(server, '/api/v1/settings')).body) as Settings;
      expect(settings).toMatchObject({
        token: 'none',
        dataDir: null,
        file: null,
        store: storeOf(process.platform),
      });
      // Off unless the user turned it on: nothing looked for a bot's token.
      expect(settings.telegram).toEqual({ state: 'off', lastSentAt: null });
      expect(settings.settings.find((setting) => setting.key === 'scan.roots')).toEqual({
        key: 'scan.roots',
        value: [path.join(repos.root, 'projects')],
        source: 'default',
      });
    } finally {
      await server.close();
    }
  });

  it('shows a commit at once, long before the next scan is due', async () => {
    const clone = repos.init('watched/sample');
    const slow = config();
    slow.scan.roots = [path.join(repos.root, 'watched')];
    // An hour between scans: only the watcher can make the next one happen in time.
    slow.sync.local = 3600;
    const server = await startServer({
      config: slow,
      dataDir: ':memory:',
      version: '1',
      port: 0,
      session: signedOut(),
    });
    const rows = async () =>
      (JSON.parse((await get(server, '/api/v1/repos')).body) as RepoList).repos;
    const until = async (done: (local: RepoRow['local']) => boolean) => {
      for (let attempt = 0; attempt < 300; attempt++) {
        const local = (await rows())[0]?.local ?? null;
        if (done(local)) return local;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      throw new Error('the clone never got there');
    };
    try {
      expect(await until((local) => local !== null)).toMatchObject({ changed: 0, untracked: 0 });
      // The system needs a moment before it reports changes for a new watch.
      await new Promise((resolve) => setTimeout(resolve, 300));
      repos.write(clone, 'notes.md', 'one\n');
      repos.git(clone, 'add', '--', 'notes.md');
      expect(await until((local) => (local?.changed ?? 0) > 0)).toMatchObject({ changed: 1 });
    } finally {
      await server.close();
    }
  });

  it('creates the folder for the cache, and frees the port when closed', async () => {
    const dataDir = path.join(repos.root, 'data', 'nested');
    const first = await startServer({
      config: config(),
      dataDir,
      version: '1',
      port: 0,
      session: signedOut(),
      loadedFrom: {
        sources: { port: 'environment' },
        file: { path: path.join(repos.root, 'config.toml'), found: true },
      },
    });
    const port = first.port;
    expect(existsSync(path.join(dataDir, 'repo-pulse.db'))).toBe(true);
    const settings = JSON.parse((await get(first, '/api/v1/settings')).body) as Settings;
    expect(settings).toMatchObject({
      dataDir,
      file: { path: path.join(repos.root, 'config.toml'), found: true },
    });
    expect(settings.settings[0]).toMatchObject({ key: 'port', source: 'environment' });

    await expect(
      startServer({
        config: config(),
        dataDir: ':memory:',
        version: '1',
        port,
        session: signedOut(),
      }),
    ).rejects.toThrow(/already in use/);
    await first.close();

    const watching = config();
    watching.conductor = { url: 'http://127.0.0.1:3000', home: path.join(repos.root, 'crew') };
    watching.neglect = { quietDays: 30, projects: ['tidewater/harbor-api=14'] };
    const second = await startServer({
      config: watching,
      dataDir,
      version: '1',
      port,
      session: signedOut(),
      // Never the real credential store, and never whatever answers on that port.
      conductor: {
        tokens: { read: () => Promise.resolve(null), forget: () => undefined },
        fetch: () => Promise.resolve(new Response('', { status: 404 })),
      },
    });
    try {
      // The header and the settings say how Conductor was read, from the cache.
      const status = await statusWhen(second, (value) => value.conductor?.state === 'no-api');
      expect(status.conductor).toEqual({ state: 'no-api', readAt: null, theirContract: null });
      const settings = JSON.parse((await get(second, '/api/v1/settings')).body) as Settings;
      expect(settings.conductor).toMatchObject({
        state: 'no-api',
        url: 'http://127.0.0.1:3000',
        tokenFrom: 'none',
      });
    } finally {
      await second.close();
    }

    // What `rp` and the MCP server read, since they do not load the configuration.
    const cache = openDatabase(path.join(dataDir, 'repo-pulse.db'));
    try {
      expect(readConfigView(cache)).toEqual({
        conductor: { url: 'http://127.0.0.1:3000', home: path.join(repos.root, 'crew') },
        neglect: { quietDays: 30, projects: ['tidewater/harbor-api=14'] },
      });
    } finally {
      cache.close();
    }
  });

  it('shows the demo without reading the disk or asking for a token', async () => {
    const dataDir = path.join(repos.root, 'never-created');
    let standIn: string;
    const server = await startServer({
      // The user's own Conductor is never the demo's.
      config: { ...config(), conductor: { url: 'http://127.0.0.1:1', home: '' } },
      dataDir,
      version: '1',
      port: 0,
      demo: true,
      webDir: null,
    });
    try {
      const status = await statusWhen(server, (value) => value.state === 'idle');
      expect(status).toMatchObject({ problem: null, tasks: [{ name: 'demo', ok: true }] });
      expect(status.lastSyncAt).not.toBeNull();

      const overview = JSON.parse((await get(server, '/api/v1/overview')).body) as Overview;
      expect(overview.needs.length).toBeGreaterThan(5);
      expect(overview.needs.map((need) => need.kind)).toContain('mission-waiting');
      expect(overview.fleet.map((tile) => tile.name)).toContain('harbor-web');
      expect(existsSync(dataDir)).toBe(false);

      // Its own stand-in Conductor, whatever the configuration says, read with a token of its own.
      const settings = JSON.parse((await get(server, '/api/v1/settings')).body) as Settings;
      expect(settings).toMatchObject({ token: 'demo', dataDir: null, file: null, version: '1' });
      expect(status.conductor?.state).toBe('connected');
      expect(settings.conductor).toMatchObject({ state: 'connected', tokenFrom: 'demo' });
      standIn = settings.conductor.url ?? '';
      expect(new URL(standIn).hostname).toBe('127.0.0.1');
      expect((await fetch(`${standIn}/missions/m-4c1e`)).status).toBe(200);
      // Settings lists the Conductor the demo reads, not the user's it ignores.
      expect(settings.settings.find((setting) => setting.key === 'conductor.url')?.value).toBe(
        standIn,
      );
    } finally {
      await server.close();
    }
    // It stops with the demo.
    await expect(fetch(`${standIn}/missions/m-4c1e`)).rejects.toThrow();
  });

  it('serves the built page from the folder it is given', async () => {
    const webDir = path.join(repos.root, 'web');
    mkdirSync(webDir, { recursive: true });
    writeFileSync(path.join(webDir, 'index.html'), '<!doctype html><title>repo-pulse</title>');
    const server = await startServer({
      config: config(),
      dataDir: ':memory:',
      version: '1',
      port: 0,
      session: signedOut(),
      webDir,
    });
    try {
      const page = await get(server, '/repos');
      expect(page.status).toBe(200);
      expect(page.body).toContain('<title>repo-pulse</title>');
    } finally {
      await server.close();
    }
  });
});
