import { describe, expect, it } from 'vitest';
import { GitHubClient, GitHubError, isQuery } from './client.js';
import { Secret } from './token.js';

const TOKEN = 'synthetic-value-for-tests';
const NOW = new Date('2026-03-09T10:00:00.000Z');
const RESET = new Date('2026-03-09T10:30:00.000Z');

interface Sent {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string | undefined;
}

function limits(remaining: number, resource = 'core'): Record<string, string> {
  return {
    'x-ratelimit-limit': '5000',
    'x-ratelimit-remaining': String(remaining),
    'x-ratelimit-reset': String(RESET.getTime() / 1000),
    'x-ratelimit-resource': resource,
  };
}

/** A client whose requests are answered from a list, in order, and recorded. */
function client(...responses: (Response | Error)[]) {
  const sent: Sent[] = [];
  let now = NOW;
  const fake = ((url: string, init: RequestInit) => {
    sent.push({
      url,
      method: init.method ?? 'GET',
      headers: init.headers as Record<string, string>,
      body: init.body as string | undefined,
    });
    const next = responses.shift() ?? new Error('no response prepared');
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next);
  }) as typeof fetch;
  const github = new GitHubClient({ token: new Secret(TOKEN), fetch: fake, now: () => now });
  return { github, sent, at: (date: Date) => (now = date) };
}

const json = (body: unknown, init: ResponseInit = {}) => Response.json(body, init);
const failure = async (promise: Promise<unknown>) => {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(GitHubError);
  return error as GitHubError;
};

describe('isQuery', () => {
  it('accepts queries, named or not', () => {
    expect(isQuery('query Repos { viewer { login } }')).toBe(true);
    expect(isQuery('  { viewer { login } }')).toBe(true);
    expect(isQuery('# mutation in a comment\nquery($n: Int!) { viewer { id } }')).toBe(true);
  });

  it('refuses anything that could change something', () => {
    for (const document of [
      'mutation { addStar(input: {starrableId: "x"}) { clientMutationId } }',
      'query A { viewer { id } } mutation B { x }',
      '# query\nmutation { x }',
      'subscription { x }',
      'fragment F on User { id }',
      '',
    ]) {
      expect(isQuery(document), document).toBe(false);
    }
  });
});

describe('GitHubClient.graphql', () => {
  it('sends a query with the token and returns the data', async () => {
    const { github, sent } = client(
      json({ data: { viewer: { login: 'rowan-vale' } } }, { headers: limits(4990, 'graphql') }),
    );
    const data = await github.graphql<{ viewer: { login: string } }>('query { viewer { login } }', {
      first: 10,
    });
    expect(data.viewer.login).toBe('rowan-vale');
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ url: 'https://api.github.com/graphql', method: 'POST' });
    expect(sent[0]?.headers['Authorization']).toBe(`Bearer ${TOKEN}`);
    expect(sent[0]?.headers['User-Agent']).toBe('repo-pulse');
    expect(JSON.parse(sent[0]?.body ?? '')).toEqual({
      query: 'query { viewer { login } }',
      variables: { first: 10 },
    });
    expect(github.budgets()).toEqual([
      { resource: 'graphql', limit: 5000, remaining: 4990, resetAt: RESET },
    ]);
  });

  it('never sends a mutation', async () => {
    const { github, sent } = client();
    const error = await failure(
      github.graphql('mutation { deleteRef(input: {refId: "x"}) { clientMutationId } }'),
    );
    expect(error.failure).toBe('read-only');
    expect(sent).toHaveLength(0);
  });

  it('reports an error in the answer without any data', async () => {
    const { github } = client(
      json({ errors: [{ type: 'NOT_FOUND', message: 'Could not resolve to a Repository.' }] }),
    );
    const error = await failure(github.graphql('query { x }'));
    expect(error.failure).toBe('graphql');
    expect(error.message).toContain('Could not resolve to a Repository.');
  });

  it('reports an answer with neither data nor errors', async () => {
    const { github } = client(json({}), json({ errors: [{}] }));
    expect((await failure(github.graphql('query { x }'))).message).toBe('GitHub returned no data.');
    expect((await failure(github.graphql('query { x }'))).message).toContain('unknown error');
  });

  it('treats a rate-limit error in the answer as a reason to wait', async () => {
    const { github, sent } = client(
      json(
        { errors: [{ type: 'RATE_LIMITED', message: 'API rate limit exceeded' }] },
        { headers: limits(0, 'graphql') },
      ),
    );
    const error = await failure(github.graphql('query { x }'));
    expect(error.failure).toBe('rate-limited');
    expect(error.retryAt).toEqual(RESET);
    await failure(github.graphql('query { x }'));
    expect(sent).toHaveLength(1);
  });
});

describe('GitHubClient.rest', () => {
  it('reads a resource and returns its ETag', async () => {
    const { github, sent } = client(
      json({ total_count: 2 }, { headers: { ...limits(4000), etag: 'W/"abc"' } }),
    );
    const result = await github.rest<{ total_count: number }>(
      '/repos/rowan-vale/atlas-cli/actions/runs?per_page=20',
    );
    expect(result).toEqual({ changed: true, data: { total_count: 2 }, etag: 'W/"abc"' });
    expect(sent[0]).toMatchObject({
      method: 'GET',
      url: 'https://api.github.com/repos/rowan-vale/atlas-cli/actions/runs?per_page=20',
    });
    expect(sent[0]?.headers['If-None-Match']).toBeUndefined();
  });

  it('sends the ETag back and reports "not changed" on 304', async () => {
    const { github, sent } = client(new Response(null, { status: 304, headers: limits(4000) }));
    expect(await github.rest('/repos/a/b/actions/runs', 'W/"abc"')).toEqual({ changed: false });
    expect(sent[0]?.headers['If-None-Match']).toBe('W/"abc"');
  });

  it('refuses a path that could point somewhere else', async () => {
    const { github, sent } = client();
    expect((await failure(github.rest('https://evil.example/x'))).failure).toBe('read-only');
    expect(sent).toHaveLength(0);
  });

  it('names each kind of failure', async () => {
    const { github } = client(
      json({ message: 'Bad credentials' }, { status: 401 }),
      json({ message: 'Not Found' }, { status: 404 }),
      json({ message: 'Resource not accessible' }, { status: 403, headers: limits(4000) }),
      json({ message: 'oops' }, { status: 502 }),
      new TypeError(`fetch failed for Bearer ${TOKEN}`),
    );
    const failures = [];
    for (let i = 0; i < 5; i++) failures.push(await failure(github.rest('/user/repos?secret=1')));
    expect(failures.map((error) => error.failure)).toEqual([
      'unauthorized',
      'not-found',
      'not-found',
      'server',
      'network',
    ]);
    expect(failures[1]?.message).toBe('GitHub has nothing readable at /user/repos.');
    for (const error of failures)
      expect(JSON.stringify([error.message, error.stack, error.cause])).not.toContain(TOKEN);
  });
});

describe('rate limits', () => {
  it('stops by itself when the budget is nearly used up, and resumes after the reset', async () => {
    const { github, sent, at } = client(
      json({}, { headers: limits(99) }),
      json({ ok: true }, { headers: limits(4999) }),
    );
    await github.rest('/user');
    expect(github.pausedUntil()).toEqual(RESET);

    const error = await failure(github.rest('/user'));
    expect(error.failure).toBe('rate-limited');
    expect(error.retryAt).toEqual(RESET);
    expect(sent).toHaveLength(1);

    at(new Date(RESET.getTime() + 1000));
    expect(github.pausedUntil()).toBeNull();
    expect(await github.rest('/user')).toMatchObject({ changed: true });
    expect(sent).toHaveLength(2);
  });

  it('waits as long as GitHub asks when told to slow down', async () => {
    const { github } = client(
      json({ message: 'secondary rate limit' }, { status: 403, headers: { 'retry-after': '90' } }),
    );
    const error = await failure(github.rest('/user'));
    expect(error.failure).toBe('rate-limited');
    expect(error.retryAt).toEqual(new Date(NOW.getTime() + 90_000));
    expect(github.pausedUntil()).toEqual(new Date(NOW.getTime() + 90_000));
  });

  it('waits for the reset when the allowance is used up', async () => {
    const { github } = client(
      json({ message: 'rate limit exceeded' }, { status: 403, headers: limits(0) }),
    );
    expect((await failure(github.rest('/user'))).retryAt).toEqual(RESET);
  });

  it('waits a minute when GitHub says to slow down without saying how long', async () => {
    const { github } = client(json({ message: 'slow down' }, { status: 429 }));
    expect((await failure(github.rest('/user'))).retryAt).toEqual(new Date(NOW.getTime() + 60_000));
  });

  it('keeps the longer of two waits', async () => {
    const { github, at } = client(json({}, { status: 429, headers: { 'retry-after': '3600' } }));
    await failure(github.rest('/user'));
    at(new Date(NOW.getTime() + 1000));
    expect(github.pausedUntil()).toEqual(new Date(NOW.getTime() + 3_600_000));
  });

  it('ignores responses that carry no rate-limit headers', async () => {
    const { github } = client(json({ ok: true }));
    await github.rest('/user');
    expect(github.budgets()).toEqual([]);
    expect(github.pausedUntil()).toBeNull();
  });
});
