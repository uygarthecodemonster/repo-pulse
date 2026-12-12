import { execFile } from 'node:child_process';
import { inspect } from 'node:util';

/**
 * The GitHub token, held so that it cannot leak by accident. Printing it,
 * logging it, putting it in a template or turning it into JSON gives
 * `[redacted]`. The only way to the real value is {@link Secret.reveal},
 * which is called in one place: where the Authorization header is built.
 */
export class Secret {
  readonly #value: string;

  constructor(value: string) {
    this.#value = value;
  }

  reveal(): string {
    return this.#value;
  }

  toString(): string {
    return '[redacted]';
  }

  toJSON(): string {
    return '[redacted]';
  }

  [inspect.custom](): string {
    return '[redacted]';
  }
}

export type TokenSource = 'gh' | 'environment';

export interface ResolvedToken {
  token: Secret;
  /** Where it came from, which is safe to show. */
  source: TokenSource;
}

export interface TokenEnvironment {
  env: Readonly<Record<string, string | undefined>>;
  /** Runs `gh auth token` and returns what it printed, or null when gh is missing, signed out or slow. */
  runGh?: () => Promise<string | null>;
}

/**
 * Finds the token for this run: first from the GitHub CLI, then from the
 * `GITHUB_TOKEN` environment variable. It is read again on every start and
 * kept only in memory. Returns null when there is none, which the interface
 * shows as "not signed in" with how to fix it.
 */
export async function resolveToken({
  env,
  runGh = ghAuthToken,
}: TokenEnvironment): Promise<ResolvedToken | null> {
  const fromGh = clean(await runGh());
  if (fromGh !== null) return { token: new Secret(fromGh), source: 'gh' };

  const fromEnv = clean(env['GITHUB_TOKEN']);
  if (fromEnv !== null) return { token: new Secret(fromEnv), source: 'environment' };

  return null;
}

/** A token is one line with no spaces. Anything else is treated as no token. */
function clean(value: string | null | undefined): string | null {
  const text = value?.trim() ?? '';
  return text !== '' && !/\s/.test(text) ? text : null;
}

/** Asks the GitHub CLI for its token. Any failure is "no token": the reason could quote the token. */
function ghAuthToken(): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(
      'gh',
      ['auth', 'token', '--hostname', 'github.com'],
      { timeout: 5000, windowsHide: true, encoding: 'utf8' },
      (error, stdout) => {
        resolve(error === null ? stdout : null);
      },
    );
  });
}
