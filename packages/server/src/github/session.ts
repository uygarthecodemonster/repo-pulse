import type { RateBudget } from '@repo-pulse/shared';
import { GitHubClient, GitHubError } from './client.js';
import type { ResolvedToken, Secret, TokenSource } from './token.js';

/**
 * Holds the one GitHub client of a running server. The token is looked up
 * the first time it is needed and kept in memory; when GitHub rejects it,
 * it is dropped and looked up again, which is how signing in with
 * `gh auth login` takes effect without a restart.
 */
export class GitHubSession {
  readonly #resolve: () => Promise<ResolvedToken | null>;
  readonly #create: (token: Secret) => GitHubClient;
  #client: GitHubClient | null = null;
  #source: TokenSource | null = null;

  constructor(
    resolve: () => Promise<ResolvedToken | null>,
    create: (token: Secret) => GitHubClient = (token) => new GitHubClient({ token }),
  ) {
    this.#resolve = resolve;
    this.#create = create;
  }

  /** Runs work that needs GitHub. Fails with `unauthorized` when there is no token. */
  async use<T>(work: (github: GitHubClient) => Promise<T>): Promise<T> {
    if (this.#client === null) {
      const resolved = await this.#resolve();
      if (resolved === null) {
        throw new GitHubError('unauthorized', 'Not signed in to GitHub. Run "gh auth login".');
      }
      this.#client = this.#create(resolved.token);
      this.#source = resolved.source;
    }
    try {
      return await work(this.#client);
    } catch (error) {
      if (error instanceof GitHubError && error.failure === 'unauthorized') {
        this.#client = null;
        this.#source = null;
      }
      throw error;
    }
  }

  /** Where the token in use came from, or null when there is none. Safe to show. */
  source(): TokenSource | null {
    return this.#source;
  }

  budgets(): RateBudget[] {
    return (this.#client?.budgets() ?? []).map((budget) => ({
      resource: budget.resource,
      limit: budget.limit,
      remaining: budget.remaining,
      resetAt: budget.resetAt.toISOString(),
    }));
  }
}
