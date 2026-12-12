import { describe, expect, it } from 'vitest';
import { GitHubClient, GitHubError } from './client.js';
import { GitHubSession } from './session.js';
import { Secret, type ResolvedToken } from './token.js';

const token = (source: ResolvedToken['source'] = 'gh'): ResolvedToken => ({
  token: new Secret('synthetic-value-for-tests'),
  source,
});

describe('GitHubSession', () => {
  it('looks the token up once and reuses the client', async () => {
    let lookups = 0;
    const session = new GitHubSession(() => {
      lookups++;
      return Promise.resolve(token());
    });
    expect(session.source()).toBeNull();
    const first = await session.use((github) => Promise.resolve(github));
    const second = await session.use((github) => Promise.resolve(github));
    expect(first).toBe(second);
    expect(lookups).toBe(1);
    expect(session.source()).toBe('gh');
  });

  it('fails as "unauthorized" when there is no token, and looks again next time', async () => {
    const answers: (ResolvedToken | null)[] = [null, token('environment')];
    const session = new GitHubSession(() => Promise.resolve(answers.shift() ?? null));
    await expect(session.use(() => Promise.resolve(1))).rejects.toMatchObject({
      failure: 'unauthorized',
      message: 'Not signed in to GitHub. Run "gh auth login".',
    });
    expect(await session.use(() => Promise.resolve(1))).toBe(1);
    expect(session.source()).toBe('environment');
  });

  it('drops a token GitHub rejected, and keeps one after any other failure', async () => {
    let lookups = 0;
    const session = new GitHubSession(() => {
      lookups++;
      return Promise.resolve(token());
    });
    const failing = (failure: 'server' | 'unauthorized') =>
      session.use(() => Promise.reject(new GitHubError(failure, 'failed')));

    await expect(failing('server')).rejects.toMatchObject({ failure: 'server' });
    await expect(session.use(() => Promise.reject(new Error('other')))).rejects.toThrow('other');
    expect(lookups).toBe(1);

    await expect(failing('unauthorized')).rejects.toMatchObject({ failure: 'unauthorized' });
    expect(session.source()).toBeNull();
    await session.use(() => Promise.resolve(1));
    expect(lookups).toBe(2);
  });

  it('reports the rate-limit budgets of its client', async () => {
    const reset = new Date('2026-03-09T11:00:00.000Z');
    const fake = (() =>
      Promise.resolve(
        Response.json(
          {},
          {
            headers: {
              'x-ratelimit-limit': '5000',
              'x-ratelimit-remaining': '4321',
              'x-ratelimit-reset': String(reset.getTime() / 1000),
              'x-ratelimit-resource': 'core',
            },
          },
        ),
      )) as unknown as typeof fetch;
    const session = new GitHubSession(
      () => Promise.resolve(token()),
      (secret) => new GitHubClient({ token: secret, fetch: fake }),
    );
    expect(session.budgets()).toEqual([]);
    await session.use((github) => github.rest('/user'));
    expect(session.budgets()).toEqual([
      { resource: 'core', limit: 5000, remaining: 4321, resetAt: reset.toISOString() },
    ]);
  });
});
