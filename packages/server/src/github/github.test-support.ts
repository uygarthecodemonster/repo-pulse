import { GitHubClient } from './client.js';
import { Secret } from './token.js';

export interface GraphqlCall {
  query: string;
  variables: Record<string, unknown>;
}

export interface RestCall {
  /** The path with its query string, such as `/repos/a/b/actions/runs?per_page=30`. */
  path: string;
  /** The ETag the request carried, or null. */
  etag: string | null;
}

/**
 * A GitHub client for tests that never touches the network. Each GraphQL
 * request is passed to `answer`, which returns the `data` to send back, or
 * throws to make the request fail the way GitHub's own errors do. Each REST
 * request is passed to `rest`, which returns the whole response.
 */
export function fakeGitHub(
  answer: (call: GraphqlCall) => unknown,
  rest: (call: RestCall) => Response = () => new Response(null, { status: 404 }),
) {
  const calls: GraphqlCall[] = [];
  const restCalls: RestCall[] = [];
  const fake = ((url: string, init: RequestInit) => {
    if (init.method === 'GET') {
      const headers = init.headers as Record<string, string>;
      const call = {
        path: url.replace('https://api.github.com', ''),
        etag: headers['If-None-Match'] ?? null,
      };
      restCalls.push(call);
      return Promise.resolve(rest(call));
    }
    const call = JSON.parse(init.body as string) as GraphqlCall;
    calls.push(call);
    try {
      return Promise.resolve(Response.json({ data: answer(call) }));
    } catch (error) {
      if (error instanceof NotFound) {
        return Promise.resolve(
          Response.json({
            data: null,
            errors: [{ type: 'NOT_FOUND', message: 'Could not resolve.' }],
          }),
        );
      }
      return Promise.resolve(Response.json({ message: 'Server error' }, { status: 502 }));
    }
  }) as typeof fetch;
  return {
    github: new GitHubClient({ token: new Secret('synthetic-value-for-tests'), fetch: fake }),
    calls,
    restCalls,
  };
}

/** Thrown by an `answer` function to make GitHub say it cannot find what was asked for. */
export class NotFound extends Error {}
