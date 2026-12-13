import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { CONDUCTOR_CONTRACT } from '@repo-pulse/shared';
import { BODY_MAX, STATUS_BASE } from './client.js';

/*
 * A stand-in for Conductor: a small server on this machine that answers the
 * six reads of the status API (contract §5) from a state it is given, and
 * shows a plain page for each address Conductor links to. The demo runs one
 * so that the Conductor parts of the page have something to show without a
 * real Conductor, and the tests run one to read from. It holds invented
 * data only, and, like Conductor, it accepts `GET` and nothing else.
 */

/** What the stand-in serves, as Conductor would send it. Each read adds `contract` and `generatedAt`. */
export interface FakeConductorState {
  /** What `meta` says, besides `contract` and `generatedAt`. */
  meta: Readonly<Record<string, unknown>>;
  missions: readonly unknown[];
  /** Each mission's agents, by mission id. */
  trees: Readonly<Record<string, readonly unknown[]>>;
  attention: readonly unknown[];
}

/**
 * How it answers the status API: as it should, as a Conductor without the
 * API (`404` for everything), too slowly, by starting an answer and never
 * finishing it, with a redirect, or with an answer far too long. The other failures a test needs come from the state (items
 * that are not right, a tree with a loop), from `contract` or from closing it.
 */
export type FakeMode = 'normal' | 'no-api' | 'slow' | 'stall' | 'redirect' | 'oversize';

export interface FakeConductorOptions {
  now?: () => Date;
  /** The read token it asks for. Without one, it asks for none. */
  token?: string;
  state?: FakeConductorState;
  /** The contract it says it speaks. */
  contract?: number;
  /** The port to listen on. When it is taken or refused, or not given, the system picks a free one. */
  port?: number;
  mode?: FakeMode;
  /** How long a slow answer takes. */
  slowMs?: number;
}

/** One request it was sent, without the token: only whether one came and was right. */
export interface FakeRequest {
  method: string;
  path: string;
  authorization: 'none' | 'right' | 'wrong';
  ifNoneMatch: boolean;
}

export interface FakeConductor {
  /** Its origin, such as `http://127.0.0.1:43123`. */
  url: string;
  close: () => Promise<void>;
  /** Serves another state from now on. */
  set: (state: FakeConductorState) => void;
  /** Answers in another way from now on. */
  answer: (mode: FakeMode) => void;
  /** The latest requests, oldest first. */
  requests: FakeRequest[];
}

/** A Conductor with nothing to say. */
export const EMPTY_CONDUCTOR: FakeConductorState = {
  meta: { name: 'conductor', onHold: false, killSwitch: false },
  missions: [],
  trees: {},
  attention: [],
};

const HOST = '127.0.0.1';
const REQUESTS_KEPT = 100;
/**
 * Why a port it was asked to try may be refused, and another taken: in use,
 * or, on Windows, inside a range the system keeps for itself.
 */
const PORT_REFUSED = new Set(['EADDRINUSE', 'EACCES']);
const ID = '[A-Za-z0-9_-]{1,64}';
const API = new RegExp(
  `^${STATUS_BASE}/(meta|missions|attention|queues|missions/(${ID})|missions/(${ID})/tree)$`,
);

/** Whether the field is the mission with this id. */
function isMission(item: unknown, id: string): item is Record<string, unknown> {
  return typeof item === 'object' && item !== null && 'id' in item && item.id === id;
}

/** Text for a page, with every character that means something in HTML written as an entity. */
function escape(value: string): string {
  return value.replace(/[&<>"']/g, (char) => `&#${String(char.charCodeAt(0))};`);
}

/** The page for one of Conductor's addresses. It changes nothing, as Conductor's own pages do not when opened. */
function page(kind: string, details: [string, string][]): string {
  const rows = details
    .map(([name, value]) => `<dt>${escape(name)}</dt><dd>${escape(value)}</dd>`)
    .join('');
  return [
    '<!doctype html>',
    '<html lang="en">',
    '<meta charset="utf-8">',
    '<title>Stand-in for Conductor</title>',
    '<style>body{font:16px/1.5 system-ui,sans-serif;margin:2rem;max-width:40rem}dt{font-weight:600}</style>',
    '<p>Stand-in for Conductor</p>',
    `<h1>${escape(kind)}</h1>`,
    `<dl>${rows}</dl>`,
    '</html>',
  ].join('\n');
}

/**
 * A value of the query read as the contract writes it (§3): percent-encoded
 * UTF-8, each value decoded on its own. A `+` stays a `+`, as it would for a
 * Conductor that decodes each value on its own, so a link that wrote a
 * space as `+` shows it here. The first value of a name counts; text
 * that is not valid percent-encoding is shown as it came.
 */
function queryValue(search: string, name: string): string {
  for (const pair of search.replace(/^\?/, '').split('&')) {
    const at = pair.indexOf('=');
    const [key, value] = at === -1 ? [pair, ''] : [pair.slice(0, at), pair.slice(at + 1)];
    if (decoded(key) === name) return decoded(value);
  }
  return '';
}

/** Percent-encoded text decoded, or as it came when it is not valid. */
function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/**
 * The kind of page and what it shows for one of the addresses Conductor
 * links to (contract §3, §5.3), or for its front page, or null.
 */
function pageFor(url: URL): string | null {
  const path = url.pathname;
  if (path === '/') return page('Front page', []);
  if (path === '/attention') return page('Waiting for you', []);
  if (path === '/missions/new') {
    const fields = ['repo', 'task', 'source', 'ref'] as const;
    return page(
      'New mission',
      fields.map((name) => [name, queryValue(url.search, name)]),
    );
  }
  const patterns: [RegExp, string, string[]][] = [
    [new RegExp(`^/attention/(${ID})$`), 'Waiting for you', ['Item']],
    [new RegExp(`^/missions/(${ID})$`), 'Mission', ['Mission']],
    [new RegExp(`^/missions/(${ID})/result$`), 'Result', ['Mission']],
    [new RegExp(`^/missions/(${ID})/agents/(${ID})$`), 'Agent', ['Mission', 'Agent']],
    [/^\/projects\/([\w.-]{1,100})$/, 'Project', ['Project']],
  ];
  for (const [pattern, kind, names] of patterns) {
    const found = pattern.exec(path);
    if (found !== null)
      return page(
        kind,
        names.map((name, at) => [name, found[at + 1] ?? '']),
      );
  }
  return null;
}

/**
 * Starts a stand-in for Conductor on this machine's loopback address. It
 * answers only requests whose `Host` is its own address, so a web page
 * cannot read it through a name that points here (DNS rebinding), and it
 * accepts `GET` and nothing else.
 */
export async function startFakeConductor({
  now = () => new Date(),
  token,
  state = EMPTY_CONDUCTOR,
  contract = CONDUCTOR_CONTRACT,
  port = 0,
  mode = 'normal',
  slowMs = 5000,
}: FakeConductorOptions = {}): Promise<FakeConductor> {
  let serving = state;
  let answering = mode;
  let host = '';
  const requests: FakeRequest[] = [];
  const timers = new Set<NodeJS.Timeout>();
  const expected = token === undefined ? null : Buffer.from(`Bearer ${token}`);

  const authorization = (request: IncomingMessage): FakeRequest['authorization'] => {
    const given = request.headers.authorization;
    if (given === undefined) return 'none';
    const bytes = Buffer.from(given);
    return expected !== null && bytes.length === expected.length && timingSafeEqual(bytes, expected)
      ? 'right'
      : 'wrong';
  };

  const send = (
    response: ServerResponse,
    status: number,
    body: string,
    headers: Record<string, string> = {},
  ): void => {
    response.writeHead(status, {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      ...headers,
    });
    response.end(body);
  };

  const json = (
    request: IncomingMessage,
    response: ServerResponse,
    content: Record<string, unknown>,
  ): void => {
    // The tag leaves out when the answer was made, so an unchanged state gives an unchanged tag.
    const etag = `"${createHash('sha256')
      .update(JSON.stringify({ contract, ...content }))
      .digest('hex')
      .slice(0, 20)}"`;
    if (request.headers['if-none-match'] === etag) {
      send(response, 304, '', { ETag: etag });
      return;
    }
    const body = JSON.stringify({ contract, generatedAt: now().toISOString(), ...content });
    send(response, 200, body, { 'Content-Type': 'application/json; charset=utf-8', ETag: etag });
  };

  const api = (request: IncomingMessage, response: ServerResponse, path: string): void => {
    const found = API.exec(path);
    if (found === null) {
      send(response, 404, '{"error":"not_found"}', { 'Content-Type': 'application/json' });
      return;
    }
    const [, read, one, tree] = found;
    if (read === 'meta') {
      json(request, response, { ...serving.meta });
    } else if (read === 'missions') {
      json(request, response, { missions: serving.missions });
    } else if (read === 'attention') {
      json(request, response, { items: serving.attention });
    } else if (read === 'queues') {
      json(request, response, { queues: [] });
    } else {
      const id = one ?? tree ?? '';
      const mission = serving.missions.find((item) => isMission(item, id));
      const agents = Object.hasOwn(serving.trees, id) ? serving.trees[id] : undefined;
      if (mission === undefined || (tree !== undefined && agents === undefined)) {
        send(response, 404, '{"error":"not_found"}', { 'Content-Type': 'application/json' });
      } else if (tree === undefined) {
        json(request, response, { mission });
      } else {
        const { project, name, state: missionState, startedAt } = mission;
        json(request, response, {
          mission: { id, project, name, state: missionState, startedAt },
          agents,
        });
      }
    }
  };

  const oversize = (response: ServerResponse): void => {
    response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    const chunk = ' '.repeat(64 * 1024);
    response.write('{"contract":1,"items":[');
    for (let sent = 0; sent <= 2 * BODY_MAX; sent += chunk.length) response.write(chunk);
    response.end(']}');
  };

  const handle = (request: IncomingMessage, response: ServerResponse): void => {
    if (request.headers.host !== host) {
      send(response, 421, 'Not this address.', { 'Content-Type': 'text/plain; charset=utf-8' });
      return;
    }
    const url = new URL(request.url ?? '/', `http://${host}`);
    const isApi = url.pathname.startsWith(`${STATUS_BASE}/`);
    if (isApi) {
      requests.push({
        method: request.method ?? '',
        path: `${url.pathname.slice(STATUS_BASE.length)}${url.search}`,
        authorization: authorization(request),
        ifNoneMatch: request.headers['if-none-match'] !== undefined,
      });
      requests.splice(0, Math.max(0, requests.length - REQUESTS_KEPT));
    }
    if (request.method !== 'GET') {
      send(response, 405, 'Only GET.', { Allow: 'GET', 'Content-Type': 'text/plain' });
      return;
    }
    if (answering === 'no-api') {
      send(response, 404, 'Not found.', { 'Content-Type': 'text/plain' });
      return;
    }
    if (!isApi) {
      const html = pageFor(url);
      if (html === null) send(response, 404, 'Not found.', { 'Content-Type': 'text/plain' });
      else
        send(response, 200, html, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Security-Policy':
            "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
          'X-Frame-Options': 'DENY',
        });
      return;
    }
    if (token !== undefined && authorization(request) !== 'right') {
      send(response, 401, '{"error":"unauthorized"}', {
        'Content-Type': 'application/json',
        'WWW-Authenticate': 'Bearer',
      });
      return;
    }
    if (answering === 'redirect') {
      send(response, 302, '', { Location: `${STATUS_BASE}/elsewhere` });
    } else if (answering === 'oversize') {
      oversize(response);
    } else if (answering === 'stall') {
      // The head and the start of the body, and then nothing until it is closed.
      response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      response.write('{"contract":1,');
    } else if (answering === 'slow') {
      const timer = setTimeout(() => {
        timers.delete(timer);
        api(request, response, url.pathname);
      }, slowMs);
      timers.add(timer);
    } else {
      api(request, response, url.pathname);
    }
  };

  const server = createServer(handle);
  const listening = (on: number): Promise<number> =>
    new Promise((resolve, reject) => {
      const failed = (error: Error): void => {
        reject(error);
      };
      server.once('error', failed);
      server.listen(on, HOST, () => {
        server.off('error', failed);
        resolve((server.address() as AddressInfo).port);
      });
    });
  let actual: number;
  try {
    actual = await listening(port);
  } catch (error) {
    if (!PORT_REFUSED.has((error as NodeJS.ErrnoException).code ?? '') || port === 0) throw error;
    actual = await listening(0);
  }
  host = `${HOST}:${String(actual)}`;

  return {
    url: `http://${host}`,
    close: () => close(server, timers),
    set: (next) => {
      serving = next;
    },
    answer: (next) => {
      answering = next;
    },
    requests,
  };
}

function close(server: Server, timers: Set<NodeJS.Timeout>): Promise<void> {
  for (const timer of timers) clearTimeout(timer);
  timers.clear();
  return new Promise((resolve) => {
    server.close(() => {
      resolve();
    });
    server.closeAllConnections();
  });
}
