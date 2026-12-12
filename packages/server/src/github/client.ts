import type { Secret } from './token.js';

export type GitHubFailure =
  'unauthorized' | 'rate-limited' | 'not-found' | 'server' | 'network' | 'graphql' | 'read-only';

/** A request to GitHub that gave no result. The message never holds a header, a token or a body. */
export class GitHubError extends Error {
  override name = 'GitHubError';
  constructor(
    readonly failure: GitHubFailure,
    message: string,
    /** For `rate-limited`: when requests may be sent again. */
    readonly retryAt: Date | null = null,
  ) {
    super(message);
  }
}

/** How much of one of GitHub's hourly allowances is left. */
export interface Budget {
  /** `graphql` and `core` (REST) are counted apart. */
  resource: string;
  limit: number;
  remaining: number;
  resetAt: Date;
}

export type RestResult<T> =
  | { changed: true; data: T; etag: string | null }
  /** The ETag still matches: nothing changed, and the request cost nothing. */
  | { changed: false };

export interface GitHubClientOptions {
  token: Secret;
  fetch?: typeof fetch;
  now?: () => Date;
  /** Requests stop while fewer than this many remain, so the user's other tools are not starved. */
  reserve?: number;
  timeoutMs?: number;
}

const API = 'https://api.github.com';

/**
 * A client that can only read. There is no method that sends anything but a
 * GET or a GraphQL query, and a GraphQL document that is not a query is
 * refused before it is sent.
 *
 * It keeps count of the rate-limit budget from every response, stops by
 * itself before the budget runs out, and waits as long as GitHub asks when
 * it is told to slow down.
 */
export class GitHubClient {
  readonly #token: Secret;
  readonly #fetch: typeof fetch;
  readonly #now: () => Date;
  readonly #reserve: number;
  readonly #timeoutMs: number;
  readonly #budgets = new Map<string, Budget>();
  #pausedUntil: Date | null = null;

  constructor({
    token,
    fetch: fetcher = fetch,
    now = () => new Date(),
    reserve = 100,
    timeoutMs = 20_000,
  }: GitHubClientOptions) {
    this.#token = token;
    this.#fetch = fetcher;
    this.#now = now;
    this.#reserve = reserve;
    this.#timeoutMs = timeoutMs;
  }

  /** The latest known budget for each resource. */
  budgets(): Budget[] {
    return [...this.#budgets.values()];
  }

  /** When requests may be sent again, or null when nothing is holding them back. */
  pausedUntil(): Date | null {
    return this.#pausedUntil !== null && this.#pausedUntil > this.#now() ? this.#pausedUntil : null;
  }

  /** Runs a GraphQL query and returns its `data`. */
  async graphql<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
    if (!isQuery(query)) {
      throw new GitHubError(
        'read-only',
        'Refusing to send a GraphQL document that is not a query.',
      );
    }
    const response = await this.#send('/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables }),
    });
    const body = (await response.json()) as {
      data?: T;
      errors?: { type?: string; message?: string }[];
    };
    const first = body.errors?.[0];
    if (first !== undefined) {
      if (first.type === 'RATE_LIMITED') throw this.#limited(response);
      throw new GitHubError(
        'graphql',
        `GitHub could not answer the query: ${first.message ?? first.type ?? 'unknown error'}`,
      );
    }
    if (body.data === undefined) throw new GitHubError('graphql', 'GitHub returned no data.');
    return body.data;
  }

  /** Reads a REST resource. Pass the ETag from last time to pay nothing when it has not changed. */
  async rest<T>(path: string, etag: string | null = null): Promise<RestResult<T>> {
    if (!path.startsWith('/'))
      throw new GitHubError('read-only', 'A REST path must start with "/".');
    const response = await this.#send(path, {
      method: 'GET',
      headers: etag === null ? {} : { 'If-None-Match': etag },
    });
    if (response.status === 304) return { changed: false };
    return {
      changed: true,
      data: (await response.json()) as T,
      etag: response.headers.get('etag'),
    };
  }

  async #send(
    path: string,
    init: { method: 'GET' | 'POST'; headers: Record<string, string>; body?: string },
  ): Promise<Response> {
    const paused = this.pausedUntil();
    if (paused !== null) {
      throw new GitHubError('rate-limited', 'Waiting for the GitHub rate limit to reset.', paused);
    }

    let response: Response;
    try {
      response = await this.#fetch(`${API}${path}`, {
        ...init,
        headers: {
          ...init.headers,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': 'repo-pulse',
          Authorization: `Bearer ${this.#token.reveal()}`,
        },
        redirect: 'error',
        signal: AbortSignal.timeout(this.#timeoutMs),
      });
    } catch {
      // The cause is dropped on purpose: it can describe the request, headers included.
      throw new GitHubError('network', 'Could not reach GitHub.');
    }

    this.#recordBudget(response);
    if (response.ok || response.status === 304) return response;
    if (response.status === 401) {
      throw new GitHubError(
        'unauthorized',
        'GitHub did not accept the token. Run "gh auth login".',
      );
    }
    if (response.status === 429 || (response.status === 403 && this.#isLimit(response))) {
      throw this.#limited(response);
    }
    if (response.status === 404 || response.status === 403) {
      throw new GitHubError(
        'not-found',
        `GitHub has nothing readable at ${path.split('?')[0] ?? path}.`,
      );
    }
    throw new GitHubError('server', `GitHub answered with status ${response.status}.`);
  }

  #recordBudget(response: Response): void {
    const number = (name: string) => Number(response.headers.get(name) ?? Number.NaN);
    const [limit, remaining, reset] = [
      number('x-ratelimit-limit'),
      number('x-ratelimit-remaining'),
      number('x-ratelimit-reset'),
    ];
    if (![limit, remaining, reset].every(Number.isFinite)) return;

    const resource = response.headers.get('x-ratelimit-resource') ?? 'core';
    const resetAt = new Date(reset * 1000);
    this.#budgets.set(resource, { resource, limit, remaining, resetAt });
    if (remaining < this.#reserve) this.#pause(resetAt);
  }

  #isLimit(response: Response): boolean {
    return (
      response.headers.has('retry-after') || response.headers.get('x-ratelimit-remaining') === '0'
    );
  }

  /** Builds the error for "slow down", and holds further requests for as long as GitHub asked. */
  #limited(response: Response): GitHubError {
    const retryAfter = Number(response.headers.get('retry-after') ?? Number.NaN);
    const reset = Number(response.headers.get('x-ratelimit-reset') ?? Number.NaN);
    const until = Number.isFinite(retryAfter)
      ? new Date(this.#now().getTime() + retryAfter * 1000)
      : Number.isFinite(reset)
        ? new Date(reset * 1000)
        : new Date(this.#now().getTime() + 60_000);
    this.#pause(until);
    return new GitHubError('rate-limited', 'GitHub asked repo-pulse to slow down.', until);
  }

  #pause(until: Date): void {
    if (this.#pausedUntil === null || until > this.#pausedUntil) this.#pausedUntil = until;
  }
}

/**
 * True when a GraphQL document holds queries and nothing else. Comments are
 * removed first, so a commented-out mutation is not counted and a mutation
 * hidden behind a comment marker is.
 */
export function isQuery(document: string): boolean {
  const code = document.replace(/#[^\n\r]*/g, '').trim();
  if (!/^(query\b|\{)/.test(code)) return false;
  return !/\b(mutation|subscription)\b/.test(code);
}
