import { describe, expect, it } from 'vitest';
import { saveAgentEvent } from '../claude/live-store.js';
import { saveSession } from '../claude/session-store.js';
import { emptyTally } from '../claude/tally.js';
import { mission, seedConductor } from '../conductor/conductor.test-support.js';
import { takeMarks, type SessionMark } from '../conductor/marks.js';
import { openDatabase } from '../db/open.js';
import { saveClone } from '../git/clone-store.js';
import { saveCommits } from '../github/commit-store.js';
import { replaceRepos } from '../github/repo-store.js';
import { saveWork } from '../github/work-store.js';
import { loadLastActivity } from './load-activity.js';
import { clone, daysAgo, NOW, pr, repo } from './data.test-support.js';
import {
  activityOf,
  lastActivity,
  projectKey,
  type ActivityInput,
  type LastActivity,
} from './last-activity.js';

/*
 * Every project, session and mission here is invented. The moment is
 * Monday 9 March 2026, 10:00 UTC.
 */

const byProgress = { missionsBy: 'progress' } as const;
const byStart = { missionsBy: 'start' } as const;

/** A commit the user wrote and also committed, as most are. */
const own = (repo: string, at: string) => ({ repo, at, selfCommittedAt: at });

function input(changes: Partial<ActivityInput> = {}): ActivityInput {
  return { commits: [], clones: [], sessions: [], missions: [], pullRequests: [], ...changes };
}

const missionTimes = (
  changes: Partial<ActivityInput['missions'][number]> = {},
): ActivityInput['missions'][number] => ({
  repo: 'tidewater/harbor-api',
  startedAt: daysAgo(10),
  endedAt: null,
  lastProgressAt: null,
  ...changes,
});

const mark = (session: string, changes: Partial<SessionMark> = {}): SessionMark => ({
  session,
  source: 'hook',
  mission: 'm-1',
  agent: 'lead',
  parent: null,
  depth: 1,
  name: 'lead',
  project: 'tidewater/harbor-api',
  slug: null,
  at: daysAgo(1),
  ...changes,
});

describe('lastActivity', () => {
  it('knows nothing of a project the user never worked on', () => {
    expect(lastActivity(input(), byProgress)).toEqual(new Map());
  });

  it("takes each project's latest commit of the user's", () => {
    const activity = lastActivity(
      input({
        commits: [
          own('rowan-vale/atlas-cli', daysAgo(9)),
          own('rowan-vale/atlas-cli', daysAgo(3)),
          own('rowan-vale/atlas-cli', daysAgo(5)),
          own('fernhill-labs/notes-engine', daysAgo(40)),
        ],
      }),
      byProgress,
    );
    expect(activity).toEqual(
      new Map([
        ['rowan-vale/atlas-cli', { at: daysAgo(3), what: 'commit' }],
        ['fernhill-labs/notes-engine', { at: daysAgo(40), what: 'commit' }],
      ]),
    );
  });

  it('counts only the commits the user also committed when asked to: someone else may merge theirs', () => {
    const commits = [
      // Their pull request, merged by someone else a day ago, after their own last commit.
      { repo: 'rowan-vale/atlas-cli', at: daysAgo(1), selfCommittedAt: daysAgo(6) },
      { repo: 'fernhill-labs/notes-engine', at: daysAgo(2), selfCommittedAt: null },
    ];
    expect(lastActivity(input({ commits }), { ...byStart, commitsBy: 'committer' })).toEqual(
      new Map([['rowan-vale/atlas-cli', { at: daysAgo(6), what: 'commit' }]]),
    );
    expect(lastActivity(input({ commits }), { ...byStart, commitsBy: 'author' })).toEqual(
      new Map([
        ['rowan-vale/atlas-cli', { at: daysAgo(1), what: 'commit' }],
        ['fernhill-labs/notes-engine', { at: daysAgo(2), what: 'commit' }],
      ]),
    );
    expect(lastActivity(input({ commits }), byStart).get('rowan-vale/atlas-cli')).toEqual({
      at: daysAgo(1),
      what: 'commit',
    });
  });

  it('takes the checked-out commit only of a clone with no remote', () => {
    const activity = lastActivity(
      input({
        clones: [
          clone({ lastCommitAt: daysAgo(1) }),
          clone({
            path: '/code/scratch',
            name: 'scratch',
            repoId: null,
            hasRemote: false,
            lastCommitAt: daysAgo(6),
          }),
          clone({ path: '/code/empty', name: 'empty', repoId: null, lastCommitAt: null }),
          // Kept elsewhere than on GitHub, and pulled from there.
          clone({
            path: '/code/elsewhere',
            name: 'elsewhere',
            repoId: null,
            hasRemote: true,
            lastCommitAt: daysAgo(1),
          }),
        ],
      }),
      byProgress,
    );
    // A pull moves what a clone with a remote has checked out, whoever made the commit.
    expect(activity).toEqual(
      new Map([['local:/code/scratch', { at: daysAgo(6), what: 'commit' }]]),
    );
  });

  it('takes the checked-out commit of a clone with a remote while it is not on the remote yet', () => {
    const activity = lastActivity(
      input({
        clones: [
          // Ahead of what it tracks.
          clone({ ahead: 2, lastCommitAt: daysAgo(3) }),
          // A branch of the user's own that tracks nothing.
          clone({
            path: '/code/harbor-api',
            name: 'harbor-api',
            repoId: 'tidewater/harbor-api',
            branch: 'feat/tides',
            upstream: null,
            ahead: null,
            unpushedBranches: ['feat/tides'],
            lastCommitAt: daysAgo(5),
          }),
          // Another branch is unpushed, but what is checked out was pulled.
          clone({
            path: '/code/tinycron',
            name: 'tinycron',
            repoId: 'rowan-vale/tinycron',
            unpushedBranches: ['spike'],
            lastCommitAt: daysAgo(1),
          }),
          // Detached, with nothing ahead.
          clone({
            path: '/code/ledger',
            name: 'ledger',
            repoId: 'rowan-vale/ledger',
            branch: null,
            ahead: null,
            unpushedBranches: ['wip'],
            lastCommitAt: daysAgo(1),
          }),
        ],
      }),
      byProgress,
    );
    expect(activity).toEqual(
      new Map([
        ['rowan-vale/atlas-cli', { at: daysAgo(3), what: 'commit' }],
        ['tidewater/harbor-api', { at: daysAgo(5), what: 'commit' }],
      ]),
    );
  });

  it("takes the latest commit a clone's own identity wrote, on whichever branch", () => {
    const clones = [
      // Work pushed to a branch with no pull request, while main was pulled since.
      clone({ lastCommitAt: daysAgo(1), ownCommitAt: daysAgo(9) }),
      // Kept elsewhere than on GitHub.
      clone({
        path: '/code/elsewhere',
        name: 'elsewhere',
        repoId: null,
        hasRemote: true,
        lastCommitAt: daysAgo(1),
        ownCommitAt: daysAgo(4),
      }),
      // Its commit on the default branch from GitHub is later.
      clone({
        path: '/code/tinycron',
        name: 'tinycron',
        repoId: 'rowan-vale/tinycron',
        ownCommitAt: daysAgo(8),
      }),
      // No identity set, or none of its commits within the year.
      clone({ path: '/code/ledger', name: 'ledger', repoId: 'rowan-vale/ledger' }),
    ];
    const commits = [own('rowan-vale/tinycron', daysAgo(2))];
    const expected = new Map<string, LastActivity>([
      ['rowan-vale/tinycron', { at: daysAgo(2), what: 'commit' }],
      ['rowan-vale/atlas-cli', { at: daysAgo(9), what: 'commit' }],
      ['local:/code/elsewhere', { at: daysAgo(4), what: 'commit' }],
    ]);
    expect(lastActivity(input({ commits, clones }), byProgress)).toEqual(expected);
    // Committing is the user's own act, so it ends a break that ends on their work too.
    expect(lastActivity(input({ commits, clones }), byStart)).toEqual(expected);
  });

  it('places sessions by the folder they last worked in, and leaves out the ones in no project', () => {
    const activity = lastActivity(
      input({
        clones: [
          clone(),
          clone({ path: '/code/scratch', name: 'scratch', repoId: null, lastCommitAt: null }),
        ],
        sessions: [
          { id: 's-1', cwd: 'C:\\code\\atlas-cli\\src', lastAt: daysAgo(2) },
          { id: 's-2', cwd: 'C:\\code\\atlas-cli', lastAt: daysAgo(4) },
          { id: 's-3', cwd: '/code/scratch', lastAt: daysAgo(1) },
          { id: 's-4', cwd: '/elsewhere', lastAt: daysAgo(0) },
          { id: 's-5', cwd: null, lastAt: daysAgo(0) },
          { id: 's-6', cwd: '/code/scratch', lastAt: null },
        ],
      }),
      byProgress,
    );
    expect(activity).toEqual(
      new Map([
        ['rowan-vale/atlas-cli', { at: daysAgo(2), what: 'session' }],
        ['local:/code/scratch', { at: daysAgo(1), what: 'session' }],
      ]),
    );
  });

  it("places Conductor's sessions by their marks, in a worktree that is no clone", () => {
    const activity = lastActivity(
      input({
        repos: [
          { id: 'tidewater/harbor-api', name: 'harbor-api' },
          { id: 'fernhill-labs/notes-engine', name: 'notes-engine' },
        ],
        marks: new Map([
          ['s-lead', mark('s-lead')],
          ['s-worker', mark('s-worker', { source: 'folder', project: null, slug: 'notes-engine' })],
        ]),
        sessions: [
          {
            id: 's-lead',
            cwd: '/home/.conductor/worktrees/harbor-api/m-1/lead',
            lastAt: daysAgo(3),
          },
          {
            id: 's-worker',
            cwd: '/home/.conductor/worktrees/notes-engine/m-2/worker',
            lastAt: daysAgo(5),
          },
        ],
      }),
      byProgress,
    );
    expect(activity).toEqual(
      new Map([
        ['tidewater/harbor-api', { at: daysAgo(3), what: 'session' }],
        ['fernhill-labs/notes-engine', { at: daysAgo(5), what: 'session' }],
      ]),
    );
  });

  it('dates a mission by its last progress, else by its end, else by its start', () => {
    const missions = [
      missionTimes({
        repo: 'tidewater/harbor-api',
        lastProgressAt: daysAgo(2),
        endedAt: daysAgo(1),
      }),
      missionTimes({ repo: 'fernhill-labs/notes-engine', endedAt: daysAgo(4) }),
      missionTimes({ repo: 'rowan-vale/tinycron', startedAt: daysAgo(8) }),
    ];
    expect(lastActivity(input({ missions }), byProgress)).toEqual(
      new Map([
        ['tidewater/harbor-api', { at: daysAgo(2), what: 'mission' }],
        ['fernhill-labs/notes-engine', { at: daysAgo(4), what: 'mission' }],
        ['rowan-vale/tinycron', { at: daysAgo(8), what: 'mission' }],
      ]),
    );
  });

  it('dates a mission only by its start when asked to: a team works on after the user started it', () => {
    const missions = [missionTimes({ startedAt: daysAgo(10), lastProgressAt: daysAgo(1) })];
    expect(lastActivity(input({ missions }), byStart)).toEqual(
      new Map([['tidewater/harbor-api', { at: daysAgo(10), what: 'mission' }]]),
    );
  });

  it('counts only the pull requests the user opened, by when they last changed', () => {
    const activity = lastActivity(
      input({
        pullRequests: [
          pr({ id: 'mine', createdAt: daysAgo(30), updatedAt: daysAgo(3) }),
          pr({ id: 'theirs', updatedAt: daysAgo(1) }, { mine: false, reviewRequested: true }),
          pr({
            id: 'other',
            updatedAt: daysAgo(1),
            repository: { nameWithOwner: 'fernhill-labs/notes-engine' },
          }),
        ],
      }),
      byProgress,
    );
    expect(activity.get('tidewater/harbor-web')).toEqual({ at: daysAgo(3), what: 'pull-request' });
    expect(activity.get('fernhill-labs/notes-engine')).toEqual({
      at: daysAgo(1),
      what: 'pull-request',
    });
    expect(activity.size).toBe(2);
  });

  it('dates a pull request the user opened by when they opened it when asked to: a reviewer changes it too', () => {
    const pullRequests = [pr({ id: 'mine', createdAt: daysAgo(30), updatedAt: daysAgo(3) })];
    expect(
      lastActivity(input({ pullRequests }), { ...byStart, pullRequestsBy: 'opened' }).get(
        'tidewater/harbor-web',
      ),
    ).toEqual({ at: daysAgo(30), what: 'pull-request' });
    expect(
      lastActivity(input({ pullRequests }), { ...byStart, pullRequestsBy: 'updated' }).get(
        'tidewater/harbor-web',
      ),
    ).toEqual({ at: daysAgo(3), what: 'pull-request' });
  });

  it("counts a team's sessions only by its mission's start when asked to, and the user's own still", () => {
    const activity = lastActivity(
      input({
        clones: [clone({ path: '/work/harbor-api', repoId: 'tidewater/harbor-api' })],
        repos: [{ id: 'tidewater/harbor-api', name: 'harbor-api' }],
        marks: new Map([['s-lead', mark('s-lead')]]),
        missions: [missionTimes({ startedAt: daysAgo(10), lastProgressAt: daysAgo(1) })],
        sessions: [
          {
            id: 's-lead',
            cwd: '/home/.conductor/worktrees/harbor-api/m-1/lead',
            lastAt: daysAgo(1),
          },
          { id: 's-mine', cwd: '/work/harbor-api', lastAt: daysAgo(6) },
        ],
      }),
      byStart,
    );
    expect(activity).toEqual(
      new Map([['tidewater/harbor-api', { at: daysAgo(6), what: 'session' }]]),
    );
    const withoutMine = lastActivity(
      input({
        repos: [{ id: 'tidewater/harbor-api', name: 'harbor-api' }],
        marks: new Map([['s-lead', mark('s-lead')]]),
        missions: [missionTimes({ startedAt: daysAgo(10), lastProgressAt: daysAgo(1) })],
        sessions: [
          {
            id: 's-lead',
            cwd: '/home/.conductor/worktrees/harbor-api/m-1/lead',
            lastAt: daysAgo(1),
          },
        ],
      }),
      byStart,
    );
    expect(withoutMine).toEqual(
      new Map([['tidewater/harbor-api', { at: daysAgo(10), what: 'mission' }]]),
    );
  });

  it('names what the user did last of all, and the first kind when two were at the same moment', () => {
    const at = daysAgo(2);
    const activity = lastActivity(
      input({
        commits: [own('tidewater/harbor-api', at)],
        missions: [missionTimes({ startedAt: at })],
        clones: [clone({ path: '/work/harbor-api', repoId: 'tidewater/harbor-api' })],
        sessions: [{ id: 's-1', cwd: '/work/harbor-api', lastAt: daysAgo(1) }],
      }),
      byProgress,
    );
    expect(activity.get('tidewater/harbor-api')).toEqual({ at: daysAgo(1), what: 'session' });
    const tied = lastActivity(
      input({
        commits: [own('tidewater/harbor-api', at)],
        missions: [missionTimes({ startedAt: at })],
      }),
      byProgress,
    );
    expect(tied.get('tidewater/harbor-api')).toEqual({ at, what: 'commit' });
  });

  it('compares times, not their spelling, and says them in UTC', () => {
    const activity = lastActivity(
      input({
        commits: [own('tidewater/harbor-api', '2026-03-08T09:00:00Z')],
        missions: [missionTimes({ startedAt: '2026-03-08T11:30:00+02:00' })],
      }),
      byProgress,
    );
    // 11:30 at +02:00 is 09:30 UTC, after the commit.
    expect(activity.get('tidewater/harbor-api')).toEqual({
      at: '2026-03-08T09:30:00.000Z',
      what: 'mission',
    });
  });

  it('skips times it cannot read and projects with no id', () => {
    const activity = lastActivity(
      input({
        commits: [own('tidewater/harbor-api', 'yesterday'), own('', daysAgo(1))],
        missions: [missionTimes({ startedAt: '' })],
      }),
      byProgress,
    );
    expect(activity).toEqual(new Map());
  });
});

describe('projectKey', () => {
  it("leaves no case in a GitHub repository's id", () => {
    expect(projectKey('Tidewater/Harbor-API')).toBe('tidewater/harbor-api');
  });

  it("compares a local clone's folder as clone paths are compared", () => {
    expect(projectKey('local:C:\\Code\\Scratch\\')).toBe('local:c:/code/scratch');
    expect(projectKey('local:c:/code/scratch')).toBe('local:c:/code/scratch');
    // Folders elsewhere than on a Windows drive keep their case.
    expect(projectKey('local:/code/Scratch/')).toBe('local:/code/Scratch');
  });
});

describe('activityOf', () => {
  const activity = new Map<string, LastActivity>([
    ['tidewater/harbor-api', { at: daysAgo(2), what: 'commit' }],
    ['local:C:\\code\\scratch', { at: daysAgo(5), what: 'session' }],
    ['local:/code/notes', { at: daysAgo(7), what: 'commit' }],
  ]);

  it('finds a project by its id however it is spelled', () => {
    expect(activityOf(activity, 'tidewater/harbor-api')).toEqual({
      at: daysAgo(2),
      what: 'commit',
    });
    expect(activityOf(activity, 'Tidewater/Harbor-Api')).toEqual({
      at: daysAgo(2),
      what: 'commit',
    });
    expect(activityOf(activity, 'local:c:/Code/Scratch/')).toEqual({
      at: daysAgo(5),
      what: 'session',
    });
  });

  it('is null for a project the user never worked on', () => {
    expect(activityOf(activity, 'rowan-vale/tinycron')).toBeNull();
    // Outside a Windows drive, case tells folders apart.
    expect(activityOf(activity, 'local:/code/Notes')).toBeNull();
  });
});

describe('loadLastActivity', () => {
  function cache() {
    const db = openDatabase(':memory:');
    replaceRepos(db, [repo('tidewater/harbor-api', { pushedAt: NOW.toISOString() })]);
    saveCommits(db, [
      { repo: 'rowan-vale/atlas-cli', oid: 'c1', at: daysAgo(20), additions: 1, deletions: 1 },
      { repo: 'rowan-vale/atlas-cli', oid: 'c2', at: daysAgo(6), additions: 1, deletions: 1 },
      { repo: 'rowan-vale/atlas-cli', oid: 'c3', at: daysAgo(400), additions: 1, deletions: 1 },
    ]);
    saveClone(db, clone({ lastCommitAt: daysAgo(1) }));
    saveClone(
      db,
      clone({
        path: '/code/sketches',
        name: 'sketches',
        repoId: null,
        hasRemote: false,
        lastCommitAt: daysAgo(30),
      }),
    );
    saveClone(
      db,
      clone({ path: '/code/scratch', name: 'scratch', repoId: null, lastCommitAt: null }),
    );
    // Pulled since, with the user's own work on a branch before that.
    saveClone(
      db,
      clone({
        path: '/code/quillmark',
        name: 'quillmark',
        repoId: 'fernhill-labs/quillmark',
        lastCommitAt: daysAgo(1),
        ownCommitAt: daysAgo(12),
      }),
    );
    saveSession(db, {
      file: '/claude/projects/x/s-old.jsonl',
      id: 's-old',
      size: 1,
      modifiedMs: 1,
      readTo: 1,
      withTitles: false,
      tally: {
        ...emptyTally(),
        cwd: '/code/scratch',
        startedAt: daysAgo(301),
        lastAt: daysAgo(300),
      },
    });
    // A session that a hook spoke of and no transcript yet, marked as one of Conductor's agents.
    const at = new Date(daysAgo(4));
    const cwd = '/home/.conductor/worktrees/harbor-api/m-1/lead';
    saveAgentEvent(db, { event: 'active', session: 's-lead', cwd }, at);
    takeMarks(
      db,
      {
        event: 'active',
        session: 's-lead',
        cwd: null,
        conductor: {
          contract: 1,
          mission: 'm-1',
          agent: 'lead',
          parent: null,
          depth: 1,
          name: 'lead',
          project: 'tidewater/harbor-api',
        },
      },
      '',
      at,
    );
    saveWork(db, [
      {
        kind: 'pr',
        item: pr({
          id: 'mine',
          updatedAt: daysAgo(2),
          repository: { nameWithOwner: 'fernhill-labs/notes-engine' },
        }),
      },
    ]);
    return db;
  }

  it('reads what the user did in each project from the cache, and never a push', () => {
    const db = cache();
    seedConductor(db, {
      readAt: NOW.toISOString(),
      missions: [
        mission('m-2', daysAgo(10), {
          repo: 'fernhill-labs/notes-engine',
          startedAt: daysAgo(10),
          lastProgressAt: daysAgo(1),
        }),
        mission('m-gone', daysAgo(50), {
          repo: 'rowan-vale/tinycron',
          startedAt: daysAgo(50),
          gone: true,
        }),
      ],
    });
    expect(loadLastActivity(db, byProgress)).toEqual(
      new Map([
        ['rowan-vale/atlas-cli', { at: daysAgo(6), what: 'commit' }],
        ['local:/code/sketches', { at: daysAgo(30), what: 'commit' }],
        ['fernhill-labs/quillmark', { at: daysAgo(12), what: 'commit' }],
        ['local:/code/scratch', { at: daysAgo(300), what: 'session' }],
        ['tidewater/harbor-api', { at: daysAgo(4), what: 'session' }],
        ['fernhill-labs/notes-engine', { at: daysAgo(1), what: 'mission' }],
        ['rowan-vale/tinycron', { at: daysAgo(50), what: 'mission' }],
      ]),
    );
    const byStartActivity = loadLastActivity(db, byStart);
    expect(byStartActivity.get('fernhill-labs/notes-engine')).toEqual({
      at: daysAgo(2),
      what: 'pull-request',
    });
    // The lead of a team is no work of the user's when missions count by their start.
    expect(byStartActivity.has('tidewater/harbor-api')).toBe(false);
  });

  it('works on an empty cache', () => {
    expect(loadLastActivity(openDatabase(':memory:'), byProgress)).toEqual(new Map());
  });
});
