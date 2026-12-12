import type { Preflight, PullList, RepoDetail, RepoList } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { clone, daysAgo, finding, pr } from '../data/data.test-support.js';
import { saveClone } from '../git/clone-store.js';
import { saveWork } from '../github/work-store.js';
import { saveCheck, writeStatus } from '../preflight/store.js';
import { appWithData, UNPUSHED } from './data.test-support.js';

describe('GET /api/v1/repos', () => {
  it('lists the repositories with their health, the most urgent first', async () => {
    const response = await appWithData().get('/api/v1/repos');
    expect(response.status).toBe(200);
    const { repos } = (await response.json()) as RepoList;
    expect(repos.map((row) => [row.id, row.needs, row.health.score])).toEqual([
      ['tidewater/harbor-web', 1, 90],
      ['rowan-vale/atlas-cli', 1, 90],
    ]);
  });
});

describe('GET /api/v1/repos/:id', () => {
  it('answers with one repository, whatever the case of its name', async () => {
    const response = await appWithData().get('/api/v1/repos/Rowan-Vale/Atlas-CLI');
    expect(response.status).toBe(200);
    const detail = (await response.json()) as RepoDetail;
    expect(detail.row.id).toBe('rowan-vale/atlas-cli');
    expect(detail.needs.map((need) => need.id)).toEqual([UNPUSHED]);
    expect(detail.clones).toHaveLength(1);
  });

  it('finds a local-only clone by its folder, keeping the case of the path', async () => {
    const { db, get } = appWithData();
    saveClone(
      db,
      clone({ repoId: null, path: 'C:\\Code\\Scratch', name: 'Scratch', hasRemote: false }),
    );
    const response = await get(`/api/v1/repos/${encodeURIComponent('local:C:\\Code\\Scratch')}`);
    expect(response.status).toBe(200);
    expect(((await response.json()) as RepoDetail).row).toMatchObject({
      relation: 'local',
      name: 'Scratch',
    });
    expect(
      (await get(`/api/v1/repos/${encodeURIComponent('local:c:\\code\\scratch')}`)).status,
    ).toBe(404);
  });

  it('answers 404 for a repository the cache does not know', async () => {
    const response = await appWithData().get('/api/v1/repos/no/such');
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'not_found' });
  });
});

describe('GET /api/v1/preflight', () => {
  it('says that preflight was not looked for before the first pass', async () => {
    const response = await appWithData().get('/api/v1/preflight');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ state: 'unknown', version: null, clones: [] });
  });

  it('gives what preflight found, clone by clone, and the repository page carries its share', async () => {
    const { db, get } = appWithData();
    writeStatus(db, { state: 'ready', version: '0.3.0' }, new Date());
    saveCheck(db, {
      clone: 'C:\\code\\atlas-cli',
      stateKey: 'a'.repeat(64),
      checkedAt: daysAgo(0),
      ok: true,
      findings: [finding()],
    });
    const preflight = (await (await get('/api/v1/preflight')).json()) as Preflight;
    expect(preflight).toMatchObject({ state: 'ready', version: '0.3.0' });
    expect(preflight.clones.map((entry) => [entry.repo, entry.findings.length])).toEqual([
      ['rowan-vale/atlas-cli', 1],
    ]);
    // What was found holds no line of the file: only where it is and what kind it is.
    expect(Object.keys(preflight.clones[0]?.findings[0] ?? {}).sort()).toEqual([
      'fix',
      'line',
      'message',
      'name',
      'path',
      'rule',
      'secret',
      'severity',
    ]);
    const detail = (await (await get('/api/v1/repos/rowan-vale/atlas-cli')).json()) as RepoDetail;
    expect(detail.preflight.clones).toHaveLength(1);
    expect(detail.needs[0]?.kind).toBe('secret');
    expect(detail.row.health.reasons[0]?.signal).toBe('secret');
  });
});

describe('GET /api/v1/pulls', () => {
  it('lists the open pull requests in short, the most recently updated first', async () => {
    const { db, get } = appWithData();
    saveWork(db, [
      {
        kind: 'pr',
        item: pr(
          { id: 'PR_2', number: 77, title: 'Cache the tide tables', updatedAt: daysAgo(0.5) },
          { mine: false, reviewRequested: true },
        ),
      },
      { kind: 'pr', item: pr({ id: 'PR_3', state: 'MERGED', mergedAt: daysAgo(2) }) },
    ]);
    const response = await get('/api/v1/pulls');
    expect(response.status).toBe(200);
    const { pulls } = (await response.json()) as PullList;
    expect(pulls.map((pull) => [pull.id, pull.mine])).toEqual([
      ['PR_2', false],
      ['PR_1', true],
    ]);
    expect(Object.keys(pulls[0] ?? {}).sort()).toEqual([
      'author',
      'id',
      'isDraft',
      'mine',
      'number',
      'repo',
      'title',
      'url',
    ]);
    expect(pulls[0]).toMatchObject({
      number: 77,
      title: 'Cache the tide tables',
      author: 'imani-o',
    });
  });
});
