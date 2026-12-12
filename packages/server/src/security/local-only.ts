import type { MiddlewareHandler } from 'hono';

/** The only address the server ever listens on. */
export const LOOPBACK = '127.0.0.1';

/** What a request says about where it is going and where it came from. */
export interface RequestOrigin {
  /** The `Host` header. */
  host: string | undefined;
  /** The `Origin` header. Browsers send it on every request that is not a plain same-origin GET. */
  origin: string | undefined;
  /** The `Sec-Fetch-Site` header, which a browser sets and a page cannot change. */
  fetchSite: string | undefined;
}

export type Refusal = 'host' | 'origin' | 'cross-site';

export interface LocalOnlyOptions {
  port: number;
  /** Extra origins to accept, for the web app's development server. Empty in normal use. */
  extraOrigins?: readonly string[];
}

/**
 * Decides whether a request really is the user's own browser or a local
 * program talking to this server, and says why not when it is not.
 *
 * Listening on the loopback address is not enough on its own. Any web page
 * can make the browser send requests to 127.0.0.1, and a hostile site can
 * point its own domain name at 127.0.0.1 so that those requests count as
 * same-origin for that site ("DNS rebinding"). Three checks close this:
 *
 * - `Host` must be this server's own address. A rebound domain shows up here.
 * - `Origin`, when present, must be this server's own origin.
 * - `Sec-Fetch-Site`, when present, must be `same-origin`, or `none` for an
 *   address typed by the user. `same-site` is refused too, because every
 *   other port on localhost counts as the same site.
 *
 * A local program such as the `rp` command sends neither `Origin` nor
 * `Sec-Fetch-Site`, and is accepted on its `Host` alone.
 */
export function checkOrigin(
  { host, origin, fetchSite }: RequestOrigin,
  { port, extraOrigins = [] }: LocalOnlyOptions,
): Refusal | null {
  const hosts = [`${LOOPBACK}:${port}`, `localhost:${port}`];
  if (host === undefined || !hosts.includes(host.toLowerCase())) return 'host';

  const origins = [...hosts.map((allowed) => `http://${allowed}`), ...extraOrigins];
  if (origin !== undefined && !origins.includes(origin.toLowerCase())) return 'origin';

  const fromExtraOrigin = origin !== undefined && extraOrigins.includes(origin.toLowerCase());
  if (fetchSite !== undefined && !fromExtraOrigin && !['same-origin', 'none'].includes(fetchSite)) {
    return 'cross-site';
  }
  return null;
}

/** Refuses every request that fails {@link checkOrigin}, before anything else looks at it. */
export function localOnly(options: LocalOnlyOptions): MiddlewareHandler {
  return async (c, next) => {
    const refusal = checkOrigin(
      {
        host: c.req.header('host'),
        origin: c.req.header('origin'),
        fetchSite: c.req.header('sec-fetch-site'),
      },
      options,
    );
    if (refusal !== null) return c.json({ error: 'forbidden', reason: refusal }, 403);
    await next();
    return undefined;
  };
}
