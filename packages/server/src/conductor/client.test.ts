import { afterEach, describe, expect, it } from 'vitest';
import { Secret } from '../github/token.js';
import { BODY_MAX, createConductorClient, type Fetch, type ReadResult } from './client.js';
import { startFakeConductor, type FakeConductor, type FakeConductorOptions } from './fake.js';
import { fakeConductorState } from './fixture.js';
import { parseAttention, parseMeta, parseMissions, parseTree } from './schemas.js';

const NOW = new Date('2026-12-12T14:00:00.000Z');
const TOKEN = 'made-up-read-token-0123';

const running: FakeConductor[] = [];
afterEach(async () => {
  await Promise.all(running.splice(0).map((fake) => fake.close()));
});

/** A stand-in for Conductor that the test closes when it ends. */
async function conductor(options: FakeConductorOptions = {}): Promise<FakeConductor> {
  const fake = await startFakeConductor({ now: () => NOW, token: TOKEN, ...options });
  running.push(fake);
  return fake;
}

interface ClientOptions {
  token?: string | null;
  fetch?: Fetch;
  timeoutMs?: number;
}

/** A client with a clock the test moves by hand. */
function client(url: string, { token = TOKEN, ...rest }: ClientOptions = {}) {
  let at = NOW.getTime();
  const reader = createConductorClient({
    url,
    token: () => Promise.resolve(token === null ? null : new Secret(token)),
    now: () => new Date(at),
    ...rest,
  });
  return {
    read: reader.read,
    pass: (ms: number) => {
      at += ms;
    },
  };
}

const bodyOf = (result: ReadResult): unknown => {
  if (result.kind !== 'ok') throw new Error(`expected an answer, got ${result.kind}`);
  return result.body;
};

/** A fetch that answers every request with what `answer` makes, and keeps what it was asked. */
function answering(answer: () => Response | Promise<Response>) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetcher: Fetch = (url, init) => {
    calls.push({ url, init });
    return Promise.resolve(answer());
  };
  return { fetcher, calls };
}

const URL_OF_FAKE = 'http://127.0.0.1:3999';

describe('createConductorClient against the stand-in', () => {
  it('reads with the token, and gets the remembered answer back when nothing changed', async () => {
    const fake = await conductor({ state: fakeConductorState(NOW) });
    const reader = client(fake.url);
    const first = await reader.read('/meta');
    expect(first).toMatchObject({ kind: 'ok', changed: true });
    expect(parseMeta(bodyOf(first))).toMatchObject({ kind: 'ok', value: { waiting: 5 } });

    reader.pass(5000);
    const second = await reader.read('/meta');
    expect(second).toEqual({ kind: 'ok', body: bodyOf(first), changed: false });
    expect(fake.requests).toEqual([
      { method: 'GET', path: '/meta', authorization: 'right', ifNoneMatch: false },
      { method: 'GET', path: '/meta', authorization: 'right', ifNoneMatch: true },
    ]);

    fake.set({ ...fakeConductorState(NOW), meta: { name: 'conductor', onHold: true } });
    reader.pass(5000);
    const third = await reader.read('/meta');
    expect(third).toMatchObject({ kind: 'ok', changed: true });
    expect(parseMeta(bodyOf(third))).toMatchObject({ value: { onHold: true } });
  });

  it('reads every list, with links on the configured address, relative or by another loopback name', async () => {
    const state = fakeConductorState(NOW);
    const fake = await conductor({ state });
    const port = new URL(fake.url).port;
    const [approval, question] = state.attention as Record<string, unknown>[];
    fake.set({
      ...state,
      attention: [
        { ...approval, link: `http://localhost:${port}/attention/ap-118` },
        { ...question, link: 'http://example.com/elsewhere' },
      ],
    });
    const reader = client(fake.url);
    const attention = parseAttention(bodyOf(await reader.read('/attention')), fake.url);
    expect(attention.kind === 'ok' && attention.value.map((item) => item.link)).toEqual([
      `${fake.url}/attention/ap-118`,
      `${fake.url}/attention/qu-042`,
    ]);
    const missions = parseMissions(
      bodyOf(await reader.read('/missions')),
      fake.url,
      NOW.toISOString(),
    );
    expect(missions).toMatchObject({ kind: 'ok', skipped: 0 });
    expect(missions.kind === 'ok' && missions.value[0]?.link).toBe(`${fake.url}/missions/m-4c1e`);
    const tree = parseTree(bodyOf(await reader.read('/missions/m-4c1e/tree')), fake.url, 'm-4c1e');
    expect(tree.kind === 'ok' && tree.value[3]?.link).toBe(
      `${fake.url}/missions/m-4c1e/agents/a-0c41`,
    );
    expect(await reader.read('/missions/m-4c1e')).toMatchObject({ kind: 'ok' });
    expect(await reader.read('/queues')).toMatchObject({ kind: 'ok' });
  });

  it('says the token was refused, and whether one was sent', async () => {
    const fake = await conductor();
    expect(await client(fake.url, { token: 'not-the-token' }).read('/meta')).toEqual({
      kind: 'rejected',
      tokenSent: true,
    });
    expect(await client(fake.url, { token: null }).read('/meta')).toEqual({
      kind: 'rejected',
      tokenSent: false,
    });
    // A token that cannot go in a header is not sent at all.
    expect(await client(fake.url, { token: `${TOKEN}\nX-Other: 1` }).read('/meta')).toEqual({
      kind: 'rejected',
      tokenSent: false,
    });
    expect(fake.requests.map((request) => request.authorization)).toEqual([
      'wrong',
      'none',
      'none',
    ]);
  });

  it('says Conductor is not running when nothing listens at the address', async () => {
    const fake = await conductor();
    await fake.close();
    expect(await client(fake.url).read('/meta')).toEqual({ kind: 'unreachable' });
  });

  it('tells a Conductor without the status API from a mission that is not there', async () => {
    const fake = await conductor({ mode: 'no-api' });
    const reader = client(fake.url);
    expect(await reader.read('/meta')).toEqual({ kind: 'no-api' });
    expect(await reader.read('/attention')).toEqual({ kind: 'unexpected' });
    fake.answer('normal');
    expect(await reader.read('/missions/m-gone')).toEqual({ kind: 'not-found' });
    expect(await reader.read('/missions/m-gone/tree')).toEqual({ kind: 'not-found' });
  });

  it('reads an answer in another contract, for the caller to call a mismatch', async () => {
    const fake = await conductor({ contract: 2, state: fakeConductorState(NOW) });
    const reader = client(fake.url);
    expect(parseMeta(bodyOf(await reader.read('/meta')))).toEqual({
      kind: 'mismatch',
      contract: 2,
    });
    expect(parseAttention(bodyOf(await reader.read('/attention')), fake.url)).toEqual({
      kind: 'mismatch',
      contract: 2,
    });
  });

  it('keeps the good items of an answer with bad ones, and a tree that loops as data', async () => {
    const state = fakeConductorState(NOW);
    const fake = await conductor({
      state: {
        ...state,
        missions: [...state.missions, { id: 'm-bad', project: 'nobody' }, 'x', null],
        trees: {
          'm-4c1e': [
            { id: 'a-1', parent: 'a-2', name: 'one', depth: 1, state: 'working' },
            { id: 'a-2', parent: 'a-1', name: 'two', depth: 2, state: 'working' },
          ],
        },
      },
    });
    const reader = client(fake.url);
    const missions = parseMissions(
      bodyOf(await reader.read('/missions')),
      fake.url,
      NOW.toISOString(),
    );
    expect(missions.kind === 'ok' && [missions.value.length, missions.skipped]).toEqual([7, 3]);
    const tree = parseTree(bodyOf(await reader.read('/missions/m-4c1e/tree')), fake.url, 'm-4c1e');
    expect(tree.kind === 'ok' && tree.value.map((agent) => agent.parent)).toEqual(['a-2', 'a-1']);
  });

  it('gives up on a Conductor that takes too long', async () => {
    const fake = await conductor({ mode: 'slow', slowMs: 2000 });
    expect(await client(fake.url, { timeoutMs: 200 }).read('/meta')).toEqual({
      kind: 'unreachable',
    });
  });

  it('gives up on an answer that starts and then stops coming', async () => {
    const fake = await conductor({ mode: 'stall' });
    expect(await client(fake.url, { timeoutMs: 200 }).read('/meta')).toEqual({
      kind: 'unreachable',
    });
  });

  it('follows no redirect, so the token goes nowhere else', async () => {
    const fake = await conductor({ mode: 'redirect' });
    expect(await client(fake.url).read('/meta')).toEqual({ kind: 'unexpected' });
    expect(fake.requests.map((request) => request.path)).toEqual(['/meta']);
  });

  it('stops reading an answer that is too long', async () => {
    const fake = await conductor({ mode: 'oversize' });
    expect(await client(fake.url).read('/attention')).toEqual({ kind: 'unexpected' });
  });

  it('asks for meta and attention at most every 5 seconds, and for the rest every 15', async () => {
    const fake = await conductor({ state: fakeConductorState(NOW) });
    const reader = client(fake.url);
    expect((await reader.read('/meta')).kind).toBe('ok');
    expect((await reader.read('/attention')).kind).toBe('ok');
    expect((await reader.read('/missions')).kind).toBe('ok');
    expect((await reader.read('/missions/m-4c1e/tree')).kind).toBe('ok');
    expect((await reader.read('/missions/m-5d20/tree')).kind).toBe('ok');
    reader.pass(4999);
    expect(await reader.read('/meta')).toEqual({ kind: 'too-soon' });
    expect(await reader.read('/attention')).toEqual({ kind: 'too-soon' });
    reader.pass(1);
    expect((await reader.read('/meta')).kind).toBe('ok');
    expect(await reader.read('/missions?state=running')).toEqual({ kind: 'too-soon' });
    expect(await reader.read('/missions/m-4c1e/tree')).toEqual({ kind: 'too-soon' });
    reader.pass(10_000);
    expect((await reader.read('/missions?state=running')).kind).toBe('ok');
    expect((await reader.read('/missions/m-4c1e/tree')).kind).toBe('ok');
    expect(fake.requests.map((request) => request.path)).toEqual([
      '/meta',
      '/attention',
      '/missions',
      '/missions/m-4c1e/tree',
      '/missions/m-5d20/tree',
      '/meta',
      '/missions?state=running',
      '/missions/m-4c1e/tree',
    ]);
  });
});

describe('createConductorClient on its own', () => {
  it('reads only from an address on this machine', () => {
    for (const url of [
      'http://example.com:3000',
      'http://127.0.0.1',
      'http://127.0.0.1:3000/x',
      '',
    ]) {
      expect(() => createConductorClient({ url, token: () => Promise.resolve(null) }), url).toThrow(
        'Conductor is read only on this machine.',
      );
    }
  });

  it('sends a GET with no redirects, a time limit and the token as a bearer', async () => {
    const { fetcher, calls } = answering(() => Response.json({ contract: 1 }));
    await client(URL_OF_FAKE, { fetch: fetcher }).read('/missions?state=running,held');
    expect(calls[0]?.url).toBe(`${URL_OF_FAKE}/api/status/v1/missions?state=running,held`);
    expect(calls[0]?.init).toMatchObject({
      method: 'GET',
      redirect: 'error',
      headers: { Accept: 'application/json', Authorization: `Bearer ${TOKEN}` },
    });
    expect(calls[0]?.init.signal).toBeInstanceOf(AbortSignal);
  });

  it('asks for nothing but the reads of the status API', async () => {
    const { fetcher, calls } = answering(() => Response.json({}));
    const reader = client(URL_OF_FAKE, { fetch: fetcher });
    for (const path of [
      '/missions/m-1/approve',
      '/missions/../meta',
      'meta',
      '/meta/',
      '/settings',
      '/missions/m 1',
      '/meta?x=<script>',
    ]) {
      await expect(reader.read(path), path).rejects.toThrow(
        "Not a read of Conductor's status API.",
      );
    }
    expect(calls).toEqual([]);
  });

  it('turns every status it does not expect into a kind of failure, keeping nothing of the answer', async () => {
    const cases: [Response, ReadResult][] = [
      [
        new Response('{"error":"forbidden"}', { status: 403 }),
        { kind: 'rejected', tokenSent: true },
      ],
      [new Response('slow down', { status: 429 }), { kind: 'too-soon' }],
      [new Response(`token ${TOKEN}`, { status: 500 }), { kind: 'unexpected' }],
      [new Response('{}', { status: 201 }), { kind: 'unexpected' }],
      [new Response(null, { status: 304 }), { kind: 'unexpected' }],
      [new Response(`{"token":"${TOKEN}"`), { kind: 'unexpected' }],
      [new Response(new Uint8Array([0x7b, 0xff, 0x7d])), { kind: 'unexpected' }],
      [new Response(null, { status: 200 }), { kind: 'unexpected' }],
    ];
    for (const [response, expected] of cases) {
      const { fetcher } = answering(() => response);
      const result = await client(URL_OF_FAKE, { fetch: fetcher }).read('/attention');
      expect(result).toEqual(expected);
      expect(JSON.stringify(result)).not.toContain(TOKEN);
    }
  });

  it('counts the length of what it reads, not what the answer says its length is', async () => {
    const big = '"' + 'x'.repeat(BODY_MAX) + '"';
    const { fetcher } = answering(() => new Response(big, { headers: { 'content-length': '10' } }));
    expect(await client(URL_OF_FAKE, { fetch: fetcher }).read('/meta')).toEqual({
      kind: 'unexpected',
    });
    const fits = 'x'.repeat(BODY_MAX - 2);
    const { fetcher: fitting } = answering(() => new Response(`"${fits}"`));
    expect(await client(URL_OF_FAKE, { fetch: fitting }).read('/meta')).toMatchObject({
      kind: 'ok',
    });
  });

  it('tells a request nobody answered from one that broke a rule, and keeps no message', async () => {
    const failing =
      (error: Error): Fetch =>
      () =>
        Promise.reject(error);
    const refused = new TypeError('fetch failed', {
      cause: Object.assign(new Error(`connect to Bearer ${TOKEN}`), { code: 'ECONNREFUSED' }),
    });
    const reset = new TypeError('terminated', {
      cause: Object.assign(new Error('other side closed'), { code: 'UND_ERR_SOCKET' }),
    });
    const timeout = new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    const redirect = new TypeError('fetch failed', { cause: new Error('unexpected redirect') });
    const header = new TypeError(`Headers.append: "Bearer ${TOKEN}" is an invalid header value.`);
    const cases: [Error, ReadResult['kind']][] = [
      [refused, 'unreachable'],
      [reset, 'unreachable'],
      [timeout, 'unreachable'],
      [redirect, 'unexpected'],
      [header, 'unexpected'],
      [new Error('anything else'), 'unexpected'],
    ];
    for (const [error, kind] of cases) {
      const result = await client(URL_OF_FAKE, { fetch: failing(error) }).read('/meta');
      expect(result).toEqual({ kind });
      expect(JSON.stringify(result)).not.toContain(TOKEN);
    }
  });

  it('sends an entity tag back only when it is safe to', async () => {
    for (const [etag, sent] of [
      ['"abc123"', true],
      ['W/"abc123"', true],
      ['abc123', false],
      ['"a\u00e9"', false],
      [`"${'a'.repeat(201)}"`, false],
      ['"has"quote"', false],
    ] as const) {
      const { fetcher, calls } = answering(() =>
        Response.json({ contract: 1 }, { headers: { ETag: etag } }),
      );
      const reader = client(URL_OF_FAKE, { fetch: fetcher });
      await reader.read('/meta');
      reader.pass(5000);
      await reader.read('/meta');
      const headers = calls[1]?.init.headers as Record<string, string>;
      expect(headers['If-None-Match'], etag).toBe(sent ? etag : undefined);
    }
  });

  it('says an answer is unchanged when it is the same as the last one, with or without a tag', async () => {
    const { fetcher } = answering(() => Response.json({ contract: 1, items: [] }));
    const reader = client(URL_OF_FAKE, { fetch: fetcher });
    expect(await reader.read('/attention')).toMatchObject({ changed: true });
    reader.pass(5000);
    expect(await reader.read('/attention')).toMatchObject({ kind: 'ok', changed: false });
  });

  it('reads without a token when the token cannot be read', async () => {
    const { fetcher, calls } = answering(() => Response.json({}));
    const reader = createConductorClient({
      url: URL_OF_FAKE,
      token: () => Promise.reject(new Error('store failed')),
      fetch: fetcher,
    });
    expect(await reader.read('/meta')).toMatchObject({ kind: 'ok' });
    expect(calls[0]?.init.headers).toEqual({ Accept: 'application/json' });
  });

  it('is not held back by a clock that went back', async () => {
    const { fetcher, calls } = answering(() => Response.json({}));
    const reader = client(URL_OF_FAKE, { fetch: fetcher });
    await reader.read('/meta');
    reader.pass(-60_000);
    await reader.read('/meta');
    expect(calls).toHaveLength(2);
  });
});
