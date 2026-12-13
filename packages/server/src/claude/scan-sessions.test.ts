import { mkdirSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../db/open.js';
import {
  answer,
  at,
  ClaudeDir,
  prompt,
  SECRET_ANSWER,
  SECRET_PROMPT,
} from './claude.test-support.js';
import { scanSessions, transcriptFiles } from './scan-sessions.js';
import {
  countUnrecognised,
  getSession,
  listSessionFolders,
  listSessions,
  removeSessionsBefore,
  saveSession,
} from './session-store.js';
import { emptyTally } from './tally.js';

let claude: ClaudeDir;
beforeEach(() => {
  claude = new ClaudeDir();
});
afterEach(() => {
  claude.remove();
});

const EVER = new Date(0);
const options = () => ({ dir: claude.root, titles: false });

describe('scanSessions', () => {
  it('finds the transcripts of sessions, and not what lies deeper or beside them', async () => {
    const one = claude.write([prompt()], 'one', '-work-harbor-web');
    const two = claude.write([prompt()], 'two', '-work-tide-api');
    const project = path.dirname(one);
    mkdirSync(path.join(project, 'one', 'subagents'), { recursive: true });
    writeFileSync(path.join(project, 'one', 'subagents', 'agent-1.jsonl'), `${prompt()}\n`);
    writeFileSync(path.join(project, 'notes.md'), 'not a transcript');
    writeFileSync(path.join(claude.root, 'projects', 'stray.jsonl'), `${prompt()}\n`);
    expect(await transcriptFiles(claude.root)).toEqual([one, two]);
    expect(await transcriptFiles(path.join(claude.root, 'nowhere'))).toEqual([]);
  });

  it('reads every session once, and afterwards only the ones that changed', async () => {
    const db = openDatabase(':memory:');
    claude.write([prompt({ at: at(0) }), answer({ at: at(1) })], 'one');
    claude.write([prompt({ at: at(5), cwd: '/work/tide-api' })], 'two', '-work-tide-api');

    expect(await scanSessions(db, options())).toEqual({ found: 2, read: 2, failed: 0 });
    expect(await scanSessions(db, options())).toEqual({ found: 2, read: 0, failed: 0 });
    expect(listSessions(db, EVER).map((session) => [session.id, session.tally.turns])).toEqual([
      ['two', 1],
      ['one', 1],
    ]);

    claude.append(`${prompt({ at: at(9) })}\n`, 'one');
    expect(await scanSessions(db, options())).toEqual({ found: 2, read: 1, failed: 0 });
    const one = listSessions(db, EVER)[0];
    expect(one).toMatchObject({ id: 'one', tally: { turns: 2, lastAt: at(9), last: 'prompt' } });
    expect(one?.readTo).toBe(one?.size);
  });

  it('keeps nothing in the cache that a person or an agent wrote', async () => {
    const db = openDatabase(':memory:');
    claude.write([prompt({ at: at(0) }), answer({ at: at(1) })]);
    await scanSessions(db, options());
    const rows = JSON.stringify(db.prepare('SELECT * FROM agent_sessions').all());
    expect(rows).not.toContain(SECRET_PROMPT);
    expect(rows).not.toContain(SECRET_ANSWER);
    expect(rows).toContain('harbor-web');
  });

  it('notices a change that left the size as it was', async () => {
    const db = openDatabase(':memory:');
    const file = claude.write([prompt({ at: at(0) })]);
    await scanSessions(db, options());
    claude.write([prompt({ at: at(7) })]);
    const later = new Date(statSync(file).mtimeMs + 5000);
    utimesSync(file, later, later);
    expect(await scanSessions(db, options())).toMatchObject({ read: 1 });
    // Read on from where it stopped: nothing was added, so nothing is counted twice.
    expect(listSessions(db, EVER)[0]?.tally.turns).toBe(1);
  });

  it('reads a session again from its start when titles are turned on or off', async () => {
    const db = openDatabase(':memory:');
    claude.write([
      JSON.stringify({ type: 'custom-title', customTitle: 'Search' }),
      prompt({ at: at(0) }),
    ]);
    await scanSessions(db, options());
    expect(listSessions(db, EVER)[0]?.tally.title).toBeNull();

    expect(await scanSessions(db, { dir: claude.root, titles: true })).toMatchObject({ read: 1 });
    expect(listSessions(db, EVER)[0]?.tally).toMatchObject({ title: 'Search', turns: 1 });

    expect(await scanSessions(db, options())).toMatchObject({ read: 1 });
    expect(JSON.stringify(db.prepare('SELECT * FROM agent_sessions').all())).not.toContain(
      'Search',
    );
  });

  it('says how many files held nothing it could read, without failing', async () => {
    const db = openDatabase(':memory:');
    claude.write(['{"kind":"a format from the future"}', 'not json'], 'future');
    claude.write([], 'empty');
    claude.write([prompt({ at: at(0) })], 'known');
    expect(await scanSessions(db, options())).toEqual({ found: 3, read: 3, failed: 0 });
    expect(countUnrecognised(db)).toBe(1);
    expect(listSessions(db, EVER).map((session) => session.id)).toEqual(['known']);
  });

  it('counts a session that could not be read, and goes on with the others', async () => {
    const db = openDatabase(':memory:');
    claude.write([prompt({ at: at(0) })], 'first');
    claude.write([prompt({ at: at(1) })], 'second');
    const prepare = db.prepare.bind(db);
    let failed = false;
    db.prepare = (sql: string) => {
      if (!failed && sql.includes('WHERE file = ?')) {
        failed = true;
        throw new Error('disk trouble');
      }
      return prepare(sql);
    };
    expect(await scanSessions(db, options())).toEqual({ found: 2, read: 1, failed: 1 });
    // The one that failed is read the next time.
    expect(await scanSessions(db, options())).toEqual({ found: 2, read: 1, failed: 0 });
  });
});

describe('the session store', () => {
  const stored = (file: string, id: string, lastAt: string | null) => ({
    file,
    id,
    size: 10,
    modifiedMs: 20,
    readTo: 10,
    withTitles: false,
    tally: { ...emptyTally(), lastAt, turns: 3 },
  });

  it('gives back what was saved', () => {
    const db = openDatabase(':memory:');
    const session = stored('/claude/projects/a/one.jsonl', 'one', at(0));
    saveSession(db, session);
    expect(getSession(db, session.file)).toEqual(session);
    expect(getSession(db, '/elsewhere')).toBeNull();
  });

  it('lists a session once when its file is in two places, and only the ones since a time', () => {
    const db = openDatabase(':memory:');
    saveSession(db, stored('/claude/projects/a/one.jsonl', 'one', at(0)));
    saveSession(db, stored('/claude/projects/b/one.jsonl', 'one', at(9)));
    saveSession(db, stored('/claude/projects/a/two.jsonl', 'two', at(5)));
    expect(listSessions(db, EVER).map((session) => [session.id, session.tally.lastAt])).toEqual([
      ['one', at(9)],
      ['two', at(5)],
    ]);
    expect(listSessions(db, new Date(at(6))).map((session) => session.id)).toEqual(['one']);
  });

  it('forgets sessions that ended long ago', () => {
    const db = openDatabase(':memory:');
    saveSession(db, stored('/a/one.jsonl', 'one', at(0)));
    saveSession(db, stored('/a/two.jsonl', 'two', at(30)));
    expect(removeSessionsBefore(db, new Date(at(10)))).toBe(1);
    expect(listSessions(db, EVER).map((session) => session.id)).toEqual(['two']);
  });

  it('lists where sessions worked, without the rest of their tally', () => {
    const db = openDatabase(':memory:');
    saveSession(db, {
      ...stored('/a/one.jsonl', 'one', at(9)),
      tally: { ...emptyTally(), lastAt: at(9), cwd: '/work/harbor-web' },
    });
    saveSession(db, stored('/a/two.jsonl', 'two', at(5)));
    saveSession(db, stored('/a/old.jsonl', 'old', at(0)));
    db.prepare(
      `INSERT INTO agent_sessions (file, id, size, modified_ms, read_to, with_titles, last_at, tally)
       VALUES ('/a/x.jsonl', 'x', 1, 1, 1, 0, ?, 'not json')`,
    ).run(at(7));
    expect(listSessionFolders(db, new Date(at(1)))).toEqual([
      { id: 'one', cwd: '/work/harbor-web', lastAt: at(9) },
      { id: 'x', cwd: null, lastAt: at(7) },
      { id: 'two', cwd: null, lastAt: at(5) },
    ]);
  });

  it('reads a row it cannot understand as an empty session', () => {
    const db = openDatabase(':memory:');
    db.prepare(
      `INSERT INTO agent_sessions (file, id, size, modified_ms, read_to, with_titles, last_at, tally)
       VALUES ('/a/x.jsonl', 'x', 1, 1, 1, 0, ?, 'not json')`,
    ).run(at(0));
    expect(listSessions(db, EVER)[0]?.tally).toEqual(emptyTally());
  });
});
