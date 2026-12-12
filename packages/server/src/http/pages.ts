import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import type { Context, Hono } from 'hono';

/** What each kind of file is served as. A kind that is not listed is not served. */
const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

/** Shown when the page has not been built, so an empty folder is not mistaken for a broken server. */
export const NOT_BUILT =
  'repo-pulse is running, but its page has not been built. Run "pnpm build" in the repository.';

/**
 * The file a request path names inside the folder, or null when the path
 * leaves the folder or is not a plain path. The check is on the resolved
 * path, so no spelling of ".." gets through.
 */
export function fileFor(root: string, requestPath: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(requestPath);
  } catch {
    return null;
  }
  if (decoded.includes('\0') || decoded.includes('\\')) return null;
  const base = path.resolve(root);
  const file = path.resolve(base, `.${path.posix.normalize(`/${decoded}`)}`);
  return file.startsWith(base + path.sep) ? file : null;
}

/**
 * Serves the built page. A request for a file gets that file; any other
 * address gets the page itself, which then shows the right view. Routes
 * under `/api/` are never answered here.
 */
export function addPageRoutes(app: Hono, webDir: string | null): void {
  const send = async (c: Context, file: string, cache: string): Promise<Response | null> => {
    const type = TYPES[path.extname(file).toLowerCase()];
    if (type === undefined) return null;
    try {
      if (!(await stat(file)).isFile()) return null;
      const body = await readFile(file);
      return c.body(body, 200, { 'Content-Type': type, 'Cache-Control': cache });
    } catch {
      return null;
    }
  };

  app.get('*', async (c, next) => {
    if (c.req.path.startsWith('/api/')) return next();
    if (webDir === null) return c.text(NOT_BUILT, 503);

    const file = fileFor(webDir, c.req.path);
    // A repository's own view has its name in the address, and a name may end like a file: `next.js`.
    const named = c.req.path.startsWith('/repos/');
    if (file !== null && path.extname(file) !== '' && !named) {
      // Built files carry a hash of their contents in their name, so they never change.
      const hashed = c.req.path.startsWith('/assets/');
      const found = await send(
        c,
        file,
        hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
      );
      return found ?? next();
    }
    // Any other address is a view of the page.
    const page = await send(c, path.join(webDir, 'index.html'), 'no-cache');
    return page ?? c.text(NOT_BUILT, 503);
  });
}
