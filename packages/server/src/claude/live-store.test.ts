import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/open.js';
import { listAgentEvents, LIVE_DAYS, saveAgentEvent } from './live-store.js';

const NOW = new Date('2026-03-09T10:00:00.000Z');
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

describe('what hooks last said', () => {
  it('keeps the latest event of each session, newest first', () => {
    const db = openDatabase(':memory:');
    saveAgentEvent(db, { event: 'started', session: 'one', cwd: '/work/harbor-web' }, NOW);
    saveAgentEvent(db, { event: 'waiting', session: 'two', cwd: null }, later(1));
    const saved = saveAgentEvent(
      db,
      { event: 'stopped', session: 'one', cwd: '/work/harbor-web' },
      later(2),
    );
    expect(saved).toEqual({
      event: 'stopped',
      session: 'one',
      cwd: '/work/harbor-web',
      at: later(2).toISOString(),
    });
    expect(listAgentEvents(db)).toEqual([
      saved,
      { event: 'waiting', session: 'two', cwd: null, at: later(1).toISOString() },
    ]);
  });

  it('forgets what was said long ago', () => {
    const db = openDatabase(':memory:');
    saveAgentEvent(db, { event: 'waiting', session: 'old', cwd: null }, NOW);
    saveAgentEvent(
      db,
      { event: 'active', session: 'new', cwd: null },
      later(LIVE_DAYS * 24 * 60 + 1),
    );
    expect(listAgentEvents(db).map((event) => event.session)).toEqual(['new']);
  });
});
