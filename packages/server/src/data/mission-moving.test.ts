import { describe, expect, it } from 'vitest';
import { CONDUCTOR_URL, mission } from '../conductor/conductor.test-support.js';
import { NOW } from './data.test-support.js';
import { buildMissionMoving, type MissionMovingInput } from './mission-moving.js';

const MINUTE = 60_000;
const at = (minutes: number) => new Date(NOW.getTime() + minutes * MINUTE).toISOString();

const moving = (changes: Partial<MissionMovingInput> = {}) =>
  buildMissionMoving({
    missions: [],
    needed: new Set(),
    onHold: false,
    killed: false,
    now: NOW,
    ...changes,
  });

const BUDGETS = mission('x', at(0)).budgets;

describe('buildMissionMoving', () => {
  it('shows a running team with how far along it is, what it spent and when it last got on', () => {
    const running = mission('m-1', at(-1), {
      name: 'Search index',
      repo: 'fernhill-labs/notes-engine',
      startedAt: at(-40),
      lastProgressAt: at(-2),
      progress: { agentsDone: 3, agentsTotal: 7, stepsDone: 0, stepsTotal: 0 },
      budgets: { ...BUDGETS, spendUsd: { used: 2.4, limit: 10 }, spendEstimated: true },
    });
    expect(moving({ missions: [running] })).toEqual([
      {
        id: 'mission-running:m-1',
        kind: 'mission-running',
        repo: 'fernhill-labs/notes-engine',
        title: 'Search index',
        detail: '3 of 7 agents done · $2.40 of $10.00 (est.) · progress 2 min ago',
        since: at(-40),
        progress: 3 / 7,
        url: `${CONDUCTOR_URL}/missions/m-1`,
        team: '/agents#mission-m-1',
      },
    ]);
  });

  it('counts steps when it has no agents to count, and never looks finished or unstarted', () => {
    const steps = (done: number, total: number) =>
      moving({
        missions: [
          mission('m-1', at(0), {
            progress: { agentsDone: 0, agentsTotal: 0, stepsDone: done, stepsTotal: total },
          }),
        ],
      })[0];
    expect(steps(2, 4)).toMatchObject({ detail: '2 of 4 steps done', progress: 0.5 });
    expect(steps(4, 4)?.progress).toBe(0.95);
    expect(steps(0, 4)?.progress).toBe(0.02);
    expect(steps(0, 0)).toMatchObject({ detail: 'Running', progress: null });
  });

  it('says it is running when it says nothing else, and what it spent without a limit', () => {
    const [plain] = moving({ missions: [mission('m-1', at(0))] });
    expect(plain).toMatchObject({ detail: 'Running', progress: null });
    const [spent] = moving({
      missions: [
        mission('m-1', at(0), {
          lastProgressAt: at(-90),
          budgets: { ...BUDGETS, spendUsd: { used: 1.5, limit: null } },
        }),
      ],
    });
    expect(spent?.detail).toBe('$1.50 spent · progress 1 hour ago');
    const [progress] = moving({ missions: [mission('m-1', at(0), { lastProgressAt: at(-5) })] });
    expect(progress?.detail).toBe('Progress 5 min ago');
  });

  it('leaves out a team that needs the user, has stalled or is over', () => {
    const missions = [
      mission('asks', at(0)),
      mission('stalled', at(0), { stalled: true }),
      mission('done', at(0), { state: 'completed', endedAt: at(-1) }),
      mission('failed', at(0), { state: 'failed' }),
      mission('unknown', at(0), { state: 'unknown' }),
      mission('review', at(0), { state: 'review' }),
      mission('capped', at(0), { state: 'capped' }),
    ];
    expect(moving({ missions, needed: new Set(['asks']) })).toEqual([]);
  });

  it('shows a team Conductor paused as held, without a bar', () => {
    const [held] = moving({ missions: [mission('m-1', at(0), { state: 'held' })] });
    expect(held).toMatchObject({
      id: 'mission-held:m-1',
      kind: 'mission-held',
      detail: 'Paused in Conductor',
      progress: null,
      team: '/agents#mission-m-1',
    });
  });

  it('holds every team under way while everything is on hold, or after the kill switch', () => {
    const missions = [
      mission('running', at(0), {
        progress: { agentsDone: 1, agentsTotal: 2, stepsDone: 0, stepsTotal: 0 },
      }),
      mission('stalled', at(0), { stalled: true }),
      mission('capped', at(0), { state: 'capped' }),
      mission('review', at(0), { state: 'review' }),
      mission('done', at(0), { state: 'completed' }),
    ];
    const held = moving({ missions, onHold: true });
    expect(held.map((item) => item.id)).toEqual([
      'mission-held:running',
      'mission-held:stalled',
      'mission-held:capped',
      'mission-held:review',
    ]);
    expect(new Set(held.map((item) => item.detail))).toEqual(
      new Set(['Everything is on hold in Conductor']),
    );
    expect(held.every((item) => item.progress === null)).toBe(true);
    expect(moving({ missions, onHold: true, killed: true })[0]?.detail).toBe(
      "Conductor's kill switch was used",
    );
  });
});
