import type { AgentEvent, AgentMark } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { saveSession } from '../claude/session-store.js';
import { emptyTally } from '../claude/tally.js';
import { openDatabase } from '../db/open.js';
import { readSyncState, writeSyncState } from '../db/sync-state.js';
import {
  FOREIGN_SESSIONS_KEY,
  FOREIGN_SESSIONS_MAX,
  listMarks,
  markedMissions,
  markSessionFolders,
  missionOfMark,
  noteForeignSession,
  removeMarksBefore,
  takeMarks,
} from './marks.js';
import { FOREIGN_MARKS_KEY, readConductorStatus } from './status.js';

const NOW = new Date('2026-12-12T14:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const at = (ms: number) => new Date(NOW.getTime() + ms);
const HOME = '/home/rowan/.conductor';
const WORKTREE = `${HOME}/worktrees/ledger-api/m-7f3a/adapter-refunds`;

/** What the hook found in the environment of one of Conductor's agents. Invented values. */
const MARK: AgentMark = {
  contract: 1,
  mission: 'm-7f3a',
  agent: 'a-0c41',
  parent: 'a-09be',
  depth: 3,
  name: 'adapter-refunds',
  project: 'fernhill-labs/ledger-api',
};

function event(changes: Partial<AgentEvent> = {}): AgentEvent {
  return { event: 'active', session: 's-1', cwd: WORKTREE, ...changes };
}

describe('takeMarks', () => {
  it('keeps the marks the hook brought, with the project’s short name from the worktree', () => {
    const db = openDatabase(':memory:');
    takeMarks(db, event({ conductor: MARK }), HOME, NOW);
    expect(listMarks(db)).toEqual(
      new Map([
        [
          's-1',
          {
            session: 's-1',
            source: 'hook',
            mission: 'm-7f3a',
            agent: 'a-0c41',
            parent: 'a-09be',
            depth: 3,
            name: 'adapter-refunds',
            project: 'fernhill-labs/ledger-api',
            slug: 'ledger-api',
            at: NOW.toISOString(),
          },
        ],
      ]),
    );
  });

  it('lets the latest valid marks win, and an event without marks leave them be', () => {
    const db = openDatabase(':memory:');
    takeMarks(db, event({ conductor: MARK }), HOME, NOW);
    takeMarks(db, event({ conductor: { ...MARK, mission: 'm-9b20' }, cwd: null }), HOME, at(1000));
    expect(listMarks(db).get('s-1')).toMatchObject({
      source: 'hook',
      mission: 'm-9b20',
      slug: null,
      at: at(1000).toISOString(),
    });
    // No marks, marks that could not be read, or no mission: what the hook said before stands.
    takeMarks(db, event(), HOME, at(2000));
    takeMarks(db, event({ conductor: null }), HOME, at(3000));
    takeMarks(db, event({ conductor: { ...MARK, mission: null } }), HOME, at(4000));
    expect(listMarks(db).get('s-1')).toMatchObject({ source: 'hook', mission: 'm-9b20' });
  });

  it('lets the worktree say the team of a session the hook did not mark', () => {
    const db = openDatabase(':memory:');
    takeMarks(db, event(), HOME, NOW);
    expect(listMarks(db).get('s-1')).toEqual({
      session: 's-1',
      source: 'folder',
      mission: 'm-7f3a',
      agent: null,
      parent: null,
      depth: null,
      name: 'adapter-refunds',
      project: null,
      slug: 'ledger-api',
      at: NOW.toISOString(),
    });
    // The hook's marks then take its place.
    takeMarks(db, event({ conductor: MARK }), HOME, at(1000));
    expect(listMarks(db).get('s-1')).toMatchObject({ source: 'hook', agent: 'a-0c41' });
  });

  it('marks nothing outside Conductor’s worktrees, or without its home', () => {
    const db = openDatabase(':memory:');
    takeMarks(db, event({ cwd: '/home/rowan/code/ledger-api' }), HOME, NOW);
    takeMarks(db, event({ session: 's-2', cwd: null }), HOME, NOW);
    takeMarks(db, event({ session: 's-3' }), '', NOW);
    expect(listMarks(db).size).toBe(0);
  });

  it('keeps no marks of another contract, and counts each such session once', () => {
    const db = openDatabase(':memory:');
    // Its worktree spoke first.
    takeMarks(db, event(), HOME, NOW);
    const foreign = event({ conductor: { ...MARK, contract: 2 } });
    takeMarks(db, foreign, HOME, at(1000));
    takeMarks(db, foreign, HOME, at(2000));
    takeMarks(db, event({ session: 's-2', conductor: { ...MARK, contract: 0 } }), HOME, at(3000));
    expect(listMarks(db).size).toBe(0);
    expect(readSyncState(db, FOREIGN_MARKS_KEY)).toBe(2);
    expect(readConductorStatus(db, '').foreignMarks).toBe(2);
    // Nor does its worktree mark it later.
    takeMarks(db, event(), HOME, at(4000));
    expect(
      markSessionFolders(db, HOME, [{ id: 's-1', cwd: WORKTREE, lastAt: at(5000).toISOString() }]),
    ).toBe(0);
    expect(listMarks(db).size).toBe(0);
  });
  it('takes marks whose contract version is unreadable as another contract’s', () => {
    const db = openDatabase(':memory:');
    takeMarks(db, event(), HOME, NOW);
    takeMarks(db, event({ conductor: null }), HOME, at(1000));
    takeMarks(db, event(), HOME, at(2000));
    expect(listMarks(db).size).toBe(0);
    expect(readSyncState(db, FOREIGN_MARKS_KEY)).toBe(1);
  });
});

describe('noteForeignSession', () => {
  it('remembers a bounded number of sessions, and counts on from a count it cannot read', () => {
    const db = openDatabase(':memory:');
    writeSyncState(
      db,
      FOREIGN_SESSIONS_KEY,
      Array.from({ length: FOREIGN_SESSIONS_MAX }, (_, index) => `old-${index}`),
      NOW,
    );
    writeSyncState(db, FOREIGN_MARKS_KEY, 'many', NOW);
    expect(noteForeignSession(db, 'new', NOW)).toBe(true);
    expect(noteForeignSession(db, 'new', NOW)).toBe(false);
    const kept = readSyncState(db, FOREIGN_SESSIONS_KEY) as string[];
    expect(kept).toHaveLength(FOREIGN_SESSIONS_MAX);
    expect(kept.at(-1)).toBe('new');
    expect(kept[0]).toBe('old-1');
    expect(readSyncState(db, FOREIGN_MARKS_KEY)).toBe(1);
  });
});

describe('markSessionFolders', () => {
  it('marks sessions read from transcripts by their worktree, once', () => {
    const db = openDatabase(':memory:');
    const sessions = [
      { id: 's-1', cwd: WORKTREE, lastAt: NOW.toISOString() },
      { id: 's-2', cwd: '/home/rowan/code/ledger-api', lastAt: NOW.toISOString() },
      { id: 's-3', cwd: WORKTREE, lastAt: null },
    ];
    expect(markSessionFolders(db, HOME, sessions)).toBe(1);
    expect(markSessionFolders(db, HOME, sessions)).toBe(0);
    expect(markSessionFolders(db, '', sessions)).toBe(0);
    expect([...listMarks(db).keys()]).toEqual(['s-1']);
    // A session that moved on to another agent's worktree.
    const moved = `${HOME}/worktrees/ledger-api/m-7f3a/lead`;
    expect(
      markSessionFolders(db, HOME, [{ id: 's-1', cwd: moved, lastAt: NOW.toISOString() }]),
    ).toBe(1);
    expect(listMarks(db).get('s-1')?.name).toBe('lead');
  });

  it('leaves the hook’s marks alone', () => {
    const db = openDatabase(':memory:');
    takeMarks(db, event({ conductor: MARK }), HOME, NOW);
    const other = `${HOME}/worktrees/ledger-api/m-0000/lead`;
    expect(
      markSessionFolders(db, HOME, [{ id: 's-1', cwd: other, lastAt: at(1000).toISOString() }]),
    ).toBe(0);
    expect(listMarks(db).get('s-1')).toMatchObject({ source: 'hook', mission: 'm-7f3a' });
  });
});

describe('reading marks', () => {
  it('lists the marks of a few sessions, and the missions marked lately', () => {
    const db = openDatabase(':memory:');
    takeMarks(db, event({ session: 's-1', conductor: MARK }), HOME, at(-10 * DAY));
    takeMarks(
      db,
      event({ session: 's-2', conductor: { ...MARK, mission: 'm-9b20' } }),
      HOME,
      at(-2 * DAY),
    );
    takeMarks(db, event({ session: 's-3' }), HOME, at(-DAY));
    expect([...listMarks(db, ['s-2', 's-9']).keys()]).toEqual(['s-2']);
    expect(markedMissions(db, at(-7 * DAY))).toEqual(['m-7f3a', 'm-9b20']);
    expect(markedMissions(db, at(-30 * DAY))).toEqual(['m-7f3a', 'm-9b20']);
    expect(markedMissions(db, NOW)).toEqual([]);
    const mark = listMarks(db).get('s-2');
    expect(mark && missionOfMark(mark)).toEqual({
      id: 'm-9b20',
      agent: 'a-0c41',
      parent: 'a-09be',
      name: 'adapter-refunds',
      depth: 3,
    });
  });
});

describe('removeMarksBefore', () => {
  it('forgets the marks of forgotten sessions, and keeps those whose transcript is kept', () => {
    const db = openDatabase(':memory:');
    takeMarks(db, event({ session: 'gone', conductor: MARK }), HOME, at(-400 * DAY));
    takeMarks(db, event({ session: 'kept', conductor: MARK }), HOME, at(-400 * DAY));
    takeMarks(db, event({ session: 'recent', conductor: MARK }), HOME, at(-DAY));
    saveSession(db, {
      file: '/claude/projects/x/kept.jsonl',
      id: 'kept',
      size: 1,
      modifiedMs: 1,
      readTo: 1,
      withTitles: false,
      tally: { ...emptyTally(), lastAt: NOW.toISOString() },
    });
    expect(removeMarksBefore(db, at(-372 * DAY))).toBe(1);
    expect([...listMarks(db).keys()].sort()).toEqual(['kept', 'recent']);
  });
});
