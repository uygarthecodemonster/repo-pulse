import type { NeedItem } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { mission } from '../conductor/conductor.test-support.js';
import { agent, clone, daysAgo, NOW, pr, run } from './data.test-support.js';
import { buildMoving, type MovingInput } from './moving.js';
import { buildNeeds } from './needs.js';

const moving = (input: Partial<MovingInput>) =>
  buildMoving({ pullRequests: [], clones: [], runs: [], needs: [], now: NOW, ...input });
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();
const running = (id: number, minutes: number) =>
  run({
    id,
    status: 'in_progress',
    conclusion: null,
    run_started_at: minutesAgo(minutes),
    updated_at: minutesAgo(0),
  });
const finished = (id: number, seconds: number) =>
  run({
    id,
    run_started_at: daysAgo(id),
    updated_at: new Date(Date.parse(daysAgo(id)) + seconds * 1000).toISOString(),
  });

describe('agents at work', () => {
  it('are in flight, before running CI, with what they have done so far', () => {
    const items = moving({
      agents: [
        agent(),
        agent({
          id: 'session-2',
          toolCalls: 1,
          branch: null,
          repo: null,
          folder: '/tmp/scratch',
          title: 'Tidy the notes',
        }),
        agent({ id: 'waiting', state: 'waiting' }),
        agent({ id: 'done', state: 'done' }),
        agent({ id: 'quiet', state: 'unknown' }),
      ],
      runs: [running(1, 2)],
    });
    expect(items.map((item) => item.kind)).toEqual([
      'agent-working',
      'agent-working',
      'ci-running',
    ]);
    expect(items[0]).toEqual({
      id: 'agent-working:session-1',
      kind: 'agent-working',
      repo: 'rowan-vale/atlas-cli',
      title: 'Agent at work on feature/search',
      detail: '31 tool calls so far',
      since: minutesAgo(20),
      progress: null,
      url: null,
      team: null,
    });
    expect(items.find((item) => item.id === 'agent-working:session-2')).toMatchObject({
      repo: 'local:/tmp/scratch',
      title: 'Tidy the notes',
      detail: '1 tool call so far',
    });
    expect(moving({ agents: [agent({ branch: null })] })[0]?.title).toBe('Agent at work');
  });

  it('lead to their mission in Conductor when they are a team’s, shown with the user’s own', () => {
    const mark = { id: 'm-1', agent: null, parent: null, name: 'helper', depth: null };
    const page = 'http://127.0.0.1:3000/missions/m-1';
    const items = moving({
      agents: [agent({ id: 'team', mission: mark }), agent({ id: 'own' })],
      missionLinks: new Map([['m-1', page]]),
    });
    expect(items.map((item) => [item.id, item.url])).toEqual([
      ['agent-working:own', null],
      ['agent-working:team', page],
    ]);
    // With no Conductor to link to, there is no page for it.
    expect(moving({ agents: [agent({ mission: mark })] })[0]?.url).toBeNull();
  });
});

describe('a running workflow', () => {
  it('is moving, with how far along it is when its usual duration is known', () => {
    const history = [finished(1, 200), finished(2, 600), finished(3, 400), finished(4, 0)];
    expect(moving({ runs: [running(9, 5), ...history] })).toEqual([
      {
        id: 'ci-running:9',
        kind: 'ci-running',
        repo: 'rowan-vale/atlas-cli',
        title: 'CI on main',
        detail: 'Usually takes about 7 minutes',
        since: minutesAgo(5),
        progress: 0.75,
        url: 'https://github.com/rowan-vale/atlas-cli/actions/runs/9001',
        team: null,
      },
    ]);
  });

  it('never looks finished, and never looks unstarted', () => {
    const history = [finished(1, 60), finished(2, 60), finished(3, 60)];
    expect(moving({ runs: [running(9, 30), ...history] })[0]).toMatchObject({
      progress: 0.95,
      detail: 'Usually takes about a minute',
    });
    expect(moving({ runs: [running(9, 0), ...history] })[0]?.progress).toBe(0.02);
  });

  it('has no progress without enough history', () => {
    const [item] = moving({
      runs: [
        run({
          id: 9,
          status: 'queued',
          conclusion: null,
          head_branch: null,
          run_started_at: minutesAgo(1),
        }),
        finished(1, 60),
      ],
    });
    expect(item).toMatchObject({ title: 'CI', detail: 'Running', progress: null });
  });

  it('is not shown when it started hours ago and never ended', () => {
    expect(moving({ runs: [running(9, 6 * 60 + 1)] })).toEqual([]);
  });
});

describe('the user’s own pull request', () => {
  it('is in review while it waits on other people', () => {
    expect(
      moving({
        pullRequests: [
          pr({
            reviewRequests: {
              nodes: [
                { requestedReviewer: { login: 'yuki-tan' } },
                { requestedReviewer: { name: 'platform' } },
              ],
            },
          }),
        ],
      }),
    ).toEqual([
      {
        id: 'pr:PR_kwDOexample482',
        kind: 'in-review',
        repo: 'tidewater/harbor-web',
        title: 'Migrate checkout form to server actions',
        detail: 'Waiting on yuki-tan, platform',
        since: daysAgo(1),
        progress: null,
        url: 'https://github.com/tidewater/harbor-web/pull/482',
        team: null,
      },
    ]);
    const nobody = pr({
      reviewRequests: { nodes: [] },
      commits: { nodes: [{ commit: { statusCheckRollup: { state: 'PENDING' } } }] },
    });
    expect(moving({ pullRequests: [nobody] })[0]?.detail).toBe(
      'Waiting for a review, checks running',
    );
  });

  it('is ready to merge once approved, and a draft while it is one', () => {
    const approved = pr({ id: 'a', reviewDecision: 'APPROVED' });
    const draft = pr({ id: 'b', isDraft: true, reviewDecision: 'APPROVED' });
    const checking = pr({
      id: 'c',
      reviewDecision: 'APPROVED',
      commits: { nodes: [{ commit: { statusCheckRollup: { state: 'PENDING' } } }] },
    });
    expect(
      moving({ pullRequests: [draft, checking, approved] }).map((item) => [
        item.id,
        item.kind,
        item.detail,
      ]),
    ).toEqual([
      ['pr:a', 'ready-to-merge', 'Approved, ready to merge'],
      ['pr:c', 'in-review', 'Waiting on rowan-vale, checks running'],
      ['pr:b', 'draft', 'Draft'],
    ]);
  });

  it('is not moving when it needs the user, has ended, or is someone else’s', () => {
    const conflicting = pr({ id: 'a', mergeable: 'CONFLICTING' });
    const input = { viewer: 'rowan-vale', issues: [], clones: [], repos: [], runs: [], now: NOW };
    const needs = buildNeeds({ ...input, pullRequests: [conflicting] });
    expect(needs).toHaveLength(1);
    const others = [
      pr({ id: 'b', state: 'MERGED', mergedAt: daysAgo(1) }),
      pr({ id: 'c' }, { reviewRequested: true }),
    ];
    expect(moving({ pullRequests: [conflicting, ...others], needs })).toEqual([]);
  });
});

describe('fresh local work', () => {
  it('is moving until it is old enough to need the user', () => {
    const fresh = clone({
      branch: 'feat/x',
      changed: 2,
      untracked: 1,
      ahead: 1,
      dirtySince: daysAgo(1),
      unpushedSince: daysAgo(0.5),
    });
    expect(moving({ clones: [fresh, clone()] })).toEqual([
      {
        id: 'branch:C:\\code\\atlas-cli',
        kind: 'branch',
        repo: 'rowan-vale/atlas-cli',
        title: 'feat/x',
        detail: '3 changed files, 1 commit not pushed yet',
        since: daysAgo(1),
        progress: null,
        url: null,
        team: null,
      },
    ]);

    const old = { ...fresh, dirtySince: daysAgo(5) };
    const input = { viewer: null, pullRequests: [], issues: [], repos: [], runs: [], now: NOW };
    expect(moving({ clones: [old], needs: buildNeeds({ ...input, clones: [old] }) })).toEqual([]);
    const stuck = { ...fresh, conflicted: 1 };
    expect(moving({ clones: [stuck], needs: buildNeeds({ ...input, clones: [stuck] }) })).toEqual(
      [],
    );
  });

  it('describes a branch that was never pushed, and a detached HEAD', () => {
    const branch = clone({
      branch: null,
      unpushedBranches: ['feat/y'],
      unpushedSince: daysAgo(0.2),
    });
    expect(moving({ clones: [branch] })[0]).toMatchObject({
      title: 'Detached HEAD',
      detail: 'A branch not pushed yet',
    });
    const commits = clone({ ahead: 2, unpushedSince: daysAgo(0.2), repoId: null });
    expect(moving({ clones: [commits] })[0]).toMatchObject({
      repo: 'local:C:\\code\\atlas-cli',
      detail: '2 commits not pushed yet',
    });
  });
});

describe('order', () => {
  it('is running work first, then by kind, newest first within a kind', () => {
    const need: NeedItem[] = [];
    const items = moving({
      needs: need,
      runs: [running(9, 5)],
      clones: [clone({ changed: 1, dirtySince: daysAgo(0.1) })],
      pullRequests: [
        pr({ id: 'old', updatedAt: daysAgo(3) }),
        pr({ id: 'new', updatedAt: daysAgo(1) }),
        pr({ id: 'new2', updatedAt: daysAgo(1) }),
      ],
    });
    expect(items.map((item) => item.id)).toEqual([
      'ci-running:9',
      'pr:new',
      'pr:new2',
      'pr:old',
      'branch:C:\\code\\atlas-cli',
    ]);
  });
});

describe("Conductor's teams", () => {
  const read = minutesAgo(0);
  const need = (id: string, kind: NeedItem['kind']): NeedItem => ({
    id,
    kind,
    urgency: 'soon',
    repo: 'tidewater/harbor-api',
    title: '',
    evidence: '',
    risk: '',
    since: read,
    primary: { label: '', method: 'link', target: '' },
    more: [],
  });

  it('moves a running team first and a held one last, while Conductor is live', () => {
    const items = moving({
      runs: [running(9, 5)],
      clones: [clone({ changed: 1, dirtySince: daysAgo(0.1) })],
      conductor: {
        missions: [
          mission('held', read, { state: 'held' }),
          mission('running', read),
          mission('gone', read, { gone: true }),
        ],
        onHold: false,
        killed: false,
      },
    });
    expect(items.map((item) => item.id)).toEqual([
      'mission-running:running',
      'ci-running:9',
      'branch:C:\\code\\atlas-cli',
      'mission-held:held',
    ]);
    expect(moving({ conductor: null })).toEqual([]);
  });

  it('leaves out a team that needs the user, and only for a need of its own', () => {
    const conductor = {
      missions: [mission('m-1', read), mission('m-2', read)],
      onHold: false,
      killed: false,
    };
    const items = moving({
      conductor,
      // A pull request whose id happens to be a mission's keeps that mission moving.
      needs: [need('mission-waiting:m-1', 'mission-waiting'), need('conflict:m-2', 'conflict')],
    });
    expect(items.map((item) => item.id)).toEqual(['mission-running:m-2']);
  });
});
