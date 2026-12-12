import { GitHubClient } from './client.js';
import { Secret } from './token.js';

export interface GraphqlCall {
  query: string;
  variables: Record<string, unknown>;
}

/**
 * A GitHub client for tests that never touches the network. Each GraphQL
 * request is passed to `answer`, which returns the `data` to send back, or
 * throws to make the request fail the way GitHub's own errors do.
 */
export function fakeGitHub(answer: (call: GraphqlCall) => unknown) {
  const calls: GraphqlCall[] = [];
  const fake = ((_url: string, init: RequestInit) => {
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
  };
}

/** Thrown by an `answer` function to make GitHub say it cannot find what was asked for. */
export class NotFound extends Error {}
