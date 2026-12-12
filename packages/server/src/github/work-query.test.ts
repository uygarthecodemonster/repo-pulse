import type { Involvement } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { isQuery } from './client.js';
import {
  endedSearches,
  mapIssue,
  mapPullRequest,
  OPEN_SEARCHES,
  WORK_NODES_QUERY,
  WORK_SEARCH_QUERY,
} from './work-query.js';
import { issueNode, prNode } from './work.test-support.js';

const NOW = new Date('2026-03-09T10:00:00.000Z');
const none: Involvement = {
  mine: false,
  reviewRequested: false,
  assigned: false,
  mentioned: false,
  reviewed: false,
};
const requested: Involvement = { ...none, reviewRequested: true };

describe('the queries and searches', () => {
  it('are queries, so the client will send them', () => {
    expect(isQuery(WORK_SEARCH_QUERY)).toBe(true);
    expect(isQuery(WORK_NODES_QUERY)).toBe(true);
  });

  it('never name the user', () => {
    for (const { q } of [...OPEN_SEARCHES, ...endedSearches('2026-03-02')])
      expect(q).toContain('@me');
    for (const { q } of OPEN_SEARCHES) expect(q).toContain('is:open');
    for (const { q } of endedSearches('2026-03-02'))
      expect(q).toMatch(/(merged|closed):>=2026-03-02$/);
  });
});

describe('mapPullRequest', () => {
  it('maps a pull request waiting for the user’s review', () => {
    expect(mapPullRequest(prNode(), requested, NOW)).toEqual({
      id: 'PR_kwDOexample482',
      repo: 'tidewater/harbor-web',
      number: 482,
      title: 'Migrate checkout form to server actions',
      url: 'https://github.com/tidewater/harbor-web/pull/482',
      author: 'imani-o',
      isDraft: false,
      state: 'open',
      createdAt: '2026-03-07T09:00:00.000Z',
      updatedAt: '2026-03-08T16:45:00.000Z',
      closedAt: null,
      headRef: 'feat/server-actions',
      baseRef: 'main',
      additions: 214,
      deletions: 96,
      changedFiles: 9,
      reviewDecision: 'review-required',
      requestedReviewers: ['rowan-vale'],
      reviewRequests: [],
      reviews: [],
      mergeable: 'mergeable',
      checks: 'passing',
      commentCount: 0,
      lastComment: null,
      openThreads: 0,
      involvement: requested,
      syncedAt: '2026-03-09T10:00:00.000Z',
    });
  });

  it('maps every state of the checks', () => {
    const checks = (state: string | null) =>
      mapPullRequest(
        prNode({
          commits: {
            nodes: [{ commit: { statusCheckRollup: state === null ? null : { state } } }],
          },
        }),
        none,
        NOW,
      ).checks;
    expect(checks('SUCCESS')).toBe('passing');
    expect(checks('FAILURE')).toBe('failing');
    expect(checks('ERROR')).toBe('failing');
    expect(checks('PENDING')).toBe('running');
    expect(checks('EXPECTED')).toBe('running');
    expect(checks('SOMETHING_NEW')).toBe('none');
    expect(checks(null)).toBe('none');
    expect(mapPullRequest(prNode({ commits: { nodes: [] } }), none, NOW).checks).toBe('none');
  });

  it('maps the review decision and whether it can be merged', () => {
    const map = (changes: Parameters<typeof prNode>[0]) =>
      mapPullRequest(prNode(changes), none, NOW);
    expect(map({ reviewDecision: 'APPROVED' }).reviewDecision).toBe('approved');
    expect(map({ reviewDecision: 'CHANGES_REQUESTED' }).reviewDecision).toBe('changes-requested');
    expect(map({ reviewDecision: null }).reviewDecision).toBe('none');
    expect(map({ mergeable: 'CONFLICTING' }).mergeable).toBe('conflicting');
    expect(map({ mergeable: 'UNKNOWN' }).mergeable).toBe('unknown');
  });

  it('maps how a pull request ended', () => {
    const map = (changes: Parameters<typeof prNode>[0]) =>
      mapPullRequest(prNode(changes), none, NOW);
    expect(
      map({ state: 'MERGED', mergedAt: '2026-03-08T17:00:00Z', closedAt: '2026-03-08T17:00:01Z' }),
    ).toMatchObject({ state: 'merged', closedAt: '2026-03-08T17:00:00.000Z' });
    expect(map({ state: 'CLOSED', closedAt: '2026-03-08T18:00:00Z' })).toMatchObject({
      state: 'closed',
      closedAt: '2026-03-08T18:00:00.000Z',
    });
  });

  it('maps reviewers, reviews and open threads, skipping what GitHub leaves empty', () => {
    const pr = mapPullRequest(
      prNode({
        reviewRequests: {
          nodes: [
            { requestedReviewer: { login: 'yuki-tan' } },
            { requestedReviewer: { name: 'platform' } },
            { requestedReviewer: null },
            null,
          ],
        },
        latestReviews: {
          nodes: [
            {
              author: { login: 'dev-priya' },
              state: 'APPROVED',
              submittedAt: '2026-03-08T10:00:00Z',
            },
            { author: null, state: 'CHANGES_REQUESTED', submittedAt: null },
            {
              author: { login: 'yuki-tan' },
              state: 'SOMETHING_NEW',
              submittedAt: '2026-03-08T11:00:00Z',
            },
            null,
          ],
        },
        timelineItems: {
          nodes: [
            { createdAt: '2026-03-07T10:00:00Z', requestedReviewer: { login: 'yuki-tan' } },
            { createdAt: '2026-03-08T10:00:00Z', requestedReviewer: { name: 'platform' } },
            { createdAt: '2026-03-08T11:00:00Z', requestedReviewer: null },
            {},
            null,
          ],
        },
        reviewThreads: {
          nodes: [{ isResolved: false }, { isResolved: true }, { isResolved: false }, null],
        },
      }),
      none,
      NOW,
    );
    expect(pr.requestedReviewers).toEqual(['yuki-tan', 'platform']);
    expect(pr.reviewRequests).toEqual([
      { reviewer: 'yuki-tan', at: '2026-03-07T10:00:00.000Z' },
      { reviewer: 'platform', at: '2026-03-08T10:00:00.000Z' },
    ]);
    expect(pr.reviews).toEqual([
      { author: 'dev-priya', state: 'approved', at: '2026-03-08T10:00:00.000Z' },
      { author: 'ghost', state: 'changes-requested', at: null },
      { author: 'yuki-tan', state: 'commented', at: '2026-03-08T11:00:00.000Z' },
    ]);
    expect(pr.openThreads).toBe(2);
  });

  it('keeps the newest comment as a short line of plain text', () => {
    const long = `Could you split this?\r\n\r\n${'It touches a lot of files. '.repeat(20)}`;
    const pr = mapPullRequest(
      prNode({
        comments: {
          totalCount: 7,
          nodes: [
            {
              author: { login: 'kasper-lund' },
              createdAt: '2026-03-08T15:00:00Z',
              url: 'https://github.com/tidewater/harbor-web/pull/482#issuecomment-1',
              bodyText: long,
            },
          ],
        },
      }),
      none,
      NOW,
    );
    expect(pr.commentCount).toBe(7);
    expect(pr.lastComment).toMatchObject({
      author: 'kasper-lund',
      at: '2026-03-08T15:00:00.000Z',
      byBot: false,
    });
    expect(pr.lastComment?.excerpt).toHaveLength(140);
    expect(pr.lastComment?.excerpt.startsWith('Could you split this? It touches')).toBe(true);
    expect(pr.lastComment?.excerpt.endsWith('…')).toBe(true);
  });

  it('marks a comment written by a program', () => {
    const comments = {
      totalCount: 1,
      nodes: [
        {
          author: { login: 'deploy-preview', __typename: 'Bot' },
          createdAt: '2026-03-08T15:00:00Z',
          url: 'u',
          bodyText: 'Preview ready',
        },
      ],
    };
    expect(mapPullRequest(prNode({ comments }), none, NOW).lastComment?.byBot).toBe(true);
  });

  it('names a deleted account "ghost"', () => {
    const pr = mapPullRequest(
      prNode({
        author: null,
        comments: {
          totalCount: 1,
          nodes: [{ author: null, createdAt: '2026-03-08T15:00:00Z', url: 'u', bodyText: 'ok' }],
        },
      }),
      none,
      NOW,
    );
    expect(pr.author).toBe('ghost');
    expect(pr.lastComment).toMatchObject({ author: 'ghost', excerpt: 'ok' });
  });
});

describe('mapIssue', () => {
  it('maps an issue assigned to the user', () => {
    const assigned: Involvement = { ...none, assigned: true };
    expect(mapIssue(issueNode(), assigned, NOW)).toEqual({
      id: 'I_kwDOexample57',
      repo: 'rowan-vale/atlas-cli',
      number: 57,
      title: 'Support config profiles per workspace',
      url: 'https://github.com/rowan-vale/atlas-cli/issues/57',
      author: 'kasper-lund',
      state: 'open',
      createdAt: '2026-03-01T08:00:00.000Z',
      updatedAt: '2026-03-08T12:00:00.000Z',
      closedAt: null,
      labels: [{ name: 'enhancement', color: 'a2eeef' }],
      assignees: ['rowan-vale'],
      commentCount: 0,
      lastComment: null,
      involvement: assigned,
      syncedAt: '2026-03-09T10:00:00.000Z',
    });
  });

  it('maps a closed issue', () => {
    const issue = mapIssue(
      issueNode({ state: 'CLOSED', closedAt: '2026-03-08T18:00:00Z' }),
      none,
      NOW,
    );
    expect(issue).toMatchObject({ state: 'closed', closedAt: '2026-03-08T18:00:00.000Z' });
  });

  it('skips empty labels and assignees, and names a deleted author', () => {
    const issue = mapIssue(
      issueNode({
        author: null,
        labels: { nodes: [null, { name: 'bug', color: 'd73a4a' }] },
        assignees: { nodes: [null] },
      }),
      none,
      NOW,
    );
    expect(issue).toMatchObject({
      author: 'ghost',
      labels: [{ name: 'bug', color: 'd73a4a' }],
      assignees: [],
    });
  });
});
