import { LOOPBACK_HOSTS } from '../config/schema.js';

/** The longest link from Coppicer that is looked at. Its addresses are short. */
const LINK_MAX = 2048;

/** The port a URL goes to, written or not. */
function portOf(url: URL): number {
  if (url.port !== '') return Number(url.port);
  return url.protocol === 'https:' ? 443 : 80;
}

/**
 * A link from Coppicer, as an address on the configured Coppicer, or null
 * when it is not one. Coppicer may give a path (`/missions/m-1`) or a full
 * address, and may name this machine differently than the configuration
 * does (`localhost` where the user wrote `127.0.0.1`), so the link is
 * resolved against `base` and accepted when it goes to this machine on the
 * configured port, over http or https, with no user name or password. It is
 * then rebuilt on `base`, so a page only ever links to the Coppicer the
 * user named, and to nothing a stranger could have slipped in. A link to
 * Coppicer's front page (an empty one, or only `#` or `?…`, comes out as
 * that) leads to no object, so it is not one either.
 */
export function resolveLink(raw: unknown, base: string): string | null {
  if (typeof raw !== 'string' || raw.length > LINK_MAX) return null;
  let configured: URL;
  let url: URL;
  try {
    configured = new URL(base);
    url = new URL(raw, configured);
  } catch {
    return null;
  }
  const ours =
    (url.protocol === 'http:' || url.protocol === 'https:') &&
    url.username === '' &&
    url.password === '' &&
    LOOPBACK_HOSTS.has(url.hostname) &&
    portOf(url) === portOf(configured) &&
    url.pathname !== '/';
  return ours ? `${configured.origin}${url.pathname}${url.search}${url.hash}` : null;
}

/**
 * The fixed addresses of Coppicer's pages (contract §5.3), for an object
 * that came without a usable link, and its front page, for what is
 * Coppicer's own and no object's: its budgets and its hold. The
 * configured address is Coppicer's origin, so its front page is the root.
 * The ids are checked before they get here, so they need no escaping.
 */
export const PAGES = {
  front: (): string => '/',
  attention: (id: string): string => `/attention/${id}`,
  mission: (id: string): string => `/missions/${id}`,
  agent: (mission: string, agent: string): string => `/missions/${mission}/agents/${agent}`,
  result: (mission: string): string => `/missions/${mission}/result`,
};

/** The link Coppicer gave when it is usable, else its fixed page for the object. Never null. */
export function linkOr(raw: unknown, base: string, page: string): string {
  return resolveLink(raw, base) ?? `${new URL(base).origin}${page}`;
}
