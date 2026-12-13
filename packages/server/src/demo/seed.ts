import type { DatabaseSync } from 'node:sqlite';
import type {
  CiRun,
  Commit,
  FeedEvent,
  FeedKind,
  Issue,
  LocalClone,
  PullRequest,
  Repository,
} from '@repo-pulse/shared';
import { writeConfigView } from '../config/view.js';
import { addDays, localDay, mondayOf, systemTimeZone } from '../data/calendar.js';
import { setPause } from '../db/project-pauses.js';
import { LAST_SYNC_KEY, writeSyncState } from '../db/sync-state.js';
import { saveClone } from '../git/clone-store.js';
import { saveRuns } from '../github/ci-runs.js';
import { saveCommits } from '../github/commit-store.js';
import { saveEvents } from '../github/events.js';
import { replaceRepos } from '../github/repo-store.js';
import { VIEWER_KEY } from '../github/sync-repos.js';
import { saveWork, type WorkItem } from '../github/work-store.js';
import { seedDemoAgents } from './agents.js';
import { demoConfigView, seedDemoConductor } from './conductor.js';
import { seedDemoFindings } from './findings.js';

/*
 * The demo's world. Every person, organisation, repository, pull request and
 * comment here is invented; nothing comes from a real account. It is written
 * through the same stores the sync uses, so the demo shows exactly what real
 * data would.
 */
export const DEMO_VIEWER = 'rowan-vale';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** A small repeatable random source, so the demo looks the same every time. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface DemoRepo {
  id: string;
  language: string;
  description: string;
  private?: boolean;
  stars?: number;
  forks?: number;
  relation?: Repository['relation'];
  fork?: string;
  /** Days since the last push. */
  quiet: number;
  /**
   * Days since the user's own last commit, where the year's random work
   * should not decide it: one is made that day, and none comes after it.
   */
  lastCommit?: number;
  /** How much of the year's work happens here, from 0 to 1. */
  weight: number;
  prs?: number;
  issues?: number;
}

const REPOS: DemoRepo[] = [
  {
    id: 'tidewater/harbor-api',
    language: 'TypeScript',
    description: 'Orders, payments and webhooks',
    private: true,
    relation: 'organization',
    quiet: 0,
    weight: 1,
    prs: 6,
    issues: 14,
  },
  {
    id: 'tidewater/harbor-web',
    language: 'TypeScript',
    description: 'The storefront',
    private: true,
    relation: 'organization',
    quiet: 0,
    weight: 0.8,
    prs: 4,
    issues: 9,
  },
  {
    id: 'fernhill-labs/quillmark',
    language: 'Rust',
    description: 'A fast Markdown parser with streaming output',
    relation: 'collaborator',
    stars: 2184,
    forks: 131,
    quiet: 0,
    weight: 0.7,
    prs: 11,
    issues: 48,
  },
  {
    id: 'rowan-vale/notes-engine',
    language: 'Rust',
    description: 'Local-first notes with a sync engine',
    private: true,
    quiet: 0,
    weight: 0.6,
    prs: 0,
    issues: 3,
  },
  {
    id: 'rowan-vale/atlas-cli',
    language: 'Go',
    description: 'One command line for many workspaces',
    stars: 412,
    forks: 27,
    quiet: 1,
    weight: 0.5,
    prs: 2,
    issues: 12,
  },
  {
    id: 'tidewater/design-tokens',
    language: 'TypeScript',
    description: 'Colour, type and spacing for every product',
    private: true,
    relation: 'organization',
    quiet: 1,
    weight: 0.3,
    prs: 2,
    issues: 2,
  },
  {
    id: 'rowan-vale/ledger-lite',
    language: 'Python',
    description: 'Plain-text bookkeeping',
    private: true,
    quiet: 9,
    weight: 0.3,
    prs: 0,
    issues: 1,
  },
  {
    id: 'rowan-vale/tinycron',
    language: 'Go',
    description: 'A scheduler in one small binary',
    stars: 96,
    forks: 6,
    quiet: 2,
    weight: 0.25,
    prs: 1,
    issues: 4,
  },
  {
    id: 'fernhill-labs/docs-site',
    language: 'MDX',
    description: 'The quillmark documentation',
    relation: 'collaborator',
    stars: 57,
    forks: 12,
    quiet: 1,
    weight: 0.15,
    prs: 1,
    issues: 5,
  },
  {
    id: 'rowan-vale/homelab',
    language: 'Nix',
    description: 'The machines at home, declared',
    private: true,
    quiet: 12,
    // The one project that went quiet: a bot still pushes, but the user's own work stopped five weeks ago.
    lastCommit: 35,
    weight: 0.15,
  },
  {
    id: 'tidewater/infra',
    language: 'HCL',
    description: 'Everything that runs the harbor',
    private: true,
    relation: 'organization',
    quiet: 6,
    weight: 0.1,
    prs: 1,
  },
  {
    id: 'rowan-vale/paper-trail',
    language: 'TypeScript',
    description: 'An audit log you can read',
    stars: 38,
    forks: 2,
    quiet: 21,
    weight: 0.08,
    prs: 1,
    issues: 2,
  },
  {
    id: 'rowan-vale/advent-2026',
    language: 'Python',
    description: 'Puzzles, one a day',
    private: true,
    quiet: 3,
    lastCommit: 3,
    weight: 0.06,
  },
  {
    id: 'rowan-vale/dotfiles',
    language: 'Shell',
    description: 'Shell, editor and git settings',
    stars: 23,
    forks: 1,
    quiet: 4,
    lastCommit: 4,
    weight: 0.05,
  },
  {
    id: 'rowan-vale/pixel-forge',
    language: 'C++',
    description: 'A sprite editor',
    fork: 'voxelworks/pixel-forge',
    quiet: 140,
    weight: 0.02,
  },
];

const PEOPLE = ['imani-o', 'kasper-lund', 'yuki-tan', 'dev-priya'];
const github = (path: string) => `https://github.com/${path}`;

/** The project the demo has set aside. Its own work stopped weeks ago, as for one that went quiet. */
export const DEMO_ASIDE = 'tidewater/infra';

/**
 * Fills an empty cache with the demo's world, as it stands at `now`. With
 * `conductorUrl`, the address of the demo's stand-in, it holds Conductor's
 * missions as a first read of the stand-in would leave them; without, the
 * demo has no Conductor.
 */
export function seedDemo(
  db: DatabaseSync,
  now: Date,
  timeZone = systemTimeZone(),
  conductorUrl: string | null = null,
): void {
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const synced = now.toISOString();

  // The start of this week on the user's calendar, found by walking back from now.
  const monday = mondayOf(localDay(now, timeZone));
  let weekStart = now.getTime();
  for (const step of [HOUR, MINUTE]) {
    while (localDay(new Date(weekStart - step), timeZone) >= monday) weekStart -= step;
  }
  /** A moment this week: 0 is its start, 1 is now. Done things are spread over the week so far. */
  const thisWeek = (part: number) =>
    new Date(weekStart + MINUTE + part * (now.getTime() - weekStart - 2 * MINUTE)).toISOString();

  writeSyncState(db, VIEWER_KEY, DEMO_VIEWER, now);
  writeSyncState(db, LAST_SYNC_KEY, synced, now);
  // The demo's own settings, never the user's: its stand-in Conductor, if any, and neglect as it is by default.
  writeConfigView(db, demoConfigView(conductorUrl), now);

  replaceRepos(
    db,
    REPOS.map((repo): Repository => {
      const [owner = '', name = ''] = repo.id.split('/');
      return {
        id: repo.id,
        owner,
        name,
        url: github(repo.id),
        description: repo.description,
        visibility: repo.private === true ? 'private' : 'public',
        relation: repo.relation ?? 'owner',
        isFork: repo.fork !== undefined,
        upstream: repo.fork ?? null,
        isArchived: false,
        defaultBranch: 'main',
        language: repo.language,
        stars: repo.stars ?? 0,
        forks: repo.forks ?? 0,
        openPullRequests: repo.prs ?? 0,
        openIssues: repo.issues ?? 0,
        pushedAt: ago(repo.quiet * DAY + 2 * HOUR),
        syncedAt: synced,
      };
    }),
  );

  /* ---- Pull requests and issues ---- */
  const pr = (
    repo: string,
    number: number,
    title: string,
    changes: Partial<PullRequest> = {},
  ): WorkItem => ({
    kind: 'pr',
    item: {
      id: `PR_${repo}_${number}`,
      repo,
      number,
      title,
      url: github(`${repo}/pull/${number}`),
      author: DEMO_VIEWER,
      isDraft: false,
      state: 'open',
      createdAt: ago(3 * DAY),
      updatedAt: ago(DAY),
      closedAt: null,
      headRef: `feat/${title.toLowerCase().split(' ').slice(0, 3).join('-')}`,
      baseRef: 'main',
      additions: 40 + ((number * 37) % 260),
      deletions: 8 + ((number * 13) % 90),
      changedFiles: 2 + (number % 9),
      reviewDecision: 'review-required',
      requestedReviewers: [],
      reviewRequests: [],
      reviews: [],
      mergeable: 'mergeable',
      checks: 'passing',
      commentCount: number % 5,
      lastComment: null,
      openThreads: 0,
      involvement: {
        mine: true,
        reviewRequested: false,
        assigned: false,
        mentioned: false,
        reviewed: false,
      },
      syncedAt: synced,
      ...changes,
    },
  });
  const theirs = (author: string, asked: number): Partial<PullRequest> => ({
    author,
    createdAt: ago(asked + 2 * HOUR),
    updatedAt: ago(asked),
    requestedReviewers: [DEMO_VIEWER],
    reviewRequests: [{ reviewer: DEMO_VIEWER, at: ago(asked) }],
    involvement: {
      mine: false,
      reviewRequested: true,
      assigned: false,
      mentioned: false,
      reviewed: false,
    },
  });
  const merged = (part: number): Partial<PullRequest> => ({
    state: 'merged',
    createdAt: new Date(Date.parse(thisWeek(part)) - 5 * HOUR).toISOString(),
    updatedAt: thisWeek(part),
    closedAt: thisWeek(part),
    reviewDecision: 'approved',
  });
  const reviewedByMe = (author: string, part: number): Partial<PullRequest> => ({
    author,
    updatedAt: thisWeek(part),
    reviewDecision: 'approved',
    reviewRequests: [
      { reviewer: DEMO_VIEWER, at: new Date(Date.parse(thisWeek(part)) - 3 * HOUR).toISOString() },
    ],
    reviews: [{ author: DEMO_VIEWER, state: 'approved', at: thisWeek(part) }],
    involvement: {
      mine: false,
      reviewRequested: false,
      assigned: false,
      mentioned: false,
      reviewed: true,
    },
  });
  const comment = (author: string, at: string, url: string, excerpt: string) => ({
    author,
    at,
    url,
    excerpt,
    byBot: false,
  });

  const issue = (
    repo: string,
    number: number,
    title: string,
    changes: Partial<Issue> = {},
  ): WorkItem => ({
    kind: 'issue',
    item: {
      id: `I_${repo}_${number}`,
      repo,
      number,
      title,
      url: github(`${repo}/issues/${number}`),
      author: DEMO_VIEWER,
      state: 'open',
      createdAt: ago(20 * DAY),
      updatedAt: ago(2 * DAY),
      closedAt: null,
      labels: [],
      assignees: [],
      commentCount: 2,
      lastComment: null,
      involvement: {
        mine: true,
        reviewRequested: false,
        assigned: false,
        mentioned: false,
        reviewed: false,
      },
      syncedAt: synced,
      ...changes,
    },
  });

  const profiles = github('rowan-vale/atlas-cli/pull/58');
  saveWork(db, [
    // Needs the user.
    pr(
      'tidewater/harbor-web',
      482,
      'Migrate checkout form to server actions',
      theirs('imani-o', 4 * DAY + 3 * HOUR),
    ),
    pr(
      'tidewater/design-tokens',
      79,
      'Generate dark values from the light ramp',
      theirs('dev-priya', 3 * DAY + 5 * HOUR),
    ),
    pr(
      'fernhill-labs/quillmark',
      211,
      'Cache compiled templates between renders',
      theirs('kasper-lund', 5 * HOUR),
    ),
    pr('tidewater/harbor-api', 913, 'Add idempotency keys to payment webhooks', {
      headRef: 'feat/idempotency-keys',
      checks: 'failing',
      updatedAt: ago(5 * HOUR),
    }),
    pr('fernhill-labs/quillmark', 207, 'Streaming parser for nested block quotes', {
      mergeable: 'conflicting',
      updatedAt: ago(DAY + 2 * HOUR),
    }),
    pr('tidewater/harbor-web', 488, 'Lazy-load the order history table', {
      reviewDecision: 'changes-requested',
      reviews: [{ author: 'imani-o', state: 'changes-requested', at: ago(20 * HOUR) }],
      updatedAt: ago(20 * HOUR),
    }),
    pr('rowan-vale/atlas-cli', 58, 'Support config profiles per workspace', {
      updatedAt: ago(DAY + 6 * HOUR),
      commentCount: 4,
      lastComment: comment(
        'yuki-tan',
        ago(DAY + 6 * HOUR),
        `${profiles}#issuecomment-1`,
        'Should a profile inherit from the default one?',
      ),
    }),
    pr('rowan-vale/paper-trail', 12, 'Export the trail as CSV', {
      createdAt: ago(40 * DAY),
      updatedAt: ago(16 * DAY),
    }),
    issue('rowan-vale/dotfiles', 9, 'Prompt is slow in large repositories', {
      lastComment: comment(
        'kasper-lund',
        ago(3 * DAY),
        github('rowan-vale/dotfiles/issues/9#issuecomment-2'),
        'Does it still happen with the git status cache on?',
      ),
    }),

    // Moving: waiting on other people, or still being written.
    pr('tidewater/design-tokens', 77, 'Tighten the token contrast tests', {
      reviewDecision: 'approved',
      reviews: [{ author: 'yuki-tan', state: 'approved', at: ago(2 * HOUR) }],
      updatedAt: ago(2 * HOUR),
    }),
    pr('tidewater/harbor-api', 921, 'Add a retry budget to the sync client', {
      requestedReviewers: ['dev-priya'],
      reviewRequests: [{ reviewer: 'dev-priya', at: ago(DAY) }],
      updatedAt: ago(DAY),
    }),
    pr('rowan-vale/atlas-cli', 61, 'Document profile inheritance', {
      requestedReviewers: ['yuki-tan'],
      reviewRequests: [{ reviewer: 'yuki-tan', at: ago(6 * HOUR) }],
      updatedAt: ago(6 * HOUR),
    }),
    pr('rowan-vale/tinycron', 34, 'Normalise Windows paths in the scheduler', {
      isDraft: true,
      updatedAt: ago(2 * DAY),
    }),

    // Done this week.
    pr('tidewater/harbor-api', 905, 'Paginate the audit log endpoint', merged(0.95)),
    pr('fernhill-labs/docs-site', 140, 'Add search to the docs site', merged(0.8)),
    pr('tidewater/harbor-web', 476, 'Fix the flaky snapshot in the table tests', merged(0.6)),
    pr('rowan-vale/tinycron', 33, 'Cache the parsed crontab between ticks', merged(0.2)),
    pr(
      'fernhill-labs/quillmark',
      203,
      'Sandbox the template loader',
      reviewedByMe('kasper-lund', 0.55),
    ),
    pr('tidewater/design-tokens', 75, 'Colour ramp generator', reviewedByMe('dev-priya', 0.25)),
    issue('rowan-vale/tinycron', 29, 'Crash on an empty config file', {
      state: 'closed',
      closedAt: thisWeek(0.4),
      updatedAt: thisWeek(0.4),
    }),

    // Earlier weeks, for the statistics.
    ...Array.from({ length: 18 }, (_, index) => {
      const repo = REPOS[index % 6]?.id ?? 'tidewater/harbor-api';
      const closed = now.getTime() - (8 + index * 4.3) * DAY;
      return pr(repo, 700 + index, `Earlier change ${index + 1}`, {
        state: 'merged',
        createdAt: new Date(closed - (3 + ((index * 7) % 40)) * HOUR).toISOString(),
        updatedAt: new Date(closed).toISOString(),
        closedAt: new Date(closed).toISOString(),
        reviewDecision: 'approved',
      });
    }),
  ]);

  // Two problems the user cleared this week: they show as done.
  const cleared = db.prepare(
    'INSERT INTO need_log (id, kind, repo, title, seen_at, cleared_at) VALUES (?, ?, ?, ?, ?, ?)',
  );
  cleared.run(
    'unanswered-comment:PR_rowan-vale/atlas-cli_57',
    'unanswered-comment',
    'rowan-vale/atlas-cli',
    'Read the workspace file once per run',
    ago(6 * DAY),
    thisWeek(0.7),
  );
  cleared.run(
    'unpushed:/home/rowan/code/dotfiles',
    'unpushed',
    'rowan-vale/dotfiles',
    '4 unpushed commits on main',
    ago(8 * DAY),
    thisWeek(0.35),
  );

  /* ---- Workflow runs ---- */
  let runId = 9000;
  const run = (
    repo: string,
    branch: string,
    startedAgo: number,
    seconds: number | null,
    state: CiRun['state'],
    workflow = 'CI',
  ): CiRun => {
    const id = runId++;
    return {
      id,
      repo,
      workflow,
      branch,
      event: 'push',
      state,
      conclusion: state === 'passing' ? 'success' : state === 'failing' ? 'failure' : null,
      url: github(`${repo}/actions/runs/${id}`),
      actor: DEMO_VIEWER,
      startedAt: ago(startedAgo),
      updatedAt: ago(Math.max(0, startedAgo - (seconds ?? 0) * 1000)),
      durationSeconds: seconds,
    };
  };
  const history = (repo: string, seconds: number, count = 6) =>
    Array.from({ length: count }, (_, index) =>
      run(repo, 'main', (index + 1) * 19 * HOUR, seconds + ((index * 37) % 50) - 25, 'passing'),
    );
  saveRuns(db, [
    run('fernhill-labs/quillmark', 'main', 3 * MINUTE, null, 'running'),
    ...history('fernhill-labs/quillmark', 360),
    run('tidewater/harbor-api', 'feat/idempotency-keys', 5 * HOUR, 412, 'failing', 'Integration'),
    run('tidewater/harbor-api', 'feat/idempotency-keys', 9 * HOUR, 398, 'failing', 'Integration'),
    ...history('tidewater/harbor-api', 300),
    ...history('tidewater/harbor-web', 240),
    run('rowan-vale/tinycron', 'main', 2 * DAY, 95, 'failing'),
    run('rowan-vale/tinycron', 'main', 5 * DAY, 88, 'passing'),
    ...history('rowan-vale/atlas-cli', 130, 4),
    ...history('tidewater/design-tokens', 75, 4),
    ...history('fernhill-labs/docs-site', 110, 3),
  ]);

  /* ---- Clones on this machine ---- */
  const clone = (
    name: string,
    repoId: string | null,
    changes: Partial<LocalClone> = {},
  ): LocalClone => ({
    path: `/home/rowan/code/${name}`,
    name,
    repoId,
    hasRemote: repoId !== null,
    branch: 'main',
    upstream: repoId === null ? null : 'origin/main',
    ahead: repoId === null ? null : 0,
    behind: repoId === null ? null : 0,
    changed: 0,
    staged: 0,
    conflicted: 0,
    untracked: 0,
    stashes: 0,
    unpushedBranches: [],
    lastCommitAt: ago(DAY),
    ownCommitAt: null,
    scannedAt: synced,
    ...changes,
  });
  /** Saves a clone as first seen in its state some time ago, and again as seen now. */
  const cloned = (state: LocalClone, since = 0) => {
    if (since > 0) saveClone(db, { ...state, scannedAt: ago(since) });
    saveClone(db, state);
  };
  cloned(clone('harbor-api', 'tidewater/harbor-api', { lastCommitAt: ago(3 * HOUR) }));
  cloned(clone('harbor-web', 'tidewater/harbor-web', { lastCommitAt: ago(6 * HOUR), stashes: 1 }));
  cloned(clone('quillmark', 'fernhill-labs/quillmark', { behind: 2, lastCommitAt: ago(DAY) }));
  cloned(
    clone('notes-engine', 'rowan-vale/notes-engine', {
      branch: 'feat/sync-engine',
      upstream: 'origin/feat/sync-engine',
      ahead: 3,
      changed: 6,
      staged: 2,
      lastCommitAt: ago(40 * MINUTE),
    }),
    5 * HOUR,
  );
  cloned(clone('atlas-cli', 'rowan-vale/atlas-cli', { lastCommitAt: ago(DAY + 2 * HOUR) }));
  cloned(
    clone('ledger-lite', 'rowan-vale/ledger-lite', {
      branch: 'feat/csv-import',
      upstream: null,
      ahead: null,
      behind: null,
      unpushedBranches: ['feat/csv-import'],
      lastCommitAt: ago(9 * DAY),
    }),
    9 * DAY,
  );
  cloned(
    clone('homelab', 'rowan-vale/homelab', {
      changed: 11,
      untracked: 3,
      lastCommitAt: ago(12 * DAY),
    }),
    12 * DAY,
  );
  cloned(clone('tinycron', 'rowan-vale/tinycron', { lastCommitAt: ago(2 * DAY) }));
  cloned(clone('dotfiles', 'rowan-vale/dotfiles', { lastCommitAt: ago(4 * DAY) }));
  cloned(clone('advent-2026', 'rowan-vale/advent-2026', { lastCommitAt: ago(3 * DAY) }));
  cloned(clone('scratch-experiments', null, { lastCommitAt: ago(16 * DAY) }));
  seedDemoFindings(db, now);

  /* ---- A year of the user's commits ---- */
  const next = random(20260309);
  const commits: Commit[] = [];
  const commit = (repo: string, at: number) => {
    commits.push({
      repo,
      oid:
        Math.floor(next() * 0xffffffff)
          .toString(16)
          .padStart(8, '0') + commits.length.toString(16).padStart(6, '0'),
      at: new Date(at).toISOString(),
      additions: 4 + Math.floor(next() ** 2 * 220),
      deletions: 1 + Math.floor(next() ** 2 * 90),
    });
  };
  for (let day = 371; day >= 1; day--) {
    const start = now.getTime() - day * DAY;
    // Calendar weeks, counted from a fixed Monday, so a week of rest is a whole week on the page.
    const week = Math.floor(Date.parse(mondayOf(localDay(new Date(start), timeZone))) / (7 * DAY));
    // Some weeks are rest, and weekends are quieter. Rest is part of the picture.
    const rest = week % 9 === 4 || week % 13 === 6;
    const weekend = [0, 6].includes(new Date(start).getUTCDay());
    if (rest || (weekend && next() < 0.7)) continue;
    for (const repo of REPOS) {
      // Each repository has seasons: stretches of the year when it is worked on.
      const season = 0.5 + 0.5 * Math.sin(week / 3 + repo.weight * 9);
      if (day < repo.quiet || next() > repo.weight * season * 0.75) continue;
      const count = 1 + Math.floor(next() * 4 * repo.weight + next() * 2);
      for (let index = 0; index < count; index++) commit(repo.id, start + (8 + next() * 11) * HOUR);
    }
  }
  // This week so far, spread over its days.
  for (const [repo, count] of [
    ['tidewater/harbor-api', 14],
    ['tidewater/harbor-web', 9],
    ['fernhill-labs/quillmark', 6],
    ['rowan-vale/notes-engine', 8],
    ['rowan-vale/atlas-cli', 3],
    ['rowan-vale/tinycron', 2],
  ] as const) {
    for (let index = 0; index < count; index++) commit(repo, Date.parse(thisWeek(next())));
  }
  // The last commits that are not left to chance, made without the random source so the rest stays as it is.
  const last = new Map<string, number>();
  for (const repo of REPOS) {
    if (repo.lastCommit === undefined) continue;
    const at = now.getTime() - repo.lastCommit * DAY - 5 * HOUR;
    last.set(repo.id, at);
    commits.push({
      repo: repo.id,
      oid: `1a57c0de${commits.length.toString(16).padStart(6, '0')}`,
      at: new Date(at).toISOString(),
      additions: 18,
      deletions: 6,
    });
  }
  const made = commits.filter((entry) => {
    const at = Date.parse(entry.at);
    return at <= now.getTime() && at <= (last.get(entry.repo) ?? at);
  });
  saveCommits(db, made);
  seedDemoAgents(db, now, made);
  if (conductorUrl !== null) seedDemoConductor(db, now, conductorUrl);

  // Set aside until after the freeze, whatever happens there meanwhile.
  setPause(
    db,
    {
      repo: DEMO_ASIDE,
      reason: 'Waiting for the API freeze',
      until: addDays(localDay(now, timeZone), 10),
      endsOnActivity: false,
    },
    now,
  );

  /* ---- The feed: what happened lately ---- */
  let eventId = 1;
  const event = (
    kind: FeedKind,
    repo: string,
    actor: string,
    at: string,
    title: string,
    number: number | null = null,
    detail: string | null = null,
  ): FeedEvent => ({
    id: `demo-${eventId++}`,
    kind,
    repo,
    actor,
    at,
    title,
    number,
    detail,
    url: github(number === null ? repo : `${repo}/pull/${number}`),
  });
  const person = () => PEOPLE[Math.floor(next() * PEOPLE.length)] ?? 'imani-o';
  saveEvents(db, [
    event(
      'pr-merged',
      'tidewater/harbor-api',
      DEMO_VIEWER,
      thisWeek(0.95),
      'Paginate the audit log endpoint',
      905,
    ),
    event(
      'review',
      'tidewater/design-tokens',
      'yuki-tan',
      ago(2 * HOUR),
      'Tighten the token contrast tests',
      77,
      'Approved',
    ),
    event(
      'comment',
      'rowan-vale/atlas-cli',
      'yuki-tan',
      ago(DAY + 6 * HOUR),
      'Support config profiles per workspace',
      58,
      // An address is one long word: the page has to break it where a phone's screen ends.
      'The order is written down at https://docs.example.test/atlas/configuration/profiles/resolution-order#workspace-overrides',
    ),
    event(
      'review',
      'tidewater/harbor-web',
      'imani-o',
      ago(20 * HOUR),
      'Lazy-load the order history table',
      488,
      'Changes requested',
    ),
    event(
      'pr-opened',
      'fernhill-labs/quillmark',
      'kasper-lund',
      ago(5 * HOUR + 30 * MINUTE),
      'Cache compiled templates between renders',
      211,
    ),
    event(
      'pr-merged',
      'fernhill-labs/docs-site',
      DEMO_VIEWER,
      thisWeek(0.8),
      'Add search to the docs site',
      140,
    ),
    event(
      'pr-merged',
      'tidewater/harbor-web',
      DEMO_VIEWER,
      thisWeek(0.6),
      'Fix the flaky snapshot in the table tests',
      476,
    ),
    event(
      'review',
      'fernhill-labs/quillmark',
      DEMO_VIEWER,
      thisWeek(0.55),
      'Sandbox the template loader',
      203,
      'Approved',
    ),
    event('release', 'rowan-vale/atlas-cli', DEMO_VIEWER, thisWeek(0.45), 'v1.8.0'),
    event(
      'issue-closed',
      'rowan-vale/tinycron',
      DEMO_VIEWER,
      thisWeek(0.4),
      'Crash on an empty config file',
      29,
    ),
    event(
      'review',
      'tidewater/design-tokens',
      DEMO_VIEWER,
      thisWeek(0.25),
      'Colour ramp generator',
      75,
      'Approved',
    ),
    event(
      'pr-merged',
      'rowan-vale/tinycron',
      DEMO_VIEWER,
      thisWeek(0.2),
      'Cache the parsed crontab between ticks',
      33,
    ),
    ...Array.from({ length: 60 }, (_, index) => {
      const repo = REPOS[Math.floor(next() ** 2 * 9)] ?? REPOS[0];
      const at = ago((index + 1) * 5.3 * HOUR + next() * HOUR);
      const kinds: FeedKind[] = [
        'push',
        'push',
        'push',
        'comment',
        'pr-opened',
        'issue-opened',
        'review-comment',
      ];
      const kind = kinds[index % kinds.length] ?? 'push';
      const mine = kind === 'push' ? next() < 0.7 : next() < 0.3;
      const actor = mine ? DEMO_VIEWER : person();
      const id = repo?.id ?? 'tidewater/harbor-api';
      if (kind === 'push') {
        const pushed = 1 + Math.floor(next() * 5);
        const detail = pushed === 1 ? '1 commit' : `${String(pushed)} commits`;
        return event(kind, id, actor, at, 'main', null, detail);
      }
      return event(kind, id, actor, at, `Earlier change ${1 + (index % 18)}`, 700 + (index % 18));
    }),
  ]);
}
