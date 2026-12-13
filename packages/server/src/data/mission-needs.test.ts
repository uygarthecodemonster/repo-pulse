import type { AttentionKind, NeedItem } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import {
  attentionItem,
  CONDUCTOR_URL,
  mission,
  treeAgent,
} from '../conductor/conductor.test-support.js';
import { needRef } from '../conductor/send-a-team.js';
import { NOW } from './data.test-support.js';
import { buildMissionNeeds, type MissionNeedsInput } from './mission-needs.js';
import { buildNeeds } from './needs.js';

const MINUTE = 60_000;
const at = (minutes: number) => new Date(NOW.getTime() + minutes * MINUTE).toISOString();
const READ = at(0);

const build = (input: Partial<MissionNeedsInput>) =>
  buildMissionNeeds({
    missions: [],
    attention: [],
    conductorUrl: CONDUCTOR_URL,
    live: true,
    held: false,
    readAt: READ,
    now: NOW,
    timeZone: 'UTC',
    ...input,
  });
const only = (input: Partial<MissionNeedsInput>): NeedItem => {
  const [first, ...rest] = build(input);
  if (first === undefined || rest.length > 0) throw new Error('expected exactly one need');
  return first;
};

const payments = mission('m-1', READ, { name: 'Payments retry', startedAt: at(-48) });

describe('what Conductor waits for', () => {
  it('is one need per mission for its approvals and questions, answered in Conductor', () => {
    const need = only({
      missions: [payments],
      attention: [
        attentionItem('ap-1', at(-3), { agent: 'a-3', askedBy: 'a-1', expiresAt: at(14) }),
        attentionItem('qu-1', at(-6), {
          kind: 'question',
          title: 'Question: the team needs a decision to go on',
          agent: 'a-2',
          askedBy: 'a-1',
        }),
      ],
      trees: new Map([
        [
          'm-1',
          [
            treeAgent('a-1', null, 'lead'),
            treeAgent('a-2', 'a-1', 'ledger'),
            treeAgent('a-3', 'a-1', 'refunds'),
          ],
        ],
      ]),
    });
    expect(need).toEqual({
      id: 'mission-waiting:m-1',
      kind: 'mission-waiting',
      urgency: 'now',
      repo: 'tidewater/harbor-api',
      title: '1 approval and 1 question waiting in Payments retry',
      evidence: 'Oldest: Question: the team needs a decision to go on. For ledger, through lead.',
      risk: 'Denied at 10:14 if unanswered.',
      // The newest item's, so one that comes in after a dismiss brings it back.
      since: at(-3),
      primary: {
        label: 'Answer in Conductor',
        method: 'link',
        target: `${CONDUCTOR_URL}/attention/qu-1`,
      },
      more: [{ label: 'Open mission', method: 'link', target: `${CONDUCTOR_URL}/missions/m-1` }],
    });
  });

  it('says one item by its kind, and waits without a time when nothing expires', () => {
    const need = only({ missions: [payments], attention: [attentionItem('ap-1', at(-3))] });
    expect(need.title).toBe('Approval waiting in Payments retry');
    expect(need.evidence).toBe('Approval: a shell command.');
    expect(need.risk).toBe('The team waits until you answer.');
    const other = only({
      missions: [payments],
      attention: [attentionItem('ot-1', at(-3), { kind: 'other', title: 'Something new.' })],
    });
    expect(other.title).toBe('Something waiting in Payments retry');
    expect(other.evidence).toBe('Something new.');
  });

  it('counts each kind, and treats a kind it does not know as something that waits', () => {
    const need = only({
      missions: [payments],
      attention: [
        attentionItem('ap-1', at(-9)),
        attentionItem('ap-2', at(-8)),
        attentionItem('ap-3', at(-7)),
        attentionItem('qu-1', at(-6), { kind: 'question' }),
        attentionItem('ot-1', at(-5), { kind: 'other' }),
      ],
    });
    expect(need.title).toBe('3 approvals, 1 question and 1 other item waiting in Payments retry');
    expect(need.evidence).toBe('Oldest: Approval: a shell command.');
  });

  it('names who asks only as far as the team’s tree knows them', () => {
    const tree = new Map([['m-1', [treeAgent('a-1', null, 'lead'), treeAgent('a-3', 'a-1')]]]);
    const asked = (agent: string | null, askedBy: string | null) =>
      only({
        missions: [payments],
        attention: [attentionItem('ap-1', at(-3), { agent, askedBy })],
        trees: tree,
      }).evidence;
    expect(asked('a-3', 'a-1')).toBe('Approval: a shell command. For a-3, through lead.');
    expect(asked('a-1', 'a-1')).toBe('Approval: a shell command. For lead.');
    expect(asked(null, 'a-1')).toBe('Approval: a shell command. Through lead.');
    expect(asked('a-9', 'a-8')).toBe('Approval: a shell command.');
    expect(
      only({ missions: [payments], attention: [attentionItem('ap-1', at(-3), { agent: 'a-3' })] })
        .evidence,
    ).toBe('Approval: a shell command.');
  });

  it('gives the earliest time an approval is denied, on the user’s clock', () => {
    const attention = [
      attentionItem('ap-1', at(-9), { expiresAt: at(30) }),
      attentionItem('ap-2', at(-8), { expiresAt: at(14) }),
    ];
    expect(only({ missions: [payments], attention }).risk).toBe('Denied at 10:14 if unanswered.');
    expect(only({ missions: [payments], attention, timeZone: 'Europe/Amsterdam' }).risk).toBe(
      'Denied at 11:14 if unanswered.',
    );
  });

  it('says the day it is denied when that is not today', () => {
    const late = new Date('2026-03-09T23:50:00.000Z');
    const attention = (expiresAt: string) => [
      attentionItem('ap-1', '2026-03-09T23:40:00.000Z', { expiresAt }),
    ];
    const risk = (expiresAt: string) =>
      only({
        missions: [payments],
        attention: attention(expiresAt),
        now: late,
        readAt: late.toISOString(),
      }).risk;
    expect(risk('2026-03-10T00:05:00.000Z')).toBe('Denied tomorrow at 00:05 if unanswered.');
    expect(risk('2026-03-12T09:00:00.000Z')).toBe('Denied on Thu 12 Mar at 09:00 if unanswered.');
  });

  it('says what kind of item waits when its title was all cleaned away', () => {
    const titleless = (kind: AttentionKind) =>
      only({
        missions: [payments],
        attention: [attentionItem('it-1', at(-3), { kind, title: '' })],
      }).evidence;
    expect(titleless('approval')).toBe('An approval waits.');
    expect(titleless('question')).toBe('A question waits.');
    expect(titleless('other')).toBe('Something waits.');
    expect(titleless('failed')).toBe('The mission failed.');
    expect(titleless('review')).toBe('Its result is ready.');
    expect(titleless('capped')).toBe('It reached a budget.');
  });

  it('drops an approval past its time: Conductor has denied it already', () => {
    expect(
      build({
        missions: [payments],
        attention: [attentionItem('ap-1', at(-30), { expiresAt: at(-1) })],
      }),
    ).toEqual([]);
    const need = only({
      missions: [payments],
      attention: [
        attentionItem('ap-1', at(-30), { expiresAt: at(-1) }),
        attentionItem('ap-2', at(-3)),
      ],
    });
    expect(need.title).toBe('Approval waiting in Payments retry');
    expect(need.primary.target).toBe(`${CONDUCTOR_URL}/attention/ap-2`);
  });

  it('names a mission Conductor has not listed by its id, and links to its fixed page', () => {
    const need = only({ attention: [attentionItem('ap-1', at(-3), { mission: 'm-9' })] });
    expect(need.title).toBe('Approval waiting in Mission m-9');
    expect(need.more).toEqual([
      { label: 'Open mission', method: 'link', target: `${CONDUCTOR_URL}/missions/m-9` },
    ]);
  });

  it('says when it was read, once that is more than a minute ago', () => {
    const attention = [attentionItem('ap-1', at(-3))];
    expect(only({ missions: [payments], attention, readAt: at(-1) }).evidence).toBe(
      'Approval: a shell command.',
    );
    expect(only({ missions: [payments], attention, readAt: at(-1.5) }).evidence).toBe(
      'Approval: a shell command. As of 09:58.',
    );
  });
});

describe('a mission that failed', () => {
  const failed = mission('m-1', READ, {
    name: 'Cache warmup',
    state: 'failed',
    result: {
      outcome: 'failed',
      reason: 'lead_failed',
      gaps: 2,
      branch: null,
      base: null,
      filesChanged: null,
      additions: null,
      deletions: null,
      checks: null,
      spendUsd: null,
      endedAt: at(-60),
      link: `${CONDUCTOR_URL}/missions/m-1/result`,
    },
  });
  const item = attentionItem('fl-1', at(-60), { kind: 'failed', title: 'Mission failed' });

  it('needs the user while Conductor lists it, with why in words and its result', () => {
    expect(only({ missions: [failed], attention: [item] })).toEqual({
      id: 'mission-failed:m-1',
      kind: 'mission-failed',
      urgency: 'soon',
      repo: 'tidewater/harbor-api',
      title: 'Cache warmup failed',
      evidence: 'Its lead failed. 2 parts of the task left undone.',
      risk: 'The team has stopped. What becomes of its work is decided in Conductor.',
      since: at(-60),
      primary: {
        label: 'Open result',
        method: 'link',
        target: `${CONDUCTOR_URL}/missions/m-1/result`,
      },
      more: [{ label: 'Open mission', method: 'link', target: `${CONDUCTOR_URL}/missions/m-1` }],
    });
  });

  it('is history, not a need, once Conductor no longer lists it', () => {
    expect(build({ missions: [failed] })).toEqual([]);
  });

  it('puts each reason in words, and shows one it does not know as it is', () => {
    const reason = (code: string | null, gaps = 0) => {
      const result = failed.result === null ? null : { ...failed.result, reason: code, gaps };
      return only({ missions: [{ ...failed, result }], attention: [item] }).evidence;
    };
    expect(reason('budget_cap')).toBe('It ran out of budget.');
    expect(reason('recalled')).toBe('It was recalled.');
    expect(reason('killed')).toBe('It was stopped with the kill switch.');
    expect(reason('lost_its_way')).toBe('Reason: lost_its_way.');
    expect(reason(null, 1)).toBe('1 part of the task left undone.');
    expect(reason(null)).toBe('Mission failed.');
  });

  it('opens the mission when there is no result', () => {
    const need = only({ missions: [{ ...failed, result: null }], attention: [item] });
    expect(need.evidence).toBe('Mission failed.');
    expect(need.primary).toEqual({
      label: 'Open result',
      method: 'link',
      target: `${CONDUCTOR_URL}/missions/m-1`,
    });
  });
});

describe('a mission that is ready to review', () => {
  const ready = mission('m-1', READ, {
    name: 'Docs pass',
    state: 'review',
    result: {
      outcome: 'ready_to_review',
      reason: null,
      gaps: 0,
      branch: 'conductor/m-1/team',
      base: 'main',
      filesChanged: 9,
      additions: 340,
      deletions: 52,
      checks: { passed: 12, failed: 0 },
      spendUsd: 3.1,
      endedAt: at(-20),
      link: `${CONDUCTOR_URL}/missions/m-1/result`,
    },
  });
  const item = attentionItem('rv-1', at(-20), { kind: 'review', title: 'Result ready to review' });

  it('says what changed, and leads to the result', () => {
    expect(only({ missions: [ready], attention: [item] })).toEqual({
      id: 'mission-review:m-1',
      kind: 'mission-review',
      urgency: 'soon',
      repo: 'tidewater/harbor-api',
      title: 'Docs pass is ready to review',
      evidence: '9 files changed, +340 −52, checks passed.',
      risk: 'Nothing of it is merged until you review it in Conductor.',
      since: at(-20),
      primary: {
        label: 'Review result',
        method: 'link',
        target: `${CONDUCTOR_URL}/missions/m-1/result`,
      },
      more: [{ label: 'Open mission', method: 'link', target: `${CONDUCTOR_URL}/missions/m-1` }],
    });
  });

  it('says what it can of a result, and the item when it knows nothing of one', () => {
    const evidence = (result: NonNullable<typeof ready.result>) =>
      only({ missions: [{ ...ready, result }], attention: [item] }).evidence;
    const base = ready.result ?? ({} as never);
    expect(evidence({ ...base, filesChanged: 1, checks: { passed: 3, failed: 2 }, gaps: 1 })).toBe(
      '1 file changed, +340 −52, 2 checks failed, 1 part of the task left undone.',
    );
    expect(
      evidence({
        ...base,
        filesChanged: null,
        additions: null,
        checks: { passed: 0, failed: 0 },
      }),
    ).toBe('Result ready to review.');
    expect(evidence({ ...base, filesChanged: null, deletions: null, checks: null })).toBe(
      'Result ready to review.',
    );
    const unknown = only({ attention: [item] });
    expect(unknown.evidence).toBe('Result ready to review.');
    expect(unknown.primary.target).toBe(`${CONDUCTOR_URL}/missions/m-1/result`);
  });
});

describe('a mission held at its budget', () => {
  const held = mission('m-1', READ, {
    name: 'Fixture cleanup',
    state: 'capped',
    budgets: {
      spendUsd: { used: 10, limit: 10 },
      tokens: { used: 3_000_000, limit: 3_000_000 },
      minutes: { used: 95, limit: 90 },
      agents: { used: 4, limit: 4 },
      liveAgents: { used: 0, limit: 4 },
      depth: { used: 3, limit: null },
      spendEstimated: true,
    },
  });
  const item = attentionItem('cp-1', at(-11), {
    kind: 'capped',
    title: 'Budget reached: the team is held',
  });

  it('names every budget that is used up', () => {
    expect(only({ missions: [held], attention: [item] })).toEqual({
      id: 'mission-capped:m-1',
      kind: 'mission-capped',
      urgency: 'soon',
      repo: 'tidewater/harbor-api',
      title: 'Fixture cleanup is held at its budget',
      evidence:
        'Spend $10.00 of $10.00 (estimated), Tokens 3 M of 3 M, Time 95 min of 90 min, Agents 4 of 4.',
      risk: 'The team does nothing more until you raise its budget or stop it in Conductor.',
      since: at(-11),
      primary: { label: 'Open mission', method: 'link', target: `${CONDUCTOR_URL}/missions/m-1` },
      more: [],
    });
  });

  it('says the item when no budget it knows is used up', () => {
    expect(
      only({ missions: [{ ...held, budgets: mission('m-1', READ).budgets }], attention: [item] })
        .evidence,
    ).toBe('Budget reached: the team is held.');
    expect(only({ attention: [item] }).evidence).toBe('Budget reached: the team is held.');
  });
});

describe('a mission that stalled', () => {
  const stalled = mission('m-1', READ, {
    name: 'Timezone fixes',
    stalled: true,
    startedAt: at(-70),
    lastProgressAt: at(-25),
  });

  it('needs the user, from its last progress, though Conductor has no item for it', () => {
    expect(only({ missions: [stalled] })).toEqual({
      id: 'mission-stalled:m-1',
      kind: 'mission-stalled',
      urgency: 'soon',
      repo: 'tidewater/harbor-api',
      title: 'Timezone fixes has stalled',
      evidence: 'No progress for 25 min.',
      risk: 'It goes no further until someone looks at it in Conductor.',
      since: at(-25),
      primary: { label: 'Open mission', method: 'link', target: `${CONDUCTOR_URL}/missions/m-1` },
      more: [],
    });
  });

  it('offers to send another team to take over, when its project is a repository the cache knows', () => {
    const repos = [
      { id: 'tidewater/harbor-api', owner: 'tidewater', name: 'harbor-api', isArchived: false },
    ];
    const { more } = only({ missions: [stalled], repos });
    expect(more).toEqual([
      {
        label: 'Send a team',
        method: 'link',
        target: `${CONDUCTOR_URL}/missions/new?${new URLSearchParams({
          repo: 'tidewater/harbor-api',
          task: 'Take over from the stalled mission Timezone fixes.',
          source: 'repo-pulse',
          ref: needRef('mission-stalled:m-1'),
        }).toString()}`,
      },
    ]);
    // A project the cache knows no repository for is not named to Conductor.
    expect(only({ missions: [stalled], repos: [] }).more).toEqual([]);
    expect(
      only({ missions: [{ ...stalled, repo: 'fernhill-labs/quillmark' }], repos }).more,
    ).toEqual([]);
    // Nor is an archived repository, which takes no more changes.
    const archived = repos.map((entry) => ({ ...entry, isArchived: true }));
    expect(only({ missions: [stalled], repos: archived }).more).toEqual([]);
  });

  it('counts from its start when it never made progress, in hours and days', () => {
    const since = (minutes: number) =>
      only({ missions: [{ ...stalled, lastProgressAt: null, startedAt: at(-minutes) }] }).evidence;
    expect(since(0.2)).toBe('No progress for 1 min.');
    expect(since(60)).toBe('No progress for 1 hour.');
    expect(since(47 * 60)).toBe('No progress for 47 hours.');
    expect(since(3 * 24 * 60)).toBe('No progress for 3 days.');
  });

  it('is only a running mission that Conductor still lists', () => {
    expect(build({ missions: [{ ...stalled, state: 'held' }] })).toEqual([]);
    // Everything on hold, or the kill switch used: the team is paused, not stalled.
    expect(build({ missions: [stalled], held: true })).toEqual([]);
    expect(build({ missions: [{ ...stalled, gone: true }] })).toEqual([]);
    expect(build({ missions: [{ ...stalled, stalled: false }] })).toEqual([]);
  });
});

describe('one need per mission', () => {
  it('keeps what waits for an answer first, then failed, held, ready and stalled', () => {
    const stalled = mission('m-1', READ, { stalled: true });
    const items = [
      attentionItem('rv-1', at(-4), { kind: 'review' }),
      attentionItem('cp-1', at(-3), { kind: 'capped' }),
      attentionItem('fl-1', at(-2), { kind: 'failed' }),
      attentionItem('ap-1', at(-1)),
    ];
    const kindFor = (count: number) =>
      only({ missions: [stalled], attention: items.slice(0, count) }).kind;
    expect(kindFor(0)).toBe('mission-stalled');
    expect(kindFor(1)).toBe('mission-review');
    expect(kindFor(2)).toBe('mission-capped');
    expect(kindFor(3)).toBe('mission-failed');
    expect(kindFor(4)).toBe('mission-waiting');
  });

  it('gives each mission its own, ranked with everything else', () => {
    const needs = buildNeeds({
      viewer: null,
      pullRequests: [],
      issues: [],
      clones: [],
      repos: [],
      runs: [],
      now: NOW,
      conductor: {
        missions: [
          mission('m-1', READ, { stalled: true, lastProgressAt: at(-30) }),
          mission('m-2', READ, { repo: 'rowan-vale/notes-engine' }),
        ],
        attention: [
          attentionItem('rv-1', at(-50), { kind: 'review', mission: 'm-3' }),
          attentionItem('ap-1', at(-1), { mission: 'm-2', repo: 'rowan-vale/notes-engine' }),
          attentionItem('fl-1', at(-5), { kind: 'failed', mission: 'm-4' }),
        ],
        conductorUrl: CONDUCTOR_URL,
        live: true,
        held: false,
        readAt: READ,
        timeZone: 'UTC',
      },
    });
    expect(needs.map((need) => need.id)).toEqual([
      'mission-waiting:m-2',
      'mission-failed:m-4',
      'mission-stalled:m-1',
      'mission-review:m-3',
    ]);
    expect(needs[0]?.repo).toBe('rowan-vale/notes-engine');
  });
});

describe('when Conductor is not live', () => {
  it('raises nothing: what it said may no longer be so', () => {
    expect(
      build({
        live: false,
        missions: [mission('m-1', READ, { stalled: true })],
        attention: [attentionItem('ap-1', at(-3))],
      }),
    ).toEqual([]);
  });
});
