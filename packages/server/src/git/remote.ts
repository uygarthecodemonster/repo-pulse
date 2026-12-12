/** Where a remote points: a repository on a host. Never the address itself. */
export interface RemoteRepo {
  host: string;
  owner: string;
  name: string;
}

/**
 * Reads the host, owner and name out of a remote address, or returns null
 * when it is not an address of that shape (a local path, for example).
 *
 * The address itself is never kept or returned: an HTTPS remote can carry a
 * user name and a token (`https://user:token@host/...`), and those must not
 * reach the database, the logs or the page.
 *
 * Understood forms, with or without a trailing `.git` or slash:
 * - `https://host/owner/name`, also with `http`, `git` and credentials
 * - `ssh://git@host/owner/name`, also with a port
 * - `git@host:owner/name`, the short SSH form
 */
export function parseRemoteUrl(address: string): RemoteRepo | null {
  const text = address.trim();
  const scp = /^(?:[^@/\s]+@)?([^:/\s]+):(?!\/)(.+)$/.exec(text);
  if (scp && !/^[a-z][a-z0-9+.-]*:\/\//i.test(text) && !/^[a-z]:[\\/]/i.test(text)) {
    return fromPath(scp[1] ?? '', scp[2] ?? '');
  }

  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (!['https:', 'http:', 'ssh:', 'git:'].includes(url.protocol)) return null;
  return fromPath(url.hostname, url.pathname);
}

function fromPath(host: string, path: string): RemoteRepo | null {
  const parts = path
    .replace(/\.git\/?$/i, '')
    .split('/')
    .filter(Boolean);
  const name = parts.pop();
  const owner = parts.pop();
  if (!host || !owner || !name || parts.length > 0) return null;
  return { host: host.toLowerCase(), owner, name };
}

/** The hosts that mean GitHub: the site, and its SSH endpoint on port 443. */
const GITHUB_HOSTS = new Set(['github.com', 'www.github.com', 'ssh.github.com']);

/**
 * The id of the GitHub repository a remote points at, as lower-cased
 * `owner/name`, or null when the remote is somewhere else. GitHub treats
 * owner and name without regard to case, so the id is lower-cased to match.
 */
export function gitHubRepoId(remote: RemoteRepo | null): string | null {
  if (remote === null || !GITHUB_HOSTS.has(remote.host)) return null;
  return `${remote.owner}/${remote.name}`.toLowerCase();
}
