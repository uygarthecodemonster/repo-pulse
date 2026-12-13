import { createHash } from 'node:crypto';
import { loopbackOrigin } from '../config/schema.js';
import type { Secret } from '../github/token.js';

/** Where the status API is on Conductor. Fixed here, so the configured address stays an origin only. */
export const STATUS_BASE = '/api/status/v1';

/** How long one read may take, from asking to the last byte. */
export const READ_TIMEOUT_MS = 3000;

/** The most of one answer that is read. A longer answer is not one of Conductor's. */
export const BODY_MAX = 1024 * 1024;

/**
 * How often each read may be asked for (contract §5.5): `meta` and
 * `attention` every 5 seconds, every other read every 15 seconds.
 */
const QUICK_MS = 5000;
const SLOW_MS = 15_000;
const QUICK_PATHS: ReadonlySet<string> = new Set(['/meta', '/attention']);

/**
 * The reads there are: `meta`, `missions`, one mission, its tree,
 * `attention` and `queues`, with an optional query of plain characters.
 * Anything else is a mistake in repo-pulse and is never sent.
 */
const READ_PATH =
  /^\/(?:meta|attention|queues|missions(?:\/[A-Za-z0-9_-]{1,64}(?:\/tree)?)?)(?:\?[\w.,:%=&+-]{0,500})?$/;

/** A read token is printable ASCII with no spaces. Anything else is never put in a header. */
const TOKEN = /^[\x21-\x7E]{1,512}$/;

/** An entity tag that is safe to send back as it came. */
const ETAG = /^(W\/)?"[\x21\x23-\x7E]{0,200}"$/;

/** The answers more than these are not remembered, oldest first. */
const REMEMBERED_MAX = 200;

/**
 * What came of one read. It never holds an error's message or cause: those
 * can quote the token or the answer. Only the kind of failure is kept.
 *
 * - `ok`: the answer, parsed as JSON; `changed` is false when it is the same as last time
 * - `too-soon`: asked again before the contract allows; use what you have
 * - `unreachable`: nothing answered in time at the address (Conductor is not running)
 * - `no-api`: Conductor has no status API (`meta` is not found)
 * - `not-found`: there is no such mission
 * - `rejected`: the token was missing or not accepted
 * - `unexpected`: an answer that is not one of Conductor's
 */
export type ReadResult =
  | { kind: 'ok'; body: unknown; changed: boolean }
  | { kind: 'rejected'; tokenSent: boolean }
  | { kind: 'too-soon' | 'unreachable' | 'no-api' | 'not-found' | 'unexpected' };

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export interface ConductorClientOptions {
  /** Conductor's origin on this machine, as the configuration has it. */
  url: string;
  /** The read token, or null when there is none. Asked for before each read. */
  token: () => Promise<Secret | null>;
  fetch?: Fetch;
  now?: () => Date;
  /** How long one read may take. Tests make it short. */
  timeoutMs?: number;
}

export interface ConductorClient {
  /** Reads one of the status API's addresses, such as `/meta` or `/missions/m-1/tree`. */
  read: (path: string) => Promise<ReadResult>;
}

/**
 * The last answer to one read: to tell whether the next one changed, and to
 * give it again on a `304`. Only a digest of its text is kept, and its body
 * only when a tag can bring it back, so up to {@link REMEMBERED_MAX} answers
 * of up to {@link BODY_MAX} each are not all held in memory.
 */
type Answer =
  { etag: string; digest: string; body: unknown } | { etag: null; digest: string; body?: never };

/** A digest of an answer's text, to tell whether it changed without keeping it. */
function digestOf(text: string): string {
  return createHash('sha256').update(text).digest('base64');
}

/** A map that forgets its oldest entries past {@link REMEMBERED_MAX}. */
function keep<V>(map: Map<string, V>, key: string, value: V): void {
  map.delete(key);
  map.set(key, value);
  for (const oldest of map.keys()) {
    if (map.size <= REMEMBERED_MAX) break;
    map.delete(oldest);
  }
}

/**
 * What a `404` means: on `meta`, a Conductor without the status API; on one
 * mission or its tree, no such mission; on a list, an answer that is not
 * one of Conductor's.
 */
function notFound(address: string): 'no-api' | 'not-found' | 'unexpected' {
  if (address === '/meta') return 'no-api';
  return address.startsWith('/missions/') ? 'not-found' : 'unexpected';
}

/** Network failures: the connection was refused, reset or timed out, or the name was not found. */
const NETWORK_CODE = /^(?:E[A-Z]+|UND_ERR_[A-Z_]+)$/;

/** Whether a failed request means nothing answered, as opposed to an answer that broke a rule (a redirect). */
function unreachable(error: unknown): boolean {
  if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
    return true;
  }
  const cause: unknown = error instanceof Error ? error.cause : undefined;
  const code: unknown =
    typeof cause === 'object' && cause !== null && 'code' in cause ? cause.code : undefined;
  return typeof code === 'string' && NETWORK_CODE.test(code);
}

/**
 * The answer's text, read from the stream and given up past
 * {@link BODY_MAX}, whatever its length header says: null when it is longer.
 */
async function readText(response: Response): Promise<string | null> {
  const reader: ReadableStreamDefaultReader<Uint8Array> | undefined = response.body?.getReader();
  if (reader === undefined) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > BODY_MAX) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.byteLength;
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

/**
 * Reads Conductor's status API, and nothing else: every request is a `GET`
 * to the configured address on this machine, which is the only place the
 * read token is ever sent. It follows no redirect (one could carry the
 * token elsewhere), gives up after {@link READ_TIMEOUT_MS}, reads at most
 * {@link BODY_MAX} of an answer, and asks for each read no more often than
 * the contract allows. An unchanged answer costs almost nothing: the entity
 * tag of the last one is sent back, and a `304` gives the remembered answer.
 */
export function createConductorClient({
  url,
  token,
  fetch: fetcher = fetch,
  now = () => new Date(),
  timeoutMs = READ_TIMEOUT_MS,
}: ConductorClientOptions): ConductorClient {
  if (loopbackOrigin(url) !== url) throw new Error('Conductor is read only on this machine.');
  /** When each address was last asked for, without its query: the contract's limits are per address. */
  const askedAt = new Map<string, number>();
  /** The last answer to each read, query included. */
  const answers = new Map<string, Answer>();

  const read = async (path: string): Promise<ReadResult> => {
    if (!READ_PATH.test(path)) throw new Error("Not a read of Conductor's status API.");
    const address = path.split('?')[0] ?? path;
    const at = now().getTime();
    const last = askedAt.get(address);
    const every = QUICK_PATHS.has(address) ? QUICK_MS : SLOW_MS;
    // A clock that went back never blocks a read for long.
    if (last !== undefined && at >= last && at - last < every) return { kind: 'too-soon' };
    keep(askedAt, address, at);

    // A token that cannot be read is no token: the read goes ahead without one.
    const secret = await token().catch(() => null);
    const revealed = secret?.reveal() ?? null;
    const bearer = revealed !== null && TOKEN.test(revealed) ? revealed : null;
    const before = answers.get(path) ?? null;
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (bearer !== null) headers['Authorization'] = `Bearer ${bearer}`;
    if (before?.etag != null) headers['If-None-Match'] = before.etag;

    let status: number;
    let etag: string | null;
    let text: string | null = '';
    try {
      const response = await fetcher(`${url}${STATUS_BASE}${path}`, {
        method: 'GET',
        headers,
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
      ({ status } = response);
      etag = response.headers.get('etag');
      if (status === 200) text = await readText(response);
      else await response.body?.cancel();
    } catch (error) {
      return { kind: unreachable(error) ? 'unreachable' : 'unexpected' };
    }

    if (status === 304) {
      return before?.etag == null
        ? { kind: 'unexpected' }
        : { kind: 'ok', body: before.body, changed: false };
    }
    if (status === 401 || status === 403) return { kind: 'rejected', tokenSent: bearer !== null };
    if (status === 404) return { kind: notFound(address) };
    // Conductor says it was asked too often: that is the same as asking too soon.
    if (status === 429) return { kind: 'too-soon' };
    if (status !== 200 || text === null) return { kind: 'unexpected' };

    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return { kind: 'unexpected' };
    }
    const digest = digestOf(text);
    keep(
      answers,
      path,
      etag !== null && ETAG.test(etag) ? { etag, digest, body } : { etag: null, digest },
    );
    return { kind: 'ok', body, changed: before?.digest !== digest };
  };

  return { read };
}
