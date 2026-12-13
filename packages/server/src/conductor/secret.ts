import { Secret } from '../github/token.js';
import { readSecret, type CredentialSource, type SecretFrom } from '../telegram/credentials.js';

/** The environment variable that holds Conductor's read token. */
export const CONDUCTOR_TOKEN_VARIABLE = 'REPO_PULSE_CONDUCTOR_TOKEN';

/** Its account in the credential store of the operating system, under the service `repo-pulse`. */
export const STORE_CONDUCTOR_TOKEN = 'conductor-token';

/** How long a missing token is taken as missing before both places are looked at again. */
export const MISSING_RECHECK_MS = 10 * 60 * 1000;

/**
 * A read token is printable ASCII with no spaces, as a header value must be.
 * Anything else is treated as no token: putting it in a header would make
 * the request fail with a message that quotes it.
 */
const TOKEN = /^[\x21-\x7E]{1,512}$/;

/** Conductor's read token and where it was found. Held in memory only. */
export interface ConductorToken {
  token: Secret;
  /** The environment or the credential store; `demo` for the one the demo makes for its stand-in. */
  from: SecretFrom | 'demo';
}

/**
 * Conductor's read token: from `REPO_PULSE_CONDUCTOR_TOKEN`, else from the
 * credential store. It is never read from the configuration file and never
 * written anywhere; it is wrapped at once so that it cannot be printed by
 * mistake. Null when it is in neither place or is not a usable token.
 */
export async function readConductorToken(source: CredentialSource): Promise<ConductorToken | null> {
  const found = await readSecret(source, CONDUCTOR_TOKEN_VARIABLE, STORE_CONDUCTOR_TOKEN);
  if (found === null || !TOKEN.test(found.value)) return null;
  return { token: new Secret(found.value), from: found.from };
}

export interface TokenReader {
  /** The token, read once and then kept; while there is none, looked for again every 10 minutes. */
  read: () => Promise<ConductorToken | null>;
  /** Drops what was read, so the next `read` looks again, as after Conductor refused the token. */
  forget: () => void;
}

/**
 * Keeps the token once found, so the credential store, which costs a
 * program run, is asked once per run. While there is none, it is looked for
 * again at most every {@link MISSING_RECHECK_MS}, so a token the user adds
 * later is picked up without a restart.
 */
export function conductorTokenReader(
  source: CredentialSource,
  now: () => Date = () => new Date(),
): TokenReader {
  let found: ConductorToken | null = null;
  let missingSince: number | null = null;
  return {
    read: async () => {
      if (found !== null) return found;
      const at = now().getTime();
      if (missingSince !== null && at >= missingSince && at - missingSince < MISSING_RECHECK_MS) {
        return null;
      }
      found = await readConductorToken(source);
      missingSince = found === null ? at : null;
      return found;
    },
    forget: () => {
      found = null;
      missingSince = null;
    },
  };
}
