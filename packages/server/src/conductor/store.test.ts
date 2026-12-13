import type { AttentionItem, Mission, TreeAgent } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/open.js';
import { readSyncState, writeSyncState } from '../db/sync-state.js';
import { META_KEY, SKIPPED_KEY, STATUS_KEY } from './status.js';
import {
  findMissions,
  forgetConductorData,
  getTree,
  KEEP_ENDED_DAYS,
  KEEP_GONE_DAYS,
  listAttention,
  listCompletedMissions,
  listMissions,
  listMissionTimes,
  listTrees,
  markGone,
  MISSIONS_MAX,
  openMissionIds,
  removeOldConductorData,
  replaceAttention,
  saveMissions,
  saveTree,
  touchMissions,
} from './store.js';

const NOW = new Date('2026-12-12T14:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const BASE = 'http://127.0.0.1:3000';
const at = (ms: number) => new Date(NOW.getTime() + ms).toISOString();

function mission(id: string, changes: Partial<Mission> = {}): Mission {
  return {
    id,
    project: 'tidewater/harbor-api',
    repo: 'tidewater/harbor-api',
    name: `Mission ${id}`,
    formation: null,
    state: 'running',
    stalled: false,
    startedAt: at(-60 * 60_000),
    endedAt: null,
    lastProgressAt: null,
    progress: null,
    needsOperator: 0,
    budgets: {
      spendUsd: null,
      tokens: null,
      minutes: null,
      agents: null,
      liveAgents: null,
      depth: null,
      spendEstimated: false,
    },
    result: null,
    link: `${BASE}/missions/${id}`,
    readAt: NOW.toISOString(),
    ...changes,
  };
}

function item(id: string, changes: Partial<AttentionItem> = {}): AttentionItem {
  return {
    id,
    kind: 'approval',
    mission: 'm-1',
    project: 'tidewater/harbor-api',
    repo: 'tidewater/harbor-api',
    agent: null,
    askedBy: null,
    riskClass: null,
    since: at(-5 * 60_000),
    expiresAt: null,
    title: 'Approval: a shell command',
    link: `${BASE}/attention/${id}`,
    ...changes,
  };
}

const agent = (id: string, parent: string | null = null): TreeAgent => ({
  id,
  parent,
  name: id,
  depth: parent === null ? 1 : 2,
  sessionId: null,
  state: 'working',
  role: null,
  startedAt: null,
  endedAt: null,
  lastProgressAt: null,
  spendUsd: null,
  link: `${BASE}/missions/m-1/agents/${id}`,
});

describe('saveMissions', () => {
  it('keeps each mission as read, with when it was read, and says when anything changed', () => {
    const db = openDatabase(':memory:');
    expect(saveMissions(db, [mission('m-1'), mission('m-2', { state: 'completed' })])).toBe(true);
    expect(listMissions(db).map(({ id, state, gone }) => [id, state, gone])).toEqual([
      ['m-1', 'running', false],
      ['m-2', 'completed', false],
    ]);

    // Read again later, the same: only the time of reading moves.
    const later = at(15_000);
    expect(saveMissions(db, [mission('m-1', { readAt: later })])).toBe(false);
    expect(listMissions(db).find(({ id }) => id === 'm-1')?.readAt).toBe(later);

    expect(saveMissions(db, [mission('m-1', { stalled: true })])).toBe(true);
    expect(listMissions(db).find(({ id }) => id === 'm-1')?.stalled).toBe(true);
  });

  it('lists the newest first', () => {
    const db = openDatabase(':memory:');
    saveMissions(db, [
      mission('m-old', { startedAt: at(-2 * DAY) }),
      mission('m-new', { startedAt: at(-DAY) }),
    ]);
    expect(listMissions(db).map(({ id }) => id)).toEqual(['m-new', 'm-old']);
  });

  it('leaves out a row that cannot be read, rather than breaking every page', () => {
    const db = openDatabase(':memory:');
    saveMissions(db, [mission('m-1'), mission('m-2')]);
    db.prepare("UPDATE conductor_missions SET data = '{' WHERE id = 'm-2'").run();
    expect(listMissions(db).map(({ id }) => id)).toEqual(['m-1']);
  });
});

describe('findMissions', () => {
  it('reads only the missions named, and those in the states asked for, newest first', () => {
    const db = openDatabase(':memory:');
    saveMissions(db, [
      mission('m-1', { startedAt: at(-3 * DAY) }),
      mission('m-2', { state: 'completed', startedAt: at(-2 * DAY) }),
      mission('m-3', { state: 'failed', startedAt: at(-DAY) }),
      mission('m-4', { state: 'held' }),
    ]);
    const found = (filter: Parameters<typeof findMissions>[1]) =>
      findMissions(db, filter).map(({ id }) => id);
    expect(found({ ids: ['m-3', 'm-9'], states: ['running'] })).toEqual(['m-3', 'm-1']);
    expect(found({ states: ['held', 'completed'] })).toEqual(['m-4', 'm-2']);
    expect(found({ ids: ['m-2'] })).toEqual(['m-2']);
    expect(found({})).toEqual([]);
  });
});

describe('listCompletedMissions', () => {
  it('reads the missions that completed since a moment, and those that did not say when', () => {
    const db = openDatabase(':memory:');
    saveMissions(db, [
      mission('old', { state: 'completed', endedAt: at(-9 * DAY) }),
      mission('new', { state: 'completed', endedAt: at(-DAY) }),
      mission('newer', { state: 'completed', endedAt: at(-1000) }),
      mission('untimed', { state: 'completed', endedAt: null }),
      mission('failed', { state: 'failed', endedAt: at(-DAY) }),
      mission('running'),
    ]);
    expect(listCompletedMissions(db, at(-2 * DAY)).map(({ id }) => id)).toEqual([
      'newer',
      'new',
      'untimed',
    ]);
  });

  it('dates a mission by when its result ended, as Done does, and keeps one ended at the moment', () => {
    const db = openDatabase(':memory:');
    const result = (endedAt: string): Mission['result'] => ({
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
      endedAt,
      link: `${BASE}/missions/result`,
    });
    saveMissions(db, [
      // The team stopped last week, and its result was merged this week.
      mission('merged-late', {
        state: 'completed',
        endedAt: at(-9 * DAY),
        result: result(at(-DAY)),
      }),
      mission('at-the-moment', { state: 'completed', endedAt: at(-2 * DAY) }),
      mission('result-old', {
        state: 'completed',
        endedAt: at(-DAY),
        result: result(at(-9 * DAY)),
      }),
    ]);
    expect(listCompletedMissions(db, at(-2 * DAY)).map(({ id }) => id)).toEqual([
      'merged-late',
      'at-the-moment',
    ]);
  });
});

describe('listMissionTimes', () => {
  it("reads each mission's repository and times, gone ones too, and no progress from data it cannot read", () => {
    const db = openDatabase(':memory:');
    saveMissions(db, [
      mission('m-1', { lastProgressAt: at(-30 * 60_000) }),
      mission('m-2', {
        repo: 'rowan-vale/atlas-cli',
        startedAt: at(-2 * DAY),
        endedAt: at(-DAY),
        state: 'completed',
      }),
      mission('m-3', { repo: 'fernhill-labs/notes-engine', startedAt: at(-3 * DAY) }),
    ]);
    markGone(db, new Set(['m-1', 'm-2']));
    db.prepare("UPDATE conductor_missions SET data = 'not json' WHERE id = 'm-3'").run();
    expect(listMissionTimes(db)).toEqual([
      {
        repo: 'tidewater/harbor-api',
        startedAt: at(-60 * 60_000),
        endedAt: null,
        lastProgressAt: at(-30 * 60_000),
      },
      {
        repo: 'rowan-vale/atlas-cli',
        startedAt: at(-2 * DAY),
        endedAt: at(-DAY),
        lastProgressAt: null,
      },
      {
        repo: 'fernhill-labs/notes-engine',
        startedAt: at(-3 * DAY),
        endedAt: null,
        lastProgressAt: null,
      },
    ]);
  });
});

describe('touchMissions', () => {
  it('moves only the time of reading of missions read again as they were', () => {
    const db = openDatabase(':memory:');
    saveMissions(db, [mission('m-1'), mission('m-2')]);
    const later = at(15_000);
    expect(touchMissions(db, ['m-1', 'm-2'], later)).toBe(true);
    expect(listMissions(db).map(({ readAt }) => readAt)).toEqual([later, later]);
    expect(touchMissions(db, [], later)).toBe(true);
  });

  it('says so when one of them is not kept, or gone, so the list is saved in full', () => {
    const db = openDatabase(':memory:');
    saveMissions(db, [mission('m-1'), mission('m-2')]);
    expect(touchMissions(db, ['m-1', 'm-3'], at(15_000))).toBe(false);
    markGone(db, new Set(['m-1']));
    expect(touchMissions(db, ['m-1', 'm-2'], at(30_000))).toBe(false);
  });
});

describe('markGone', () => {
  it('marks the missions that had not ended and are no longer listed, and brings one back when it is', () => {
    const db = openDatabase(':memory:');
    saveMissions(db, [
      mission('m-running'),
      mission('m-held', { state: 'held' }),
      mission('m-odd', { state: 'unknown' }),
      mission('m-done', { state: 'completed', endedAt: at(-DAY) }),
      mission('m-listed'),
    ]);
    expect(markGone(db, new Set(['m-listed']))).toBe(3);
    const gone = () =>
      listMissions(db)
        .filter((one) => one.gone)
        .map(({ id }) => id)
        .sort();
    expect(gone()).toEqual(['m-held', 'm-odd', 'm-running']);
    // Already gone: not marked twice.
    expect(markGone(db, new Set(['m-listed']))).toBe(0);
    expect(openMissionIds(db)).toEqual(['m-listed']);

    expect(saveMissions(db, [mission('m-running')])).toBe(true);
    expect(gone()).toEqual(['m-held', 'm-odd']);
  });
});

describe('openMissionIds', () => {
  it('lists the missions whose team can change, those whose tree was read longest ago first', () => {
    const db = openDatabase(':memory:');
    saveMissions(db, [
      mission('m-a', { startedAt: at(-3 * DAY) }),
      mission('m-b', { startedAt: at(-2 * DAY), state: 'review' }),
      mission('m-c', { startedAt: at(-DAY), state: 'capped' }),
      mission('m-d', { state: 'failed' }),
      mission('m-e', { state: 'unknown' }),
    ]);
    saveTree(db, { mission: 'm-c', source: 'conductor', agents: [], readAt: at(-60_000) });
    saveTree(db, { mission: 'm-a', source: 'conductor', agents: [], readAt: at(-120_000) });
    expect(openMissionIds(db)).toEqual(['m-b', 'm-a', 'm-c']);
  });
});

describe('replaceAttention', () => {
  it('replaces everything that waits, and says when it is not what it was', () => {
    const db = openDatabase(':memory:');
    const first = [item('ap-2', { since: at(-60_000) }), item('ap-1')];
    expect(replaceAttention(db, first, NOW.toISOString())).toBe(true);
    expect(listAttention(db).map(({ id }) => id)).toEqual(['ap-1', 'ap-2']);
    expect(replaceAttention(db, [...first].reverse(), at(5000))).toBe(false);
    // The same again writes nothing at all.
    expect(
      db
        .prepare('SELECT DISTINCT read_at FROM conductor_attention')
        .all()
        .map((row) => row['read_at']),
    ).toEqual([NOW.toISOString()]);
    expect(replaceAttention(db, [item('ap-1')], at(10_000))).toBe(true);
    expect(listAttention(db).map(({ id }) => id)).toEqual(['ap-1']);
    expect(replaceAttention(db, [item('ap-1', { title: 'Approval: another' })], at(15_000))).toBe(
      true,
    );
    expect(replaceAttention(db, [], at(20_000))).toBe(true);
    expect(listAttention(db)).toEqual([]);
  });

  it('leaves out a row that cannot be read', () => {
    const db = openDatabase(':memory:');
    replaceAttention(db, [item('ap-1'), item('ap-2')], NOW.toISOString());
    db.prepare("UPDATE conductor_attention SET data = 'not json' WHERE id = 'ap-2'").run();
    expect(listAttention(db).map(({ id }) => id)).toEqual(['ap-1']);
  });
});

describe('saveTree', () => {
  it('keeps the last known team of a mission, and says when it changed', () => {
    const db = openDatabase(':memory:');
    const tree = {
      mission: 'm-1',
      source: 'manifest' as const,
      agents: [agent('lead'), agent('w-1', 'lead')],
      readAt: at(-60_000),
    };
    expect(getTree(db, 'm-1')).toBeNull();
    expect(saveTree(db, tree)).toBe(true);
    expect(getTree(db, 'm-1')).toEqual(tree);
    expect(saveTree(db, { ...tree, readAt: NOW.toISOString() })).toBe(false);
    expect(getTree(db, 'm-1')?.readAt).toBe(NOW.toISOString());
    expect(saveTree(db, { ...tree, source: 'conductor' })).toBe(true);
    expect(saveTree(db, { ...tree, source: 'conductor', agents: [agent('lead')] })).toBe(true);
    expect(listTrees(db).map(({ mission, agents }) => [mission, agents.length])).toEqual([
      ['m-1', 1],
    ]);
  });

  it('leaves out a tree that cannot be read', () => {
    const db = openDatabase(':memory:');
    saveTree(db, { mission: 'm-1', source: 'conductor', agents: [], readAt: NOW.toISOString() });
    saveTree(db, { mission: 'm-2', source: 'conductor', agents: [], readAt: NOW.toISOString() });
    db.prepare("UPDATE conductor_trees SET data = '[' WHERE mission = 'm-2'").run();
    expect(listTrees(db).map(({ mission }) => mission)).toEqual(['m-1']);
    expect(getTree(db, 'm-2')).toBeNull();
  });
});

describe('forgetConductorData', () => {
  it('forgets all a Conductor said, and nothing else', () => {
    const db = openDatabase(':memory:');
    expect(forgetConductorData(db)).toBe(false);
    saveMissions(db, [mission('m-1')]);
    saveTree(db, { mission: 'm-1', source: 'conductor', agents: [], readAt: NOW.toISOString() });
    replaceAttention(db, [item('ap-1')], NOW.toISOString());
    writeSyncState(db, META_KEY, { budgets: [], usage: [], waiting: 1 }, NOW);
    writeSyncState(db, SKIPPED_KEY, 2, NOW);
    writeSyncState(db, STATUS_KEY, 'kept', NOW);
    expect(forgetConductorData(db)).toBe(true);
    expect([listMissions(db), listTrees(db), listAttention(db)]).toEqual([[], [], []]);
    expect([readSyncState(db, META_KEY), readSyncState(db, SKIPPED_KEY)]).toEqual([null, null]);
    expect(readSyncState(db, STATUS_KEY)).toBe('kept');
  });
});

describe('removeOldConductorData', () => {
  it('drops missions long ended, and gone ones not read for a while, with their teams', () => {
    const db = openDatabase(':memory:');
    const daysAgo = (days: number) => at(-days * DAY);
    saveMissions(db, [
      mission('m-ancient', {
        state: 'completed',
        startedAt: daysAgo(KEEP_ENDED_DAYS + 2),
        endedAt: daysAgo(KEEP_ENDED_DAYS + 1),
      }),
      mission('m-old', {
        state: 'completed',
        startedAt: daysAgo(KEEP_ENDED_DAYS),
        endedAt: daysAgo(KEEP_ENDED_DAYS - 1),
      }),
      mission('m-ghost', { readAt: daysAgo(KEEP_GONE_DAYS + 1) }),
      mission('m-left', { readAt: daysAgo(KEEP_GONE_DAYS - 1) }),
      mission('m-open', { readAt: daysAgo(KEEP_GONE_DAYS + 1) }),
    ]);
    markGone(db, new Set(['m-open', 'm-ancient', 'm-old']));
    // A team of a mission no longer known, old and new.
    for (const [id, readAt] of [
      ['m-ancient', daysAgo(1)],
      ['m-ghost', daysAgo(1)],
      ['m-stray', daysAgo(KEEP_GONE_DAYS + 1)],
      ['m-fresh', daysAgo(1)],
    ] as const) {
      saveTree(db, { mission: id, source: 'manifest', agents: [], readAt });
    }

    expect(removeOldConductorData(db, NOW)).toBe(2);
    expect(listMissions(db).map(({ id }) => id)).toEqual(['m-left', 'm-open', 'm-old']);
    expect(listTrees(db).map(({ mission }) => mission)).toEqual(['m-fresh']);
  });

  it('keeps no more than the most missions, dropping the oldest first', () => {
    const db = openDatabase(':memory:');
    const many = Array.from({ length: MISSIONS_MAX + 2 }, (_, index) =>
      mission(`m-${String(index)}`, { startedAt: at(-(index + 1) * 60_000) }),
    );
    saveMissions(db, many);
    expect(removeOldConductorData(db, NOW)).toBe(2);
    const kept = listMissions(db).map(({ id }) => id);
    expect(kept).toHaveLength(MISSIONS_MAX);
    expect(kept).not.toContain(`m-${String(MISSIONS_MAX)}`);
    expect(kept).not.toContain(`m-${String(MISSIONS_MAX + 1)}`);
  });
});
