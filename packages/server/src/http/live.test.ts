import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/open.js';
import { createApp } from './app.js';
import { frame } from './live.js';
import { IDLE, quietLive } from './live.test-support.js';

const local = { host: '127.0.0.1:4242' };

function setup() {
  const live = quietLive();
  const app = createApp({ db: openDatabase(':memory:'), port: 4242, version: '1.2.3', live });
  return { live, app };
}

/** Reads from a stream until the text read so far contains `marker`. */
async function readUntil(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  marker: string,
): Promise<string> {
  const decoder = new TextDecoder();
  let text = '';
  while (!text.includes(marker)) {
    const { done, value } = await reader.read();
    if (done) throw new Error(`the stream ended before "${marker}" arrived: ${text}`);
    text += decoder.decode(value, { stream: true });
  }
  return text;
}

describe('GET /api/v1/status', () => {
  it('returns the sync status', async () => {
    const response = await setup().app.request('/api/v1/status', { headers: local });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(IDLE);
  });
});

describe('POST /api/v1/sync', () => {
  it('starts a sync and answers at once', async () => {
    const { app, live } = setup();
    const response = await app.request('/api/v1/sync', { method: 'POST', headers: local });
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ accepted: true });
    expect(live.syncs).toBe(1);
  });

  it('refuses another site, so a page elsewhere cannot make repo-pulse call GitHub', async () => {
    const { app, live } = setup();
    const response = await app.request('/api/v1/sync', {
      method: 'POST',
      headers: { ...local, origin: 'https://evil.example' },
    });
    expect(response.status).toBe(403);
    expect(live.syncs).toBe(0);
  });

  it('is not reachable with GET', async () => {
    const response = await setup().app.request('/api/v1/sync', { headers: local });
    expect(response.status).toBe(404);
  });
});

describe('GET /api/v1/events', () => {
  it('is an event stream that starts with the status and carries the security headers', async () => {
    const { app } = setup();
    const response = await app.request('/api/v1/events', { headers: local });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/event-stream; charset=utf-8');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('content-security-policy')).toContain("default-src 'self'");

    const reader = response.body?.getReader();
    if (!reader) throw new Error('no body');
    const text = await readUntil(reader, '"state":"idle"');
    expect(text.startsWith('retry: 3000\n\nevent: status\ndata: {"type":"status"')).toBe(true);
    await reader.cancel();
  });

  it('passes on live events, and keeps an idle connection open', async () => {
    const { app, live } = setup();
    const response = await app.request('/api/v1/events', { headers: local });
    const reader = response.body?.getReader();
    if (!reader) throw new Error('no body');
    await readUntil(reader, 'event: status');
    expect(live.bus.size).toBe(1);

    live.bus.publish({ type: 'changed', topics: ['work', 'ci'] });
    const text = await readUntil(reader, 'event: changed');
    expect(text).toContain('data: {"type":"changed","topics":["work","ci"]}\n\n');

    expect(await readUntil(reader, ': keep-alive')).toContain(': keep-alive\n\n');
    await reader.cancel();
  });

  it('stops listening when the page goes away', async () => {
    const { app, live } = setup();
    const first = await app.request('/api/v1/events', { headers: local });
    const reader = first.body?.getReader();
    await reader?.cancel();
    expect(live.bus.size).toBe(0);

    const abort = new AbortController();
    const second = await app.request('/api/v1/events', { headers: local, signal: abort.signal });
    const other = second.body?.getReader();
    if (!other) throw new Error('no body');
    await readUntil(other, 'event: status');
    expect(live.bus.size).toBe(1);
    abort.abort();
    expect(live.bus.size).toBe(0);
    live.bus.publish({ type: 'changed', topics: ['work'] });
    await new Promise((resolve) => setTimeout(resolve, 30));
  });

  it('refuses another site', async () => {
    const response = await setup().app.request('/api/v1/events', {
      headers: { ...local, origin: 'https://evil.example' },
    });
    expect(response.status).toBe(403);
  });
});

describe('frame', () => {
  it('writes one event the way an event stream expects it', () => {
    expect(frame({ type: 'changed', topics: ['clones'] })).toBe(
      'event: changed\ndata: {"type":"changed","topics":["clones"]}\n\n',
    );
  });
});
