import { describe, expect, it } from 'vitest';
import { isQuery } from './client.js';
import { mapRepo, ONE_REPO_QUERY, ORG_REPOS_QUERY, VIEWER_REPOS_QUERY } from './repos-query.js';
import { repoNode } from './repos.test-support.js';

const NOW = new Date('2026-03-09T10:00:00.000Z');

describe('the repository queries', () => {
  it('are queries, so the client will send them', () => {
    for (const query of [VIEWER_REPOS_QUERY, ORG_REPOS_QUERY, ONE_REPO_QUERY]) {
      expect(isQuery(query)).toBe(true);
    }
  });
});

describe('mapRepo', () => {
  it('maps a public repository the user owns', () => {
    expect(mapRepo(repoNode(), 'rowan-vale', NOW)).toEqual({
      id: 'rowan-vale/atlas-cli',
      owner: 'rowan-vale',
      name: 'atlas-cli',
      url: 'https://github.com/rowan-vale/atlas-cli',
      description: 'A command-line atlas',
      visibility: 'public',
      relation: 'owner',
      isFork: false,
      upstream: null,
      isArchived: false,
      defaultBranch: 'main',
      language: 'Rust',
      stars: 412,
      forks: 31,
      openPullRequests: 3,
      openIssues: 12,
      pushedAt: '2026-03-08T18:30:00.000Z',
      syncedAt: '2026-03-09T10:00:00.000Z',
    });
  });

  it('lower-cases the id and keeps the case of the names', () => {
    const repo = mapRepo(
      repoNode({
        nameWithOwner: 'Fernhill-Labs/Quillmark',
        name: 'Quillmark',
        owner: { login: 'Fernhill-Labs', __typename: 'Organization' },
      }),
      'rowan-vale',
      NOW,
    );
    expect(repo).toMatchObject({
      id: 'fernhill-labs/quillmark',
      owner: 'Fernhill-Labs',
      name: 'Quillmark',
    });
  });

  it('tells an organisation repository from one the user was added to', () => {
    const org = repoNode({ owner: { login: 'tidewater', __typename: 'Organization' } });
    const person = repoNode({ owner: { login: 'imani-o', __typename: 'User' } });
    expect(mapRepo(org, 'rowan-vale', NOW).relation).toBe('organization');
    expect(mapRepo(person, 'rowan-vale', NOW).relation).toBe('collaborator');
    expect(mapRepo(repoNode(), 'Rowan-Vale', NOW).relation).toBe('owner');
  });

  it('maps visibility, and treats an unknown value as private', () => {
    const visibility = (value: string) =>
      mapRepo(repoNode({ visibility: value }), 'rowan-vale', NOW).visibility;
    expect(visibility('PRIVATE')).toBe('private');
    expect(visibility('INTERNAL')).toBe('internal');
    expect(visibility('SOMETHING_NEW')).toBe('private');
  });

  it('maps a fork with its upstream', () => {
    const fork = repoNode({ isFork: true, parent: { nameWithOwner: 'pixel-forge/pixel-forge' } });
    expect(mapRepo(fork, 'rowan-vale', NOW)).toMatchObject({
      isFork: true,
      upstream: 'pixel-forge/pixel-forge',
    });
  });

  it('maps an empty repository with nothing pushed', () => {
    const empty = repoNode({
      description: '  ',
      defaultBranchRef: null,
      primaryLanguage: null,
      pushedAt: null,
      isArchived: true,
    });
    expect(mapRepo(empty, 'rowan-vale', NOW)).toMatchObject({
      description: null,
      defaultBranch: null,
      language: null,
      pushedAt: null,
      isArchived: true,
    });
  });
});
