import type { DatabaseSync } from 'node:sqlite';
import type { Config, Topic } from '@repo-pulse/shared';
import { scanSessions } from '../claude/scan-sessions.js';
import { listSessionFolders, removeSessionsBefore } from '../claude/session-store.js';
import { markSessionFolders, removeMarksBefore } from '../conductor/marks.js';
import type { Fetch } from '../conductor/client.js';
import type { ReadManifest } from '../conductor/manifest.js';
import { conductorTokenReader, type TokenReader } from '../conductor/secret.js';
import { CONDUCTOR_SECONDS, createConductorTask } from '../conductor/task.js';
import { refreshClones } from '../git/refresh.js';
import { createClonesChecker } from '../preflight/check-clones.js';
import { removeRunsExcept } from '../github/ci-runs.js';
import { removeEventsBefore } from '../github/events.js';
import { listRepos } from '../github/repo-store.js';
import type { GitHubSession } from '../github/session.js';
import { syncCiRuns } from '../github/sync-ci.js';
import { RECENT_DAYS } from '../data/agent-sessions.js';
import { systemTimeZone } from '../data/calendar.js';
import { removeEndedPauses } from '../data/load-aside.js';
import { syncCommits } from '../github/sync-commits.js';
import { syncEvents } from '../github/sync-events.js';
import { syncRepos } from '../github/sync-repos.js';
import { syncEndedWork, syncOpenWork } from '../github/sync-work.js';
import { listPullRequests, removeWorkClosedBefore } from '../github/work-store.js';
import { createTelegramTask, TELEGRAM_SECONDS } from '../telegram/task.js';
import type { SyncTask } from './scheduler.js';

export interface SyncTaskOptions {
  db: DatabaseSync;
  config: Config;
  session: GitHubSession;
  now?: () => Date;
  timeZone?: string;
  /** How Conductor is reached, for tests. By default its token comes from the environment or the credential store. */
  conductor?: { tokens?: TokenReader; fetch?: Fetch; readManifest?: ReadManifest };
}

const DAY = 24 * 60 * 60 * 1000;

/** How far back each kind of data is kept. */
export const WINDOWS = {
  /** A repository counts as active when it was pushed to this recently. */
  activeDays: 30,
  /** "Done this week", with a day to spare. */
  recentDays: 8,
  /** Merged and closed work, for cycle times. */
  endedDays: 90,
  /** The activity feed. */
  feedDays: 30,
  /** Commits, for a heatmap of one year that starts on a full week. */
  commitDays: 372,
  /** Agent sessions, for as long as the commits they are compared with. */
  sessionDays: 372,
} as const;

/** How often the transcripts of agent sessions are looked at. Looking is cheap: only files that grew are read. */
export const AGENT_SCAN_SECONDS = 15;
/** How often clones with uncommitted changes are looked at for preflight. It runs only for the ones that changed. */
export const PREFLIGHT_SECONDS = 60;

/** At most this many repositories are polled for runs and events on each round. */
export const MAX_ACTIVE_REPOS = 40;

/**
 * The repositories worth polling often: the ones pushed to lately, newest
 * first, and the ones where the user has an open pull request.
 */
export function activeRepos(db: DatabaseSync, now: Date): string[] {
  const cutoff = now.getTime() - WINDOWS.activeDays * DAY;
  const repos = listRepos(db);
  const known = new Set(repos.map((repo) => repo.id));
  const mine = listPullRequests(db, { state: 'open' })
    .filter((pr) => pr.involvement.mine && known.has(pr.repo))
    .map((pr) => pr.repo);
  const recent = repos
    .filter((repo) => repo.pushedAt !== null && Date.parse(repo.pushedAt) >= cutoff)
    .sort((a, b) => (b.pushedAt ?? '').localeCompare(a.pushedAt ?? ''))
    .map((repo) => repo.id);
  return [...new Set([...mine, ...recent])].slice(0, MAX_ACTIVE_REPOS);
}

/**
 * The parts of the sync, in the order they run when everything is due: the
 * local scan first because it needs no network, then the list of
 * repositories that the rest builds on, then what needs the user, then the
 * feed, and the statistics last because they are the slowest and matter least.
 */
export function createSyncTasks({
  db,
  config,
  session,
  now = () => new Date(),
  timeZone = systemTimeZone(),
  conductor: reach = {},
}: SyncTaskOptions): SyncTask[] {
  const ago = (days: number) => new Date(now().getTime() - days * DAY);
  const seconds = (value: number) => value * 1000;

  const checkPreflight = createClonesChecker({ db, config: config.preflight, now });

  // The first round looks at every session kept, so that the sessions read
  // before worktrees were looked at are marked too; later rounds look only
  // at the recent ones, as only those change.
  let markedAll = false;
  const agents: SyncTask[] = config.claude.enabled
    ? [
        {
          name: 'agents',
          intervalMs: seconds(AGENT_SCAN_SECONDS),
          github: false,
          run: async () => {
            const result = await scanSessions(db, config.claude);
            if (result.read === 0 && markedAll) return [];
            // A session in one of Conductor's worktrees works for its team, whether or not a hook said so.
            const since = ago(markedAll ? RECENT_DAYS : WINDOWS.sessionDays);
            markedAll = true;
            const marked = markSessionFolders(
              db,
              config.conductor.home,
              listSessionFolders(db, since),
            );
            return result.read > 0 || marked > 0 ? ['agents'] : [];
          },
        },
      ]
    : [];

  // Only once an address is set: that is the user's choice of where the read token may go.
  const conductor: SyncTask[] =
    config.conductor.url === ''
      ? []
      : [
          {
            name: 'conductor',
            intervalMs: seconds(CONDUCTOR_SECONDS),
            github: false,
            run: createConductorTask({
              db,
              url: config.conductor.url,
              home: config.conductor.home,
              tokens: reach.tokens ?? conductorTokenReader({ env: process.env }, now),
              now,
              ...(reach.fetch && { fetch: reach.fetch }),
              ...(reach.readManifest && { readManifest: reach.readManifest }),
            }),
          },
        ];

  const sendDue = createTelegramTask({ db, config: config.telegram, now, timeZone });
  // Last, so that a message says what this round found. Without the setting there is no such task at all.
  const telegram: SyncTask[] = config.telegram.enabled
    ? [
        {
          name: 'telegram',
          intervalMs: seconds(TELEGRAM_SECONDS),
          github: false,
          run: async () => {
            await sendDue();
            return [];
          },
        },
      ]
    : [];

  return [
    {
      name: 'local',
      intervalMs: seconds(config.sync.local),
      github: false,
      run: async () => {
        // Conductor's worktrees belong to its agents, whether or not Conductor is read.
        const result = await refreshClones(db, {
          ...config.scan,
          skip: [config.conductor.home],
          now,
        });
        return result.changed.length > 0 || result.removed > 0 ? ['clones'] : [];
      },
    },
    ...agents,
    {
      name: 'preflight',
      intervalMs: seconds(PREFLIGHT_SECONDS),
      github: false,
      run: async () => ((await checkPreflight()).changed ? ['findings'] : []),
    },
    ...conductor,
    {
      name: 'repositories',
      intervalMs: seconds(config.sync.activity),
      github: true,
      run: () =>
        session.use(async (github) => {
          const result = await syncRepos(db, github, { ...config.github, now });
          return result.changed.length > 0 || result.removed > 0 ? ['repos'] : [];
        }),
    },
    {
      name: 'needs',
      intervalMs: seconds(config.sync.needs),
      github: true,
      run: () =>
        session.use(async (github) => {
          const topics: Topic[] = [];
          const work = await syncOpenWork(db, github, now);
          if (work.changed.length > 0 || work.removed.length > 0) topics.push('work');
          const ci = await syncCiRuns(db, github, activeRepos(db, now()), now);
          if (ci.changed.length > 0) topics.push('ci');
          return topics;
        }),
    },
    {
      name: 'activity',
      intervalMs: seconds(config.sync.activity),
      github: true,
      run: () =>
        session.use(async (github) => {
          const topics: Topic[] = [];
          const ended = await syncEndedWork(db, github, ago(WINDOWS.recentDays), now);
          if (ended.changed.length > 0) topics.push('work');
          const events = await syncEvents(db, github, activeRepos(db, now()), now);
          if (events.added > 0) topics.push('feed');
          return topics;
        }),
    },
    {
      name: 'statistics',
      intervalMs: seconds(config.sync.stats),
      github: true,
      run: () =>
        session.use(async (github) => {
          const repos = listRepos(db);
          const ended = await syncEndedWork(db, github, ago(WINDOWS.endedDays), now);
          const since = ago(WINDOWS.commitDays);
          const pushed = repos
            .filter(
              (repo) => repo.pushedAt !== null && Date.parse(repo.pushedAt) >= since.getTime(),
            )
            .map((repo) => repo.id);
          const commits = await syncCommits(db, github, pushed, since, now);

          // The only place old data is dropped, so the frequent tasks never lose anything. (Conductor's
          // task drops its own, since what it keeps has nothing to do with GitHub.)
          removeWorkClosedBefore(db, ago(WINDOWS.endedDays));
          removeEventsBefore(db, ago(WINDOWS.feedDays));
          removeSessionsBefore(db, ago(WINDOWS.sessionDays));
          removeMarksBefore(db, ago(WINDOWS.sessionDays));
          removeEndedPauses(db, now(), timeZone);
          removeRunsExcept(
            db,
            repos.map((repo) => repo.id),
          );
          return ended.changed.length > 0 || commits.added > 0 ? ['stats'] : [];
        }),
    },
    ...telegram,
  ];
}
