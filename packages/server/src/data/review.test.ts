import type { Mission, MissionResult, NeedItem } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import type { StoredSession } from '../claude/session-store.js';
import { emptyTally } from '../claude/tally.js';
import { CONDUCTOR_URL, mission } from '../conductor/conductor.test-support.js';
import { clone, pr, VIEWER } from './data.test-support.js';
import { buildReview, type ReviewInput } from './review.js';

// Thursday 12 March 2026. The week began on Monday the 9th; the one before on the 2nd.
const NOW = new Date('2026-03-12T15:00:00.000Z');
const at = (day: string, hour = 12) => `${day}T${String(hour).padStart(2, '0')}:00:00.000Z`;
const ATLAS = 'rowan-vale/atlas-cli';
const HARBOR = 'tidewater/harbor-web';

const review = (input: Partial<ReviewInput> = {}) =>
  buildReview({
    viewer: VIEWER,
    pullRequests: [],
    issues: [],
    events: [],
    cleared: [],
    commits: [],
    sessions: [],
    clones: [],
    needs: [],
    activeWeeks: { active: 0, of: 53, longest: null },
    now: NOW,
    timeZone: 'UTC',
    ...input,
  });
const commit = (repo: string, time: string) => ({
  repo,
  oid: `${repo}:${time}`,
  at: time,
  additions: 1,
  deletions: 1,
});
const merged = (id: string, time: string, repo = HARBOR) =>
  pr({ id, state: 'MERGED', mergedAt: time, repository: { nameWithOwner: repo } });
const session = (cwd: string, spans: [string, string][]): StoredSession => ({
  file: `/claude/projects/x/${cwd}-${spans[0]?.[0] ?? ''}.jsonl`,
  id: `${cwd}-${spans[0]?.[0] ?? ''}`,
  size: 1,
  modifiedMs: 1,
  readTo: 1,
  withTitles: false,
  tally: { ...emptyTally(), cwd, spans: spans.map(([from, to]) => ({ from, to, cwd })) },
});
const need = (id: string, kind: NeedItem['kind'], since: string): NeedItem => ({
  id,
  kind,
  urgency: 'soon',
  repo: ATLAS,
  title: id,
  evidence: '',
  risk: '',
  since,
  primary: { label: 'Open', method: 'link', target: 'https://example.test' },
  more: [],
});

describe('buildReview', () => {
  it('covers the running week, Monday to Sunday, when no other is asked for', () => {
    const empty = review();
    expect(empty).toMatchObject({ week: '2026-03-09', ends: '2026-03-15', weeksBack: 0 });
    expect(empty.days.map((day) => day.day)).toEqual([
      '2026-03-09',
      '2026-03-10',
      '2026-03-11',
      '2026-03-12',
      '2026-03-13',
      '2026-03-14',
      '2026-03-15',
    ]);
    expect(empty.totals).toEqual({
      week: '2026-03-09',
      commits: 0,
      merged: 0,
      agentHours: 0,
      reviewed: 0,
      cleared: 0,
      released: 0,
      missions: 0,
    });
    expect(empty.previous.map((week) => week.week)).toEqual([
      '2026-02-09',
      '2026-02-16',
      '2026-02-23',
      '2026-03-02',
    ]);
    expect(empty).toMatchObject({
      projects: [],
      merged: [],
      cleared: [],
      missions: [],
      stale: [],
      atRisk: [],
    });
  });

  it('says what was worked on: commits, agent hours and merges per project', () => {
    const result = review({
      commits: [
        commit(ATLAS, at('2026-03-09')),
        commit(ATLAS, at('2026-03-10')),
        commit(ATLAS, at('2026-03-10', 18)),
        commit(HARBOR, at('2026-03-11')),
        commit(HARBOR, at('2026-03-05')),
      ],
      pullRequests: [merged('m1', at('2026-03-10')), merged('old', at('2026-03-04'))],
      clones: [clone({ path: '/code/atlas-cli' })],
      sessions: [
        session('/code/atlas-cli', [
          [at('2026-03-10', 9), at('2026-03-10', 10)],
          [at('2026-03-11', 9), '2026-03-11T09:30:00.000Z'],
        ]),
        session('/code/atlas-cli/docs', [[at('2026-03-03', 9), at('2026-03-03', 12)]]),
        session('/tmp/scratch', [[at('2026-03-12', 8), '2026-03-12T08:15:00.000Z']]),
      ],
    });
    expect(result.projects).toEqual([
      { repo: ATLAS, commits: 3, agentHours: 1.5, merged: 0, missions: 0 },
      { repo: HARBOR, commits: 1, agentHours: 0, merged: 1, missions: 0 },
      // An agent that worked in a folder that is no clone is listed by that folder.
      { repo: 'local:/tmp/scratch', commits: 0, agentHours: 0.3, merged: 0, missions: 0 },
    ]);
    expect(result.totals).toMatchObject({ commits: 4, merged: 1, agentHours: 1.8 });
    expect(result.days.map((day) => day.commits)).toEqual([1, 2, 1, 0, 0, 0, 0]);
    expect(result.days[1]?.merged).toBe(1);
    expect(result.merged.map((item) => item.id)).toEqual(['merged:m1']);
    // The week before, for comparison: its own commit, merge and agent hours.
    expect(result.previous.at(-1)).toEqual({
      week: '2026-03-02',
      commits: 1,
      merged: 1,
      agentHours: 3,
      missions: 0,
    });
  });

  it('counts the hours of Conductor’s agents for the project their team works on', () => {
    const worktree = '/home/rowan/.conductor/worktrees/harbor-web/m-7f3a/lead';
    const team = session(worktree, [[at('2026-03-10', 9), at('2026-03-10', 11)]]);
    const result = review({
      sessions: [team],
      repos: [{ id: HARBOR, name: 'harbor-web' }],
      marks: new Map([
        [
          team.id,
          {
            session: team.id,
            source: 'folder',
            mission: 'm-7f3a',
            agent: null,
            parent: null,
            depth: null,
            name: 'lead',
            project: null,
            slug: 'harbor-web',
            at: at('2026-03-10', 11),
          },
        ],
      ]),
    });
    expect(result.projects).toEqual([
      { repo: HARBOR, commits: 0, agentHours: 2, merged: 0, missions: 0 },
    ]);
  });

  it('looks back at an earlier week, and leaves out what came after it', () => {
    const input = {
      commits: [commit(ATLAS, at('2026-03-10')), commit(ATLAS, at('2026-03-05'))],
      pullRequests: [merged('this', at('2026-03-10')), merged('last', at('2026-03-04'))],
    };
    const last = review({ ...input, weeksBack: 1 });
    expect(last).toMatchObject({ week: '2026-03-02', ends: '2026-03-08', weeksBack: 1 });
    expect(last.merged.map((item) => item.id)).toEqual(['merged:last']);
    expect(last.totals).toMatchObject({ commits: 1, merged: 1 });
    expect(last.days.map((day) => day.commits)).toEqual([0, 0, 0, 1, 0, 0, 0]);
    expect(last.previous.map((week) => week.week).at(-1)).toBe('2026-02-23');
    // No further back than the cache is whole, and never forward.
    expect(review({ weeksBack: 99 }).weeksBack).toBe(4);
    expect(review({ weeksBack: -3 }).weeksBack).toBe(0);
    expect(review({ weeksBack: 1.7 }).weeksBack).toBe(1);
  });

  it('lists what was cleared apart from what was merged', () => {
    const result = review({
      pullRequests: [
        merged('m1', at('2026-03-10')),
        pr(
          {
            id: 'theirs',
            latestReviews: {
              nodes: [
                { author: { login: VIEWER }, state: 'APPROVED', submittedAt: at('2026-03-11') },
              ],
            },
          },
          { reviewed: true },
        ),
      ],
      cleared: [
        {
          id: 'unpushed:clone:/code/atlas-cli',
          kind: 'unpushed',
          repo: ATLAS,
          title: 'x',
          clearedAt: at('2026-03-09'),
        },
      ],
    });
    expect(result.merged).toHaveLength(1);
    expect(result.cleared.map((item) => item.kind)).toEqual(['reviewed', 'resolved']);
    expect(result.totals).toMatchObject({ merged: 1, reviewed: 1, cleared: 1, released: 0 });
  });

  it('lists the missions Conductor finished on their own, apart from what was cleared', () => {
    const result = review({
      missions: [
        mission('m-1', at('2026-03-10'), {
          name: 'Lint rules',
          state: 'completed',
          endedAt: at('2026-03-10'),
          result: {
            outcome: 'merged',
            reason: null,
            gaps: 0,
            branch: null,
            base: null,
            filesChanged: null,
            additions: null,
            deletions: null,
            checks: null,
            spendUsd: null,
            endedAt: at('2026-03-10', 14),
            link: `${CONDUCTOR_URL}/missions/m-1/result`,
          },
        }),
      ],
    });
    expect(result.missions).toEqual([
      {
        id: 'mission:m-1',
        kind: 'mission',
        repo: 'tidewater/harbor-api',
        title: 'Lint rules',
        at: at('2026-03-10', 14),
        url: `${CONDUCTOR_URL}/missions/m-1/result`,
      },
    ]);
    expect(result.cleared).toEqual([]);
    expect(result.totals).toMatchObject({ missions: 1, cleared: 0 });
    expect(result.days.map((day) => day.mission)).toEqual([0, 1, 0, 0, 0, 0, 0]);
  });

  it('compares the missions Conductor finished with the weeks before, by the day their result came', () => {
    const finished = (
      id: string,
      endedAt: string | null,
      changes: Partial<Mission> = {},
      outcome: MissionResult['outcome'] = 'ready_to_review',
    ) =>
      mission(id, at('2026-02-01'), {
        state: 'completed',
        endedAt: at('2026-03-11'),
        result: {
          outcome,
          reason: null,
          gaps: 0,
          branch: null,
          base: null,
          filesChanged: null,
          additions: null,
          deletions: null,
          checks: null,
          spendUsd: null,
          endedAt,
          link: `${CONDUCTOR_URL}/missions/${id}/result`,
        },
        ...changes,
      });
    const input = {
      // Auckland is 13 hours ahead in March: Sunday evening in UTC is Monday there.
      timeZone: 'Pacific/Auckland',
      missions: [
        finished('this', '2026-03-08T12:00:00.000Z', { repo: ATLAS }),
        finished('this-too', at('2026-03-10')),
        // Without a time of its own, the result came when the mission ended.
        finished('no-time', null),
        finished('last', at('2026-03-04')),
        finished('first', at('2026-02-10')),
        // Not finished work, and so counted nowhere.
        finished('unmerged', at('2026-03-10'), {}, 'closed_unmerged'),
        finished('failed', at('2026-03-10'), { state: 'failed' }, 'merged'),
        finished('never', null, { endedAt: null }),
        // Before the compared weeks.
        finished('old', at('2026-01-20')),
      ],
    };
    const result = review(input);
    expect(result.totals.missions).toBe(3);
    expect(result.totals.missions).toBe(result.missions.length);
    expect(result.previous.map((week) => week.missions)).toEqual([1, 0, 0, 1]);
    // A week of only Conductor's work is listed by its projects, the most missions first.
    expect(result.projects).toEqual([
      { repo: 'tidewater/harbor-api', commits: 0, agentHours: 0, merged: 0, missions: 2 },
      { repo: ATLAS, commits: 0, agentHours: 0, merged: 0, missions: 1 },
    ]);
    // Looked back on, the earlier week counts what its own list holds.
    const last = review({ ...input, weeksBack: 1 });
    expect(last.totals.missions).toBe(last.missions.length);
    expect(last.missions.map((item) => item.id)).toEqual(['mission:last']);
  });

  it('sorts what needs the user into what is at risk and what has sat too long', () => {
    const result = review({
      needs: [
        need('secret', 'secret', at('2026-03-12')),
        need('unpushed', 'unpushed', at('2026-03-01')),
        need('ci', 'ci-failing', at('2026-03-11')),
        need('stale', 'stale-pr', at('2026-03-11')),
        need('old-review', 'review-requested', at('2026-03-04')),
        need('new-review', 'review-requested', at('2026-03-11')),
        need('old-comment', 'unanswered-comment', at('2026-03-05', 14)),
        // Conductor's to keep, however long it waits.
        need('old-ask', 'mission-waiting', at('2026-03-01')),
        need('old-failure', 'mission-failed', at('2026-03-01')),
        need('old-stall', 'mission-stalled', at('2026-03-01')),
        need('old-result', 'mission-review', at('2026-03-01')),
        need('old-cap', 'mission-capped', at('2026-03-01')),
        // Old by its nature: a project gone quiet is not something that sat.
        need('quiet', 'project-quiet', at('2026-01-10')),
      ],
    });
    expect(result.atRisk.map((entry) => entry.id)).toEqual(['secret', 'unpushed', 'ci']);
    expect(result.stale.map((entry) => entry.id)).toEqual(['stale', 'old-review', 'old-comment']);
  });

  it('passes the active weeks on as history', () => {
    const activeWeeks = {
      active: 40,
      of: 53,
      longest: { weeks: 12, from: '2025-09-01', to: '2025-11-23' },
    };
    expect(review({ activeWeeks }).activeWeeks).toEqual(activeWeeks);
  });
});
