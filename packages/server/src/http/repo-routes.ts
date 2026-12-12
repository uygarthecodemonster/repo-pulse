import {
  API_BASE,
  type ApiError,
  type Preflight,
  type PullList,
  type RepoDetail,
  type RepoList,
} from '@repo-pulse/shared';
import type { Hono } from 'hono';
import { loadPreflight } from '../data/findings.js';
import { loadRepoDetail, loadRepoRows } from '../data/repos.js';
import { listPullRequests } from '../github/work-store.js';
import type { ResolvedSource } from './data.js';

/** The routes of the repositories table, of the page of one repository, of the list to jump from, and of what preflight found. */
export function addRepoRoutes(app: Hono, { db, now, timeZone }: ResolvedSource): void {
  app.get(`${API_BASE}/repos`, (c) =>
    c.json<RepoList>({ repos: loadRepoRows(db, now(), timeZone) }),
  );

  // Only what a list to jump from shows: the rest of a pull request is on its repository's page.
  app.get(`${API_BASE}/pulls`, (c) =>
    c.json<PullList>({
      pulls: listPullRequests(db, { state: 'open' }).map((pull) => ({
        id: pull.id,
        repo: pull.repo,
        number: pull.number,
        title: pull.title,
        url: pull.url,
        author: pull.author,
        isDraft: pull.isDraft,
        mine: pull.involvement.mine,
      })),
    }),
  );

  // Whether preflight is there, and what it found in every clone with uncommitted changes.
  app.get(`${API_BASE}/preflight`, (c) => c.json<Preflight>(loadPreflight(db)));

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
