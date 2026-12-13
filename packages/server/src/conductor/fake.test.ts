import { request as httpRequest } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { STATUS_BASE } from './client.js';
import { startFakeConductor, type FakeConductor, type FakeConductorOptions } from './fake.js';
import { fakeConductorState } from './fixture.js';

const NOW = new Date('2026-12-12T14:00:00.000Z');
const TOKEN = 'made-up-read-token-0123';

const running: FakeConductor[] = [];
afterEach(async () => {
  await Promise.all(running.splice(0).map((fake) => fake.close()));
});

async function conductor(options: FakeConductorOptions = {}): Promise<FakeConductor> {
  const fake = await startFakeConductor({ now: () => NOW, ...options });
  running.push(fake);
  return fake;
}

interface Answer {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

/** One raw request, with any method and any Host, which `fetch` would not send. */
function ask(
  url: string,
  path: string,
  { method = 'GET', headers = {} }: { method?: string; headers?: Record<string, string> } = {},
): Promise<Answer> {
  const { hostname, port } = new URL(url);
  return new Promise((resolve, reject) => {
    const sent = httpRequest({ hostname, port, path, method, headers }, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk: string) => (body += chunk));
      response.on('end', () => {
        resolve({ status: response.statusCode ?? 0, headers: response.headers, body });
      });
    });
    sent.on('error', reject);
    sent.end();
  });
}

const bearer = { Authorization: `Bearer ${TOKEN}` };

describe('startFakeConductor', () => {
  it('serves the six reads, each with the contract and when it was made', async () => {
    const fake = await conductor({ token: TOKEN, state: fakeConductorState(NOW) });
    const read = async (path: string) => {
      const answer = await ask(fake.url, `${STATUS_BASE}${path}`, { headers: bearer });
      expect(answer.status, path).toBe(200);
      expect(answer.headers['content-type']).toBe('application/json; charset=utf-8');
      return JSON.parse(answer.body) as Record<string, unknown>;
    };
    expect(await read('/meta')).toMatchObject({
      contract: 1,
      generatedAt: NOW.toISOString(),
      name: 'conductor',
      waiting: 5,
    });
    expect(((await read('/missions?state=running'))['missions'] as unknown[]).length).toBe(7);
    expect(await read('/missions/m-4c1e')).toMatchObject({ mission: { id: 'm-4c1e' } });
    expect(await read('/missions/m-4c1e/tree')).toMatchObject({
      mission: { id: 'm-4c1e', project: 'tidewater/harbor-api', name: 'Payments retry' },
      agents: expect.any(Array) as unknown,
    });
    expect(((await read('/attention'))['items'] as unknown[]).length).toBe(5);
    expect(await read('/queues')).toEqual({
      contract: 1,
      generatedAt: NOW.toISOString(),
      queues: [],
    });
  });

  it('answers 404 for a mission or a read it does not have', async () => {
    const fake = await conductor({ state: fakeConductorState(NOW) });
    for (const path of [
      '/missions/m-none',
      '/missions/m-none/tree',
      '/missions/__proto__/tree',
      '/missions/constructor',
      '/projects',
      '/meta/extra',
    ]) {
      expect((await ask(fake.url, `${STATUS_BASE}${path}`)).status, path).toBe(404);
    }
    fake.set({ ...fakeConductorState(NOW), trees: {} });
    expect((await ask(fake.url, `${STATUS_BASE}/missions/m-4c1e/tree`)).status).toBe(404);
  });

  it('asks for its token when it has one, and records only whether it came', async () => {
    const fake = await conductor({ token: TOKEN });
    const missing = await ask(fake.url, `${STATUS_BASE}/meta`);
    expect([missing.status, missing.headers['www-authenticate']]).toEqual([401, 'Bearer']);
    const wrong = await ask(fake.url, `${STATUS_BASE}/meta`, {
      headers: { Authorization: 'Bearer something-else' },
    });
    expect(wrong.status).toBe(401);
    expect((await ask(fake.url, `${STATUS_BASE}/meta`, { headers: bearer })).status).toBe(200);
    expect(fake.requests.map((request) => request.authorization)).toEqual([
      'none',
      'wrong',
      'right',
    ]);
    expect(JSON.stringify(fake.requests)).not.toContain(TOKEN);
  });

  it('answers 304 to a tag it gave, even though the time in the answer moved on', async () => {
    let now = NOW;
    const fake = await conductor({ now: () => now, state: fakeConductorState(NOW) });
    const first = await ask(fake.url, `${STATUS_BASE}/attention`);
    const etag = String(first.headers['etag']);
    expect(etag).toMatch(/^"[0-9a-f]{20}"$/);
    now = new Date(NOW.getTime() + 60_000);
    const again = await ask(fake.url, `${STATUS_BASE}/attention`, {
      headers: { 'If-None-Match': etag },
    });
    expect([again.status, again.body]).toEqual([304, '']);
    fake.set({ ...fakeConductorState(NOW), attention: [] });
    const changed = await ask(fake.url, `${STATUS_BASE}/attention`, {
      headers: { 'If-None-Match': etag },
    });
    expect(changed.status).toBe(200);
  });

  it('accepts GET and nothing else, on every address', async () => {
    const fake = await conductor({ state: fakeConductorState(NOW) });
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']) {
      for (const path of [`${STATUS_BASE}/attention`, '/attention/ap-118', '/missions/new']) {
        const answer = await ask(fake.url, path, { method });
        expect([answer.status, answer.headers['allow']], `${method} ${path}`).toEqual([405, 'GET']);
      }
    }
  });

  it('answers only to its own address, so no other name can reach it', async () => {
    const fake = await conductor({ state: fakeConductorState(NOW) });
    const port = new URL(fake.url).port;
    for (const host of [`localhost:${port}`, `attacker.example:${port}`, '127.0.0.1']) {
      const answer = await ask(fake.url, `${STATUS_BASE}/meta`, { headers: { Host: host } });
      expect(answer.status, host).toBe(421);
    }
    expect(fake.requests).toEqual([]);
  });

  it('shows a plain page for each address Conductor links to, which cannot be framed', async () => {
    const fake = await conductor();
    const pages: [string, string, string[]][] = [
      ['/', 'Front page', []],
      ['/attention', 'Waiting for you', []],
      ['/attention/ap-118', 'Waiting for you', ['ap-118']],
      ['/missions/m-4c1e', 'Mission', ['m-4c1e']],
      ['/missions/m-4c1e/agents/a-0c41', 'Agent', ['m-4c1e', 'a-0c41']],
      ['/missions/m-4c1e/result', 'Result', ['m-4c1e']],
      ['/projects/harbor-api', 'Project', ['harbor-api']],
    ];
    for (const [path, heading, shown] of pages) {
      const answer = await ask(fake.url, path);
      expect(answer.status, path).toBe(200);
      expect(answer.headers['content-type']).toBe('text/html; charset=utf-8');
      expect(answer.headers['content-security-policy']).toBe(
        "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
      );
      expect(answer.body).toContain('<title>Stand-in for Conductor</title>');
      expect(answer.body).toContain(`<h1>${heading}</h1>`);
      for (const text of shown) expect(answer.body).toContain(`<dd>${text}</dd>`);
    }
    for (const path of ['/missions/m%201', '/elsewhere', '/missions/m-1/agents', '/projects/a/b']) {
      expect((await ask(fake.url, path)).status, path).toBe(404);
    }
  });

  it('shows what a link to a new mission carries, as text', async () => {
    const fake = await conductor();
    const query = Object.entries({
      formation: 'ignored',
      repo: 'tidewater/harbor-api',
      task: 'Pick up <b>harbor-api</b> again & "soon"',
      source: 'repo-pulse',
      ref: 'n0123456789abcde',
    })
      .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
      .join('&');
    const answer = await ask(fake.url, `/missions/new?${query}&ref=second`);
    expect(answer.body).toContain('<h1>New mission</h1>');
    expect(answer.body).toContain('<dd>tidewater/harbor-api</dd>');
    expect(answer.body).toContain(
      '<dd>Pick up &#60;b&#62;harbor-api&#60;/b&#62; again &#38; &#34;soon&#34;</dd>',
    );
    expect(answer.body).toContain('<dd>n0123456789abcde</dd>');
    expect(answer.body).not.toContain('<b>');
    expect(answer.body).not.toContain('ignored');
    expect(answer.body).not.toContain('second');
  });

  it('reads each value as the contract writes it, so a + stays a +', async () => {
    const fake = await conductor();
    const answer = await ask(
      fake.url,
      '/missions/new?repo=tidewater%2Fharbor-api&task=Work+on%20C%2B%2B&source&ref=100%',
    );
    expect(answer.body).toContain('<dd>tidewater/harbor-api</dd>');
    expect(answer.body).toContain('<dd>Work+on C++</dd>');
    expect(answer.body).toContain('<dt>source</dt><dd></dd>');
    // Text that is not valid percent-encoding is shown as it came.
    expect(answer.body).toContain('<dt>ref</dt><dd>100%</dd>');
  });

  it('can pretend to have no status API, to redirect, or to answer far too much', async () => {
    const fake = await conductor({ mode: 'no-api' });
    expect((await ask(fake.url, `${STATUS_BASE}/meta`)).status).toBe(404);
    expect((await ask(fake.url, '/missions/m-1')).status).toBe(404);
    fake.answer('redirect');
    const moved = await ask(fake.url, `${STATUS_BASE}/meta`);
    expect([moved.status, moved.headers['location']]).toEqual([302, `${STATUS_BASE}/elsewhere`]);
    fake.answer('oversize');
    expect((await ask(fake.url, `${STATUS_BASE}/meta`)).body.length).toBeGreaterThan(
      2 * 1024 * 1024,
    );
  });

  it('answers slowly when told to, and still closes at once', async () => {
    const fake = await conductor({ mode: 'slow', slowMs: 60_000 });
    const pending = ask(fake.url, `${STATUS_BASE}/meta`).catch(() => 'closed');
    await new Promise((resolve) => setTimeout(resolve, 50));
    const started = Date.now();
    await fake.close();
    expect(await pending).toBe('closed');
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it('answers slowly with the real answer once the wait is over', async () => {
    const fake = await conductor({ mode: 'slow', slowMs: 50, state: fakeConductorState(NOW) });
    expect((await ask(fake.url, `${STATUS_BASE}/meta`)).status).toBe(200);
  });

  it('takes another port when the one asked for is taken', async () => {
    const first = await conductor();
    const port = Number(new URL(first.url).port);
    const second = await conductor({ port });
    expect(Number(new URL(second.url).port)).not.toBe(port);
    expect((await ask(second.url, `${STATUS_BASE}/meta`)).status).toBe(200);
  });

  it('keeps only the latest hundred requests', async () => {
    const fake = await conductor();
    for (let count = 0; count < 105; count += 1) await ask(fake.url, `${STATUS_BASE}/queues`);
    expect(fake.requests).toHaveLength(100);
  });
});
