import { describe, expect, it } from 'vitest';
import {
  attentionItem,
  CONDUCTOR_URL,
  type ConductorCache,
  mission,
  seedConductor,
  treeAgent,
} from '../conductor/conductor.test-support.js';
import { defaultConfig } from '../config/schema.js';
import { configView, writeConfigView } from '../config/view.js';
import { setItemState } from '../db/item-state.js';
import { openDatabase } from '../db/open.js';
import { isLive, LIVE_FOR_MS } from './conductor.js';
import { NOW } from './data.test-support.js';
import { loadNeeds, loadNeedsList } from './load-needs.js';

const MINUTE = 60_000;
const at = (minutes: number) => new Date(NOW.getTime() + minutes * MINUTE).toISOString();

/** A cache in which Conductor, read at `readAt`, has a team that asks something and one that stalled. */
function cache(
  readAt = at(0),
  state: 'connected' | 'not-running' = 'connected',
  changes: Partial<ConductorCache> = {},
) {
  const db = openDatabase(':memory:');
  seedConductor(db, {
    readAt,
    state,
    missions: [
      mission('m-1', readAt, { name: 'Payments retry' }),
      mission('m-2', readAt, {
        name: 'Timezone fixes',
        repo: 'rowan-vale/tinycron',
        stalled: true,
        lastProgressAt: at(-25),
      }),
    ],
    attention: [
      attentionItem('ap-1', at(-3), { agent: 'a-2', askedBy: 'a-1', expiresAt: at(14) }),
      attentionItem('ap-0', at(-40), { expiresAt: at(-2) }),
    ],
    trees: { 'm-1': [treeAgent('a-1', null, 'lead'), treeAgent('a-2', 'a-1', 'refunds')] },
    ...changes,
  });
  return db;
}

describe('isLive', () => {
  it('is connected and read at most two minutes ago', () => {
    const read = (minutesAgo: number) => at(-minutesAgo);
    expect(isLive({ state: 'connected', readAt: read(0) }, NOW)).toBe(true);
    expect(isLive({ state: 'connected', readAt: at(-LIVE_FOR_MS / MINUTE) }, NOW)).toBe(true);
    expect(isLive({ state: 'connected', readAt: read(2.1) }, NOW)).toBe(false);
    expect(isLive({ state: 'connected', readAt: null }, NOW)).toBe(false);
    expect(isLive({ state: 'not-running', readAt: read(0) }, NOW)).toBe(false);
    expect(isLive({ state: 'off', readAt: null }, NOW)).toBe(false);
  });
});

describe('what Conductor waits for, from the cache', () => {
  it('is among the needs while Conductor is live, with the names its tree gives', () => {
    const db = cache();
    const needs = loadNeeds(db, NOW, 'Europe/Amsterdam');
    expect(needs.map((need) => need.id)).toEqual(['mission-waiting:m-1', 'mission-stalled:m-2']);
    expect(needs[0]).toMatchObject({
      title: 'Approval waiting in Payments retry',
      evidence: 'Approval: a shell command. For refunds, through lead.',
      // On the user's clock, which the caller names.
      risk: 'Denied at 11:14 if unanswered.',
      primary: { target: `${CONDUCTOR_URL}/attention/ap-1` },
    });
    expect(needs[1]).toMatchObject({ repo: 'rowan-vale/tinycron', since: at(-25) });
    db.close();
  });

  it('is nothing once the last good read is more than two minutes old', () => {
    const db = cache(at(-3));
    expect(loadNeeds(db, NOW, 'UTC')).toEqual([]);
    db.close();
  });

  it('is nothing while Conductor is not connected, whatever the cache still holds', () => {
    const db = cache(at(0), 'not-running');
    expect(loadNeeds(db, NOW, 'UTC')).toEqual([]);
    db.close();
  });

  it('is nothing when the integration is off', () => {
    const db = cache();
    db.prepare("DELETE FROM sync_state WHERE key = 'config.view'").run();
    expect(loadNeeds(db, NOW, 'UTC')).toEqual([]);
    db.close();
  });

  it('raises no stalled team while Conductor holds everything or its kill switch was used', () => {
    for (const held of [{ onHold: true }, { killed: true }]) {
      const db = cache(at(0), 'connected', held);
      expect(loadNeeds(db, NOW, 'UTC').map((need) => need.id)).toEqual(['mission-waiting:m-1']);
      db.close();
    }
  });

  it('raises no stalled team that Conductor no longer lists', () => {
    const db = cache(at(0), 'connected', {
      missions: [
        mission('m-1', at(0), { name: 'Payments retry' }),
        mission('m-2', at(0), { stalled: true, lastProgressAt: at(-25), gone: true }),
      ],
    });
    expect(loadNeeds(db, NOW, 'UTC').map((need) => need.id)).toEqual(['mission-waiting:m-1']);
    db.close();
  });

  it('is nothing once Conductor is set to another address, until that one is read', () => {
    const db = cache();
    const config = defaultConfig();
    config.conductor.url = 'http://127.0.0.1:3999';
    writeConfigView(db, configView(config), NOW);
    expect(loadNeeds(db, NOW, 'UTC')).toEqual([]);
    db.close();
  });

  it('can be put away like any need, and filtered by repository', () => {
    const db = cache();
    setItemState(db, 'mission-waiting:m-1', null, NOW);
    const list = loadNeedsList(db, NOW, 'tidewater/harbor-api', 'UTC');
    expect(list.needs).toEqual([]);
    expect(list.hidden.map((entry) => entry.need.id)).toEqual(['mission-waiting:m-1']);
    db.close();
  });
});
