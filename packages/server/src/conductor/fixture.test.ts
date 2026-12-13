import type { TreeAgentState } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/open.js';
import { seedDemo } from '../demo/seed.js';
import { fakeConductorState } from './fixture.js';
import { parseAttention, parseMeta, parseMissions, parseTree } from './schemas.js';

const NOW = new Date('2026-12-12T14:00:00.000Z');
const BASE = 'http://127.0.0.1:3000';
const MINUTE = 60_000;

/** The fixture as repo-pulse reads it, through the same checks as a real answer. */
function read(now = NOW) {
  const state = fakeConductorState(now);
  const wrap = (key: string, items: readonly unknown[]) => ({
    contract: 1,
    generatedAt: now.toISOString(),
    [key]: items,
  });
  const missions = parseMissions(wrap('missions', state.missions), BASE, now.toISOString());
  const attention = parseAttention(wrap('items', state.attention), BASE);
  const meta = parseMeta({ ...state.meta, contract: 1 });
  if (missions.kind !== 'ok' || attention.kind !== 'ok' || meta.kind !== 'ok') {
    throw new Error('the fixture should read as it is');
  }
  const trees = Object.fromEntries(
    Object.entries(state.trees).map(([id, agents]) => {
      const tree = parseTree(wrap('agents', agents), BASE, id);
      if (tree.kind !== 'ok' || tree.skipped > 0) throw new Error(`the tree of ${id} should read`);
      return [id, tree.value];
    }),
  );
  return { state, missions, attention, meta, trees };
}

describe('fakeConductorState', () => {
  it('reads cleanly, with nothing skipped', () => {
    const { missions, attention, meta } = read();
    expect([missions.skipped, attention.skipped, meta.skipped]).toEqual([0, 0, 0]);
    expect(missions.value).toHaveLength(7);
    expect(meta.value.waiting).toBe(attention.value.length);
  });

  it('is the same every time for the same moment', () => {
    expect(fakeConductorState(NOW)).toEqual(fakeConductorState(new Date(NOW.getTime())));
  });

  it('names only the demo’s own invented repositories', () => {
    const db = openDatabase(':memory:');
    seedDemo(db, NOW, 'UTC');
    const repos = new Set(
      db
        .prepare('SELECT id FROM repos')
        .all()
        .map((row) => String(row['id'])),
    );
    const { missions, attention } = read();
    for (const repo of [...missions.value, ...attention.value].map((item) => item.repo)) {
      expect(repos.has(repo), repo).toBe(true);
    }
    db.close();
  });

  it('holds what each part of the page needs to show', () => {
    const { missions, attention, trees } = read();
    const byName = new Map(missions.value.map((mission) => [mission.name, mission]));
    const at = (minutes: number) => new Date(NOW.getTime() + minutes * MINUTE).toISOString();

    // Payments retry: a lead, two specialists and four workers; a worker's approval brought by the lead, and a question.
    const payments = byName.get('Payments retry');
    expect(payments).toMatchObject({
      state: 'running',
      stalled: false,
      repo: 'tidewater/harbor-api',
    });
    const team = trees[payments?.id ?? ''] ?? [];
    expect([1, 2, 3].map((depth) => team.filter((agent) => agent.depth === depth).length)).toEqual([
      1, 2, 4,
    ]);
    const lead = team.find((agent) => agent.depth === 1);
    const waiting = attention.value.filter((item) => item.mission === payments?.id);
    expect(waiting.map((item) => item.kind)).toEqual(['approval', 'question']);
    expect(waiting[0]).toMatchObject({ askedBy: lead?.id, expiresAt: at(14) });
    expect(team.find((agent) => agent.id === waiting[0]?.agent)?.depth).toBe(3);

    expect(byName.get('Search index')).toMatchObject({
      state: 'running',
      stalled: false,
      repo: 'rowan-vale/notes-engine',
      progress: { agentsDone: 3, agentsTotal: 5 },
    });
    expect(byName.get('Timezone fixes')).toMatchObject({
      state: 'running',
      stalled: true,
      lastProgressAt: at(-25),
    });
    expect(byName.get('Docs pass')).toMatchObject({
      state: 'review',
      result: { outcome: 'ready_to_review', filesChanged: 9, checks: { passed: 12, failed: 0 } },
    });
    expect(byName.get('Fixture cleanup')).toMatchObject({
      state: 'capped',
      budgets: { spendUsd: { used: 10, limit: 10 }, spendEstimated: true },
    });
    expect(byName.get('Lint rules')).toMatchObject({
      state: 'completed',
      result: { outcome: 'merged', endedAt: at(-2 * 24 * 60) },
    });
    expect(byName.get('Cache warmup')).toMatchObject({
      state: 'failed',
      endedAt: at(-3 * 24 * 60),
      result: { reason: 'lead_failed' },
    });

    const kinds = new Map(attention.value.map((item) => [item.mission, item.kind]));
    expect(kinds.get(byName.get('Docs pass')?.id ?? '')).toBe('review');
    expect(kinds.get(byName.get('Fixture cleanup')?.id ?? '')).toBe('capped');
    expect(kinds.get(byName.get('Cache warmup')?.id ?? '')).toBe('failed');
    for (const item of attention.value) {
      expect(
        byName.get(missions.value.find((mission) => mission.id === item.mission)?.name ?? ''),
      ).toBeDefined();
    }
    for (const mission of missions.value) expect(trees[mission.id]).toBeDefined();
  });

  it('counts each team’s agents as its tree shows them', () => {
    const { missions, meta, trees } = read();
    // The states that hold a live slot: running, or waiting for an answer to something it asked.
    const live = new Set<TreeAgentState>(['working', 'approval', 'stuck']);
    let allLive = 0;
    for (const mission of missions.value) {
      const team = trees[mission.id] ?? [];
      const states = team.map((agent) => agent.state);
      const holding = states.filter((state) => live.has(state)).length;
      expect(mission.progress, mission.name).toMatchObject({
        agentsDone: states.filter((state) => state === 'done').length,
        agentsTotal: team.length,
      });
      if (mission.budgets.agents !== null) {
        expect(mission.budgets.agents.used, mission.name).toBe(team.length);
      }
      if (mission.budgets.depth !== null) {
        expect(mission.budgets.depth.used, mission.name).toBe(
          Math.max(...team.map((agent) => agent.depth)),
        );
      }
      if (mission.budgets.liveAgents !== null) {
        expect(mission.budgets.liveAgents.used, mission.name).toBe(holding);
        // An agent queues only for a slot, so a team with one queued has none free.
        if (states.includes('queued')) {
          expect(mission.budgets.liveAgents.limit, mission.name).toBe(holding);
        }
      }
      allLive += holding;
    }
    expect(meta.value.budgets.find((budget) => budget.name === 'liveAgents')?.used).toBe(allLive);

    // Ready to review: the writer is done, and its lead waits for the operator.
    const docs = missions.value.find((mission) => mission.name === 'Docs pass');
    expect(docs?.progress).toMatchObject({ agentsDone: 1, agentsTotal: 2 });
    expect(trees[docs?.id ?? '']?.map((agent) => agent.state)).toEqual(['review', 'done']);
  });
});
