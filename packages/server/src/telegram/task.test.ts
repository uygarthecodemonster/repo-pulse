import type { Config } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { saveAgentEvent } from '../claude/live-store.js';
import { saveSession } from '../claude/session-store.js';
import { emptyTally } from '../claude/tally.js';
import { attentionItem, mission, seedConductor } from '../conductor/conductor.test-support.js';
import { defaultConfig } from '../config/schema.js';
import { clone, finding, repo } from '../data/data.test-support.js';
import { setItemState } from '../db/item-state.js';
import { openDatabase } from '../db/open.js';
import { setPause } from '../db/project-pauses.js';
import { readSyncState } from '../db/sync-state.js';
import { seedDemo } from '../demo/seed.js';
import { saveClone } from '../git/clone-store.js';
import { replaceRepos } from '../github/repo-store.js';
import { removeChecksExcept, saveCheck } from '../preflight/store.js';
import { TelegramError } from './client.js';
import type { TelegramCredentials } from './credentials.js';
import {
  alertKinds,
  createTelegramTask,
  CREDENTIALS_EVERY_MS,
  QUIET_AGAIN_MS,
  readTelegramStatus,
} from './task.js';

const CREDENTIALS = { token: '123456:not-a-real-token', chat: '4242' };
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** Monday 9 March 2026, half past nine. */
const MONDAY = Date.parse('2026-03-09T09:30:00.000Z');

type Telegram = Config['telegram'];
const settings = (changes: Partial<Telegram> = {}): Telegram => ({
  ...defaultConfig().telegram,
  enabled: true,
  digest: false,
  ...changes,
});

/** A cache, a clock that can be moved, and a Telegram that remembers what it was sent. */
function world(config: Telegram, start = MONDAY) {
  const db = openDatabase(':memory:');
  const clock = { at: start };
  const sent: string[] = [];
  const telegram = {
    credentials: CREDENTIALS as TelegramCredentials | null,
    fails: null as TelegramError | Error | null,
    asked: 0,
  };
  const tick = createTelegramTask({
    db,
    config,
    now: () => new Date(clock.at),
    timeZone: 'UTC',
    credentials: () => {
      telegram.asked++;
      return Promise.resolve(telegram.credentials);
    },
    send: (credentials, text) => {
      expect(credentials).toBe(telegram.credentials);
      if (telegram.fails !== null) return Promise.reject(telegram.fails);
      sent.push(text);
      return Promise.resolve();
    },
  });
  const later = async (ms: number) => {
    clock.at += ms;
    await tick();
  };
  return { db, clock, sent, telegram, tick, later, status: () => readTelegramStatus(db, true) };
}

/** Puts a secret into the uncommitted work of a clone. */
function leak(db: ReturnType<typeof openDatabase>, at: number, name = 'atlas-cli') {
  const folder = `/code/${name}`;
  saveClone(db, clone({ path: folder, name, repoId: `rowan-vale/${name}`, changed: 1 }));
  saveCheck(db, {
    clone: folder,
    stateKey: 'k',
    checkedAt: new Date(at).toISOString(),
    ok: true,
    findings: [finding()],
  });
}

/** Makes an agent wait in a clone since a moment. */
function wait(db: ReturnType<typeof openDatabase>, since: number, id = 'asking') {
  saveClone(db, clone({ path: '/code/atlas-cli', repoId: 'rowan-vale/atlas-cli' }));
  const lastAt = new Date(since - MINUTE).toISOString();
  saveSession(db, {
    file: `/claude/projects/x/${id}.jsonl`,
    id,
    size: 1,
    modifiedMs: 1,
    readTo: 1,
    withTitles: false,
    tally: {
      ...emptyTally(),
      cwd: '/code/atlas-cli',
      startedAt: new Date(since - HOUR).toISOString(),
      lastAt,
      last: 'tool-use',
      spans: [{ from: new Date(since - HOUR).toISOString(), to: lastAt, cwd: '/code/atlas-cli' }],
    },
  });
  saveAgentEvent(db, { event: 'waiting', session: id, cwd: '/code/atlas-cli' }, new Date(since));
}

describe('alertKinds', () => {
  it('is what the settings turn on, and nothing by default', () => {
    expect(alertKinds(settings())).toEqual([]);
    expect(
      alertKinds(settings({ alertSecrets: true, alertAgents: true, alertFailingCi: true })),
    ).toEqual(['secret', 'agent-waiting', 'mission-waiting', 'checks-failing', 'ci-failing']);
    expect(alertKinds(settings({ alertFailingCi: true }))).toEqual([
      'checks-failing',
      'ci-failing',
    ]);
  });
});

describe('alerts', () => {
  it('sends what begins to need the user, once', async () => {
    const { db, sent, tick, later, clock } = world(settings({ alertSecrets: true }));
    replaceRepos(db, [repo('rowan-vale/atlas-cli')]);
    await tick();
    expect(sent).toEqual([]);

    leak(db, clock.at);
    await later(MINUTE);
    expect(sent).toEqual([
      'repo-pulse · needs you now\n• A secret in uncommitted work · rowan-vale/atlas-cli',
    ]);
    // It is still there a minute later, and an hour later: that is not news.
    await later(MINUTE);
    await later(HOUR);
    await later(QUIET_AGAIN_MS);
    expect(sent).toHaveLength(1);
  });

  it('does not send what already needed the user when alerts were first turned on', async () => {
    const { db, sent, tick, later, clock } = world(settings({ alertSecrets: true }));
    leak(db, clock.at);
    await tick();
    await later(MINUTE);
    expect(sent).toEqual([]);
    // What comes after that is news.
    leak(db, clock.at, 'tinycron');
    await later(MINUTE);
    expect(sent).toHaveLength(1);
  });

  it('names no repository that is not public, unless that is turned on', async () => {
    const hidden = world(settings({ alertSecrets: true }));
    replaceRepos(hidden.db, [repo('rowan-vale/atlas-cli', { visibility: 'PRIVATE' })]);
    await hidden.tick();
    leak(hidden.db, hidden.clock.at);
    await hidden.later(MINUTE);
    expect(hidden.sent).toEqual([
      'repo-pulse · needs you now\n• A secret in uncommitted work · a private repository',
    ]);

    const named = world(settings({ alertSecrets: true, namePrivate: true }));
    replaceRepos(named.db, [repo('rowan-vale/atlas-cli', { visibility: 'PRIVATE' })]);
    await named.tick();
    leak(named.db, named.clock.at);
    await named.later(MINUTE);
    expect(named.sent[0]).toContain('· rowan-vale/atlas-cli');
  });

  it('sends only the kinds that are turned on, in one message when several begin together', async () => {
    const secrets = world(settings({ alertSecrets: true }));
    await secrets.tick();
    wait(secrets.db, secrets.clock.at);
    await secrets.later(MINUTE);
    expect(secrets.sent).toEqual([]);

    const both = world(settings({ alertSecrets: true, alertAgents: true }));
    replaceRepos(both.db, [repo('rowan-vale/atlas-cli')]);
    await both.tick();
    wait(both.db, both.clock.at);
    leak(both.db, both.clock.at);
    await both.later(MINUTE);
    expect(both.sent).toEqual([
      [
        'repo-pulse · 2 things need you now',
        '• A secret in uncommitted work · rowan-vale/atlas-cli',
        '• An agent is waiting for you · rowan-vale/atlas-cli',
      ].join('\n'),
    ]);
  });

  it('counts an agent that waits again as news, and a secret that stays as old', async () => {
    const { db, sent, tick, later, clock } = world(settings({ alertAgents: true }));
    await tick();
    wait(db, clock.at);
    await later(MINUTE);
    expect(sent).toHaveLength(1);
    // Answered, and half an hour later it asks again.
    clock.at += 30 * MINUTE;
    wait(db, clock.at);
    await later(MINUTE);
    expect(sent).toHaveLength(2);
  });

  it('counts what Conductor waits for as an agent that waits, and never names the mission', async () => {
    const { db, sent, tick, later, clock } = world(settings({ alertAgents: true }));
    await tick();
    const iso = (ms: number) => new Date(ms).toISOString();
    const start = clock.at;
    /** Conductor, read a moment ago, asks what was asked at each of these times. */
    const ask = (...since: number[]) => {
      seedConductor(db, {
        readAt: iso(clock.at + MINUTE),
        missions: [mission('m-1', iso(start), { name: 'Payments retry' })],
        attention: since.map((at, index) => attentionItem(`ap-${String(index)}`, iso(at))),
      });
    };
    ask(start);
    await later(MINUTE);
    expect(sent).toEqual(['repo-pulse · needs you now\n• Conductor is waiting for you']);
    // The same item, still waiting: not news.
    ask(start);
    await later(MINUTE);
    expect(sent).toHaveLength(1);
    // Another one in the same mission is.
    clock.at += 10 * MINUTE;
    ask(start, clock.at);
    await later(MINUTE);
    expect(sent).toHaveLength(2);
    // The newest is answered: the oldest was there all along, and is not news.
    ask(start);
    await later(MINUTE);
    expect(sent).toHaveLength(2);
    // Nor is it when the newest is asked again as it was.
    ask(start, clock.at - 2 * MINUTE);
    await later(MINUTE);
    expect(sent).toHaveLength(2);
    expect(sent.join('\n')).not.toContain('Payments retry');
  });

  it('never names the project Conductor works on, even where repositories may be named', async () => {
    const { db, sent, tick, later, clock } = world(
      settings({ alertAgents: true, namePrivate: true }),
    );
    await tick();
    const at = new Date(clock.at).toISOString();
    seedConductor(db, {
      readAt: new Date(clock.at + MINUTE).toISOString(),
      missions: [mission('m-1', at)],
      attention: [attentionItem('ap-0', at)],
    });
    await later(MINUTE);
    expect(sent).toEqual(['repo-pulse · needs you now\n• Conductor is waiting for you']);
  });

  it('is quiet about what comes back soon, and speaks again after a long absence', async () => {
    const { db, sent, tick, later, clock } = world(settings({ alertSecrets: true }));
    await tick();
    leak(db, clock.at);
    await later(MINUTE);
    removeChecksExcept(db, []);
    await later(MINUTE);
    // Back within the hour: the same trouble, not a new one.
    leak(db, clock.at);
    await later(HOUR);
    expect(sent).toHaveLength(1);

    removeChecksExcept(db, []);
    await later(MINUTE);
    await later(QUIET_AGAIN_MS + MINUTE);
    leak(db, clock.at);
    await later(MINUTE);
    expect(sent).toHaveLength(2);
  });

  it('leaves alone what the user put away on the page', async () => {
    const { db, sent, tick, later, clock } = world(settings({ alertSecrets: true }));
    await tick();
    setItemState(db, 'secret:/code/atlas-cli', null, new Date(clock.at));
    leak(db, clock.at);
    await later(MINUTE);
    expect(sent).toEqual([]);
  });

  it('tries again when a message did not get through', async () => {
    const { db, sent, tick, later, clock, telegram, status } = world(
      settings({ alertSecrets: true }),
    );
    await tick();
    leak(db, clock.at);
    telegram.fails = new TelegramError('Telegram could not be reached.', false);
    await later(MINUTE);
    expect(sent).toEqual([]);
    expect(status().state).toBe('unreachable');
    telegram.fails = null;
    await later(MINUTE);
    expect(sent).toHaveLength(1);
    expect(status()).toEqual({ state: 'ready', lastSentAt: new Date(clock.at).toISOString() });
  });
});

describe('the morning digest', () => {
  it('goes out once a day, when its time has come', async () => {
    const start = Date.parse('2026-03-09T07:30:00.000Z');
    const { db, sent, tick, later } = world(settings({ digest: true }), start);
    seedDemo(db, new Date(start), 'UTC');
    await tick();
    expect(sent).toEqual([]);

    await later(30 * MINUTE);
    expect(sent).toHaveLength(1);
    const lines = sent[0]?.split('\n') ?? [];
    expect(lines[0]).toBe('repo-pulse · Monday 9 March');
    expect(lines[2]).toBe('15 things need you, 4 of them now.');
    expect(lines).toContain("Can't wait");
    expect(lines).toContain('Unpushed work at risk');
    // The projects gone quiet are only counted, and none is named.
    expect(lines.at(-1)).toMatch(/, 1 project gone quiet\.$/);
    expect(sent[0]).not.toMatch(/has been quiet|ledger-lite|dotfiles/);
    // The project the demo set aside is left out, and its reason never sent.
    expect(sent[0]).not.toMatch(/infra|set aside|Waiting for the API freeze/);
    // The demo's private repositories are counted and never named.
    expect(sent[0]).toContain('a private repository');
    expect(sent[0]).not.toMatch(/harbor-api|homelab|backup_password|all\.yml/);

    await later(MINUTE);
    await later(3 * HOUR);
    expect(sent).toHaveLength(1);
    // The next morning brings the next one.
    await later(21 * HOUR);
    expect(sent).toHaveLength(2);
    expect(sent[1]?.split('\n')[0]).toBe('repo-pulse · Tuesday 10 March');
  });

  it('leaves out a project the user set aside, and never says why', async () => {
    const start = Date.parse('2026-03-09T08:00:00.000Z');
    const { db, sent, tick } = world(settings({ digest: true }), start);
    seedDemo(db, new Date(start), 'UTC');
    const reason = 'Waiting for the vendor contract';
    setPause(
      db,
      { repo: 'tidewater/harbor-web', reason, until: '2026-03-20', endsOnActivity: false },
      new Date(start),
    );
    await tick();
    expect(sent).toHaveLength(1);
    // Two of the demo's 15, one of them urgent, are harbor-web's.
    expect(sent[0]?.split('\n')[2]).toBe('13 things need you, 3 of them now.');
    expect(sent[0]).not.toContain(reason);
    expect(sent[0]).not.toContain('harbor-web');
  });

  it('is not sent again after a restart on the same day', async () => {
    const first = world(settings({ digest: true }), Date.parse('2026-03-09T08:10:00.000Z'));
    await first.tick();
    expect(first.sent).toEqual(['repo-pulse · Monday 9 March\n\nNothing needs you this morning.']);
    // The same cache, a new program.
    const sent: string[] = [];
    const again = createTelegramTask({
      db: first.db,
      config: settings({ digest: true }),
      now: () => new Date('2026-03-09T08:40:00.000Z'),
      timeZone: 'UTC',
      credentials: () => Promise.resolve(CREDENTIALS),
      send: (_, text) => Promise.resolve(void sent.push(text)),
    });
    await again();
    expect(sent).toEqual([]);
  });

  it('is sent later in the morning when it could not be sent at its time', async () => {
    const { sent, tick, later, telegram } = world(
      settings({ digest: true }),
      Date.parse('2026-03-09T08:00:00.000Z'),
    );
    telegram.fails = new TelegramError('Telegram answered with an error (502).', false);
    await tick();
    telegram.fails = null;
    await later(MINUTE);
    expect(sent).toHaveLength(1);
  });

  it('is not sent at all when it is turned off', async () => {
    const { sent, tick } = world(settings(), Date.parse('2026-03-09T08:10:00.000Z'));
    await tick();
    expect(sent).toEqual([]);
  });
});

describe('the weekly message', () => {
  it('goes out once, on Sunday evening', async () => {
    const saturday = Date.parse('2026-03-14T18:30:00.000Z');
    const { db, sent, tick, later } = world(settings({ weeklyReview: true }), saturday);
    seedDemo(db, new Date(saturday), 'UTC');
    await tick();
    expect(sent).toEqual([]);
    await later(23 * HOUR);
    expect(sent).toEqual([]);

    await later(HOUR);
    expect(sent).toHaveLength(1);
    const lines = sent[0]?.split('\n') ?? [];
    expect(lines[0]).toBe('repo-pulse · your week, 9–15 March');
    expect(lines).toContain('Worked on');
    expect(lines.some((line) => line.startsWith('To take into next week: '))).toBe(true);
    expect(sent[0]).not.toMatch(/harbor-api|homelab/);

    await later(HOUR);
    expect(sent).toHaveLength(1);
    // And the next one a week later.
    await later(7 * 24 * HOUR);
    expect(sent).toHaveLength(2);
  });

  it('goes out with the digest and an alert in one round, each as its own message', async () => {
    const sunday = Date.parse('2026-03-15T08:00:00.000Z');
    const { db, sent, tick, later, clock } = world(
      settings({ digest: true, digestTime: '18:00', weeklyReview: true, alertSecrets: true }),
      sunday,
    );
    await tick();
    clock.at = Date.parse('2026-03-15T18:00:00.000Z');
    leak(db, clock.at);
    await later(0);
    expect(sent.map((text) => text.split('\n')[0])).toEqual([
      'repo-pulse · needs you now',
      'repo-pulse · Sunday 15 March',
      'repo-pulse · your week, 9–15 March',
    ]);
  });
});

describe('the token and the chat', () => {
  it('are looked for once, and again only after a while when they are not there', async () => {
    const { sent, tick, later, telegram, status } = world(
      settings({ digest: true }),
      Date.parse('2026-03-09T08:00:00.000Z'),
    );
    telegram.credentials = null;
    expect(status()).toEqual({ state: 'waiting', lastSentAt: null });
    await tick();
    await later(MINUTE);
    expect(telegram.asked).toBe(1);
    expect(status().state).toBe('no-credentials');
    expect(sent).toEqual([]);

    telegram.credentials = CREDENTIALS;
    await later(CREDENTIALS_EVERY_MS);
    expect(telegram.asked).toBe(2);
    expect(sent).toHaveLength(1);
    // Found once, they are kept for as long as the program runs.
    await later(24 * HOUR);
    expect(telegram.asked).toBe(2);
  });

  it('are looked for again when Telegram does not accept them', async () => {
    const { sent, tick, later, telegram, status } = world(
      settings({ digest: true }),
      Date.parse('2026-03-09T08:00:00.000Z'),
    );
    telegram.fails = new TelegramError('Telegram did not accept the bot token.', true);
    await tick();
    expect(status().state).toBe('rejected');
    await later(MINUTE);
    expect(telegram.asked).toBe(1);
    // Looked for again, and still not accepted: it stays "not accepted".
    await later(CREDENTIALS_EVERY_MS);
    expect(telegram.asked).toBe(2);
    expect(status().state).toBe('rejected');

    telegram.fails = null;
    await later(CREDENTIALS_EVERY_MS);
    expect(sent).toHaveLength(1);
    expect(status().state).toBe('ready');
  });

  it('never reach the cache', async () => {
    const { db, tick, clock } = world(settings({ digest: true, alertSecrets: true }));
    await tick();
    leak(db, clock.at);
    clock.at = Date.parse('2026-03-10T08:00:00.000Z');
    await tick();
    const rows = db.prepare('SELECT key, value FROM sync_state').all();
    expect(rows.map((row) => String(row['key'])).sort()).toEqual([
      'telegram.alerts.seen',
      'telegram.digest.day',
      'telegram.lastSentAt',
      'telegram.state',
    ]);
    expect(JSON.stringify(rows)).not.toMatch(/not-a-real-token|4242/);
  });

  it('lets an error that is not Telegram’s through to the sync', async () => {
    const { tick, telegram } = world(
      settings({ digest: true }),
      Date.parse('2026-03-09T08:00:00.000Z'),
    );
    telegram.fails = new Error('the disk is full');
    await expect(tick()).rejects.toThrow('the disk is full');
  });
});

describe('readTelegramStatus', () => {
  it('is off when Telegram is turned off, whatever was remembered', async () => {
    const { db, tick } = world(settings({ digest: true }), Date.parse('2026-03-09T08:00:00.000Z'));
    await tick();
    expect(readTelegramStatus(db, true).state).toBe('ready');
    expect(readTelegramStatus(db, false)).toEqual({ state: 'off', lastSentAt: null });
    expect(readSyncState(db, 'telegram.digest.day')).toBe('2026-03-09');
  });
});
