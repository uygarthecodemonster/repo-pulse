import { describe, expect, it } from 'vitest';
import { NOW } from '../data/data.test-support.js';
import { openDatabase } from './open.js';
import { clearPause, listPauses, setPause } from './project-pauses.js';

describe('project pauses', () => {
  it('keeps a break, replaces it when set again and forgets it when ended', () => {
    const db = openDatabase(':memory:');
    const later = new Date(NOW.getTime() + 60_000);
    setPause(
      db,
      {
        repo: 'tidewater/harbor-api',
        reason: 'Waiting',
        until: '2026-03-19',
        endsOnActivity: true,
      },
      NOW,
    );
    setPause(
      db,
      {
        repo: 'local:/code/scratch',
        reason: 'Done for now',
        until: '2026-04-01',
        endsOnActivity: false,
      },
      NOW,
    );
    setPause(
      db,
      { repo: 'tidewater/harbor-api', reason: 'Later', until: '2026-03-20', endsOnActivity: false },
      later,
    );
    expect(listPauses(db)).toEqual([
      {
        repo: 'local:/code/scratch',
        reason: 'Done for now',
        until: '2026-04-01',
        endsOnActivity: false,
        since: NOW.toISOString(),
      },
      {
        repo: 'tidewater/harbor-api',
        reason: 'Later',
        until: '2026-03-20',
        endsOnActivity: false,
        since: later.toISOString(),
      },
    ]);
    expect(clearPause(db, 'tidewater/harbor-api')).toBe(true);
    expect(clearPause(db, 'tidewater/harbor-api')).toBe(false);
    expect(listPauses(db).map((pause) => pause.repo)).toEqual(['local:/code/scratch']);
  });
});
