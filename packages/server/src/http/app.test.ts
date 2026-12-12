import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../db/open.js';
import { LAST_SYNC_KEY, readSyncState, writeSyncState } from '../db/sync-state.js';
import { createApp } from './app.js';
import { quietLive } from './live.test-support.js';
import { listen, type RunningServer } from './listen.js';

const local = { host: '127.0.0.1:4242' };

function app(onError?: (error: unknown) => void) {
  const db = openDatabase(':memory:');
  return {
    db,
    app: createApp({
      db,
      port: 4242,
      version: '1.2.3',
      live: quietLive(),
      ...(onError && { onError }),
    }),
  };
}

describe('GET /api/v1/meta', () => {
  it('says who is answering before the first sync', async () => {
    const response = await app().app.request('/api/v1/meta', { headers: local });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      name: 'repo-pulse',
      version: '1.2.3',
      contract: 1,
      lastSyncAt: null,
    });
  });

  it('reports when data was last synced', async () => {
    const { db, app: withSync } = app();
    writeSyncState(db, LAST_SYNC_KEY, '2026-03-09T10:00:00.000Z', new Date());
    writeSyncState(db, LAST_SYNC_KEY, '2026-03-09T10:05:00.000Z', new Date());
    const response = await withSync.request('/api/v1/meta', { headers: local });
    expect(await response.json()).toMatchObject({ lastSyncAt: '2026-03-09T10:05:00.000Z' });
    expect(readSyncState(db, 'something.else')).toBeNull();
  });
});

describe('the application', () => {
  it('refuses a request from another site, with the security headers on the refusal', async () => {
    const response = await app().app.request('/api/v1/meta', {
      headers: { host: '127.0.0.1:4242', origin: 'https://evil.example' },
    });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'forbidden', reason: 'origin' });
    expect(response.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('answers 404 as JSON for an unknown route', async () => {
    const response = await app().app.request('/api/v1/nothing', { headers: local });
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'not_found' });
  });

  it('reports an unexpected error without sending its details', async () => {
    const seen: unknown[] = [];
    const { db, app: broken } = app((error) => seen.push(error));
    db.close();
    const response = await broken.request('/api/v1/meta', { headers: local });
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'internal' });
    expect(seen).toHaveLength(1);
  });

  it('survives an error when nobody is listening for it', async () => {
    const { db, app: broken } = app();
    db.close();
    expect((await broken.request('/api/v1/meta', { headers: local })).status).toBe(500);
  });
});

/** A plain HTTP request, because `fetch` does not let a caller choose the Host header. */
function rawGet(port: number, headers: Record<string, string>): Promise<number> {
  return new Promise((resolve, reject) => {
    http
      .get({ host: '127.0.0.1', port, path: '/api/v1/meta', headers }, (response) => {
        response.resume();
        resolve(response.statusCode ?? 0);
      })
      .on('error', reject);
  });
}

describe('listen', () => {
  let running: RunningServer | undefined;
  afterEach(async () => {
    await running?.close();
    running = undefined;
  });

  const start = (port = 0) =>
    listen(port, (actual) =>
      createApp({
        db: openDatabase(':memory:'),
        port: actual,
        version: '1.2.3',
        live: quietLive(),
      }),
    );

  it('serves on the loopback address and checks requests against the real port', async () => {
    running = await start();
    expect(running.url).toBe(`http://127.0.0.1:${running.port}`);

    const response = await fetch(`${running.url}/api/v1/meta`);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ name: 'repo-pulse', contract: 1 });

    expect(await rawGet(running.port, { host: 'evil.example' })).toBe(403);
    expect(await rawGet(running.port, { host: `127.0.0.1:${running.port + 1}` })).toBe(403);
  });

  it('says so when the port is taken', async () => {
    const other = http.createServer().listen(0, '127.0.0.1');
    await new Promise((resolve) => other.once('listening', resolve));
    const port = (other.address() as AddressInfo).port;
    try {
      await expect(start(port)).rejects.toThrow(`Port ${port} is already in use`);
    } finally {
      other.close();
    }
  });

  it('passes on any other failure to listen', async () => {
    await expect(start(-1)).rejects.toThrow();
  });
});
