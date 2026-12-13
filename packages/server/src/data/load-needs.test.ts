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
import { setPause } from '../db/project-pauses.js';
import { saveClone } from '../git/clone-store.js';
import { saveCommits } from '../github/commit-store.js';
import { replaceRepos } from '../github/repo-store.js';
import { saveWork } from '../github/work-store.js';
import { isLive, LIVE_FOR_MS } from './conductor.js';
import { agent, clone, daysAgo, NOW, pr, repo } from './data.test-support.js';
import { loadMissionLinks, loadNeeds, loadNeedsList } from './load-needs.js';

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

describe('the mission a team’s session leads to, from the cache', () => {
  const marked = (id: string) =>
    agent({ id, mission: { id, agent: null, parent: null, name: null, depth: null } });

  it('is the page Conductor gave the mission, else its fixed page, live or not', () => {
    const readAt = at(-10);
    const db = cache(readAt, 'not-running', {
      missions: [mission('m-1', readAt, { link: `${CONDUCTOR_URL}/missions/m-1?tab=team` })],
    });
    expect([...loadMissionLinks(db, [marked('m-1'), marked('m-9'), agent()])]).toEqual([
      ['m-1', `${CONDUCTOR_URL}/missions/m-1?tab=team`],
      ['m-9', `${CONDUCTOR_URL}/missions/m-9`],
    ]);
    // Until the Conductor at another address is read, what the cache holds may be another's.
    const config = defaultConfig();
    config.conductor.url = 'http://127.0.0.1:3999';
    writeConfigView(db, configView(config), NOW);
    expect([...loadMissionLinks(db, [marked('m-1')])]).toEqual([
      ['m-1', 'http://127.0.0.1:3999/missions/m-1'],
    ]);
    // With no Conductor configured, nothing links to it.
    db.prepare("DELETE FROM sync_state WHERE key = 'config.view'").run();
    expect(loadMissionLinks(db, [marked('m-1')]).size).toBe(0);
    db.close();
  });
});

describe('projects gone quiet, from the cache', () => {
  const ATLAS = 'rowan-vale/atlas-cli';
  /** atlas-cli, last committed to a month ago with work left in its clone, and tinycron, busy. */
  function quietCache(db = openDatabase(':memory:')) {
    replaceRepos(db, [repo(ATLAS), repo('rowan-vale/tinycron')]);
    saveCommits(db, [
      { repo: ATLAS, oid: 'a1', at: daysAgo(30), additions: 3, deletions: 1 },
      { repo: 'rowan-vale/tinycron', oid: 'b1', at: daysAgo(2), additions: 1, deletions: 0 },
    ]);
    saveClone(db, clone({ changed: 2 }));
    return db;
  }
  const quiet = (db: ReturnType<typeof openDatabase>) =>
    loadNeeds(db, NOW, 'UTC').filter((need) => need.kind === 'project-quiet');

  it('raises the project the user left, with the settings the server left in the cache', () => {
    const db = quietCache();
    expect(quiet(db)).toMatchObject([
      {
        id: `project-quiet:${ATLAS}`,
        title: 'atlas-cli has been quiet for 4 weeks',
        evidence: 'Last: a commit on 7 Feb. Left open: uncommitted work.',
        primary: { label: 'Open in editor' },
        more: [{ label: 'Open on GitHub' }],
      },
    ]);
    const config = defaultConfig();
    config.neglect.quietDays = 0;
    writeConfigView(db, configView(config), NOW);
    expect(quiet(db)).toEqual([]);
    config.neglect.projects = [`${ATLAS}=28`];
    writeConfigView(db, configView(config), NOW);
    expect(quiet(db).map((need) => need.id)).toEqual([`project-quiet:${ATLAS}`]);
  });

  it('offers to send a team while Conductor is on, and counts a held team as left open', () => {
    const db = openDatabase(':memory:');
    seedConductor(db, {
      readAt: at(0),
      missions: [
        mission('m-9', at(0), {
          repo: ATLAS,
          state: 'held',
          startedAt: daysAgo(40),
          lastProgressAt: daysAgo(35),
        }),
      ],
    });
    quietCache(db);
    const [need] = quiet(db);
    expect(need?.primary.label).toBe('Send a team');
    expect(need?.primary.target).toMatch(new RegExp(`^${CONDUCTOR_URL}/missions/new\\?`));
    expect(need?.evidence).toBe(
      'Last: a commit on 7 Feb. Left open: uncommitted work, an unfinished mission.',
    );
  });

  it('is left out with the project when it is set aside, but still known to the need log', () => {
    const db = quietCache();
    setPause(
      db,
      { repo: ATLAS, reason: 'Waiting for a freeze', until: '2026-03-20', endsOnActivity: false },
      NOW,
    );
    expect(quiet(db)).toHaveLength(1);
    const list = loadNeedsList(db, NOW, null, 'UTC');
    expect(list.needs.filter((need) => need.kind === 'project-quiet')).toEqual([]);
    expect(list.hidden).toEqual([]);
    expect(list.aside.map((entry) => entry.repo)).toEqual([ATLAS]);
  });
});

describe('a project gone quiet over time, from the cache', () => {
  const ATLAS = 'rowan-vale/atlas-cli';
  const ID = `project-quiet:${ATLAS}`;
  const DAY = 24 * 60 * 60 * 1000;
  const later = (days: number) => new Date(NOW.getTime() + days * DAY);
  function quietCache(readAt?: string) {
    const db = openDatabase(':memory:');
    if (readAt !== undefined) {
      seedConductor(db, {
        readAt,
        missions: [mission('m-9', readAt, { repo: ATLAS, state: 'held', startedAt: daysAgo(40) })],
      });
    }
    replaceRepos(db, [repo(ATLAS)]);
    saveCommits(db, [{ repo: ATLAS, oid: 'a1', at: daysAgo(30), additions: 3, deletions: 1 }]);
    saveClone(db, clone({ changed: 2 }));
    return db;
  }
  const shown = (db: ReturnType<typeof openDatabase>, now: Date) =>
    loadNeedsList(db, now, null, 'UTC').needs.filter((need) => need.kind === 'project-quiet');

  it('is raised once per quiet spell: a dismiss holds until the user works there and leaves it again', () => {
    const db = quietCache();
    expect(shown(db, NOW).map((need) => need.id)).toEqual([ID]);
    setItemState(db, ID, null, NOW);
    expect(shown(db, NOW)).toEqual([]);
    // Still quiet a week on, and still put away.
    expect(shown(db, later(7))).toEqual([]);
    expect(loadNeedsList(db, later(7), null, 'UTC').hidden.map((entry) => entry.need.id)).toEqual([
      ID,
    ]);
    saveCommits(db, [
      { repo: ATLAS, oid: 'a2', at: later(1).toISOString(), additions: 1, deletions: 0 },
    ]);
    expect(shown(db, later(5))).toEqual([]);
    expect(shown(db, later(23))).toMatchObject([
      { id: ID, since: later(1).toISOString(), title: 'atlas-cli has been quiet for 3 weeks' },
    ]);
  });

  it('is not raised while the user has commits of their own there that are not pushed yet', () => {
    const db = quietCache();
    saveClone(
      db,
      clone({
        branch: 'feat/ledger',
        upstream: null,
        ahead: null,
        unpushedBranches: ['feat/ledger'],
        lastCommitAt: daysAgo(5),
      }),
    );
    expect(shown(db, NOW)).toEqual([]);
  });

  it("dates a pull request of the user's own by when it last changed, as the plan has it", () => {
    const db = quietCache();
    // Opened weeks ago, and changed three days ago: by a push of theirs, or a reviewer's comment.
    const item = pr({
      repository: { nameWithOwner: ATLAS },
      createdAt: daysAgo(40),
      updatedAt: daysAgo(3),
    });
    saveWork(db, [{ kind: 'pr', item }]);
    expect(shown(db, NOW)).toEqual([]);
    expect(shown(db, later(19))).toMatchObject([
      {
        since: daysAgo(3),
        evidence: 'Last: a pull request on 6 Mar. Left open: a pull request, uncommitted work.',
      },
    ]);
  });

  it('names a team as left open only while Conductor is live', () => {
    const live = quietCache(at(0));
    expect(shown(live, NOW)[0]?.evidence).toBe(
      'Last: a commit on 7 Feb. Left open: uncommitted work, an unfinished mission.',
    );
    // Conductor stopped answering a day ago: its team may have ended since.
    const stale = quietCache(at(-24 * 60));
    const [need] = shown(stale, NOW);
    expect(need?.evidence).toBe('Last: a commit on 7 Feb. Left open: uncommitted work.');
    expect(need?.primary.label).toBe('Send a team');
  });
});
