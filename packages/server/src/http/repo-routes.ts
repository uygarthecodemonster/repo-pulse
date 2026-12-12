import { API_BASE, type ApiError, type RepoDetail, type RepoList } from '@repo-pulse/shared';
import type { Hono } from 'hono';
import { loadRepoDetail, loadRepoRows } from '../data/repos.js';
import type { ResolvedSource } from './data.js';

/** The routes of the repositories table and of the page of one repository. */
export function addRepoRoutes(app: Hono, { db, now, timeZone }: ResolvedSource): void {
  app.get(`${API_BASE}/repos`, (c) =>
    c.json<RepoList>({ repos: loadRepoRows(db, now(), timeZone) }),
  );

  // An id is `owner/name`, or `local:` and the folder of a clone that has no repository on GitHub.
  app.get(`${API_BASE}/repos/:id{.+}`, (c) => {
    const given = c.req.param('id');
    // GitHub's names ignore case; a folder's path may not.
    const id = given.startsWith('local:') ? given : given.toLowerCase();
    const detail = loadRepoDetail(db, id, now(), timeZone);
    return detail === null
      ? c.json<ApiError>({ error: 'not_found' }, 404)
      : c.json<RepoDetail>(detail);
  });
}
