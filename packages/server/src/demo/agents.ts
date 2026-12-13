import type { DatabaseSync } from 'node:sqlite';
import { CONDUCTOR_CONTRACT, type Commit, type TreeAgent } from '@repo-pulse/shared';
import { saveAgentEvent } from '../claude/live-store.js';
import { saveSession } from '../claude/session-store.js';
import { emptyTally, type LastEntry, type Span, type Tally } from '../claude/tally.js';
import { takeMarks } from '../conductor/marks.js';

/*
 * The demo's coding agents. Like the rest of the demo they are invented:
 * no transcript is read, and the sessions are written through the store
 * the real reader uses, so the page shows what real sessions would.
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** The folders of the demo's clones that agents work in, by repository. */
const FOLDERS: Record<string, string> = {
  'tidewater/harbor-api': 'harbor-api',
  'tidewater/harbor-web': 'harbor-web',
  'fernhill-labs/quillmark': 'quillmark',
  'rowan-vale/notes-engine': 'notes-engine',
  'rowan-vale/atlas-cli': 'atlas-cli',
  'rowan-vale/tinycron': 'tinycron',
};
const folderOf = (name: string) => `/home/rowan/code/${name}`;

/** The session that is at work for as long as the demo runs. */
const WORKING = '6f1d2c3a-8b47-4e19-a5d0-3c9e7f21b604';
const WAITING = 'b2a94e07-51c8-4f3d-9e6a-70d1c8f4a352';

function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface DemoSession {
  id: string;
  folder: string;
  /** The folder it works in, when it is not the clone's own. */
  cwd?: string;
  branch: string;
  spans: { from: number; to: number }[];
  commits?: number[];
  last: LastEntry;
  turns: number;
}

/** What a session of this length would have called and used. */
function tallyOf(session: DemoSession, next: () => number): Tally {
  const iso = (time: number) => new Date(time).toISOString();
  const cwd = session.cwd ?? folderOf(session.folder);
  const minutes = session.spans.reduce((sum, span) => sum + (span.to - span.from), 0) / MINUTE;
  const calls = (share: number) => Math.round(minutes * share * (0.7 + next() * 0.6));
  const tools = Object.fromEntries(
    (
      [
        ['Read', calls(0.55)],
        ['Edit', calls(0.35)],
        ['Bash', calls(0.3)],
        ['Grep', calls(0.2)],
        ['Glob', calls(0.06)],
        ['Write', calls(0.05)],
      ] as const
    ).filter(([, count]) => count > 0),
  );
  const spans: Span[] = session.spans.map((span) => ({
    from: iso(span.from),
    to: iso(span.to),
    cwd,
  }));
  return {
    ...emptyTally(),
    recognised: Math.round(minutes * 4) + 2,
    startedAt: spans[0]?.from ?? null,
    lastAt: spans.at(-1)?.to ?? null,
    cwd,
    branch: session.branch,
    version: '2.1.0',
    turns: session.turns,
    tools,
    tokens: {
      input: Math.round(minutes * 240),
      output: Math.round(minutes * 620),
      cacheRead: Math.round(minutes * 21_000),
      cacheWrite: Math.round(minutes * 1_900),
    },
    spans,
    commits: (session.commits ?? []).map(iso),
    last: session.last,
  };
}

/**
 * Adds the demo's agent sessions: one that waits for the user, one at
 * work, one that failed, one that went quiet, and twelve weeks of finished
 * ones, placed around some of the demo's commits so that part of the work
 * shows as likely agent-made.
 */
export function seedDemoAgents(db: DatabaseSync, now: Date, commits: readonly Commit[]): void {
  const next = random(20261207);
  const at = now.getTime();
  const hex = (length: number) =>
    Array.from({ length }, () => Math.floor(next() * 16).toString(16)).join('');
  const sessions: DemoSession[] = [
    {
      id: WAITING,
      folder: 'harbor-api',
      branch: 'feat/idempotency-keys',
      spans: [{ from: at - 52 * MINUTE, to: at - 6 * MINUTE }],
      last: 'tool-use',
      turns: 4,
    },
    {
      id: WORKING,
      folder: 'notes-engine',
      branch: 'feat/sync-engine',
      spans: [{ from: at - 58 * MINUTE, to: at - 15_000 }],
      commits: [at - 40 * MINUTE - 20_000],
      last: 'tool-result',
      turns: 3,
    },
    {
      id: 'e07c51d9-3a26-4b8f-8d14-95f0a2c6b731',
      folder: 'tinycron',
      branch: 'fix/dst-skipped-hour',
      spans: [{ from: at - 27 * HOUR, to: at - 27 * HOUR + 24 * MINUTE }],
      last: 'error',
      turns: 2,
    },
    {
      id: '49d8e6b2-7f03-4c5a-b1e9-2a6d0f8c3e17',
      folder: 'quillmark',
      branch: 'main',
      spans: [{ from: at - 2 * DAY - 3 * HOUR, to: at - 2 * DAY - 2 * HOUR - 20 * MINUTE }],
      last: 'tool-use',
      turns: 1,
    },
  ];

  // Finished sessions: a day's commits in one repository, each with the stretch of work before it.
  const days = new Map<string, { folder: string; times: number[] }>();
  for (const commit of commits) {
    const folder = FOLDERS[commit.repo];
    const time = Date.parse(commit.at);
    if (folder === undefined || time < at - 86 * DAY || time > at - 20 * MINUTE) continue;
    const key = `${commit.repo} ${commit.at.slice(0, 10)}`;
    const day = days.get(key) ?? { folder, times: [] };
    day.times.push(time);
    days.set(key, day);
  }
  for (const { folder, times } of days.values()) {
    if (next() > 0.55) continue;
    const spans: { from: number; to: number }[] = [];
    for (const time of times.sort((a, b) => a - b)) {
      const span = {
        from: Math.round(time - (20 + next() * 70) * MINUTE),
        to: Math.round(Math.min(time + (1 + next() * 3) * MINUTE, at - 12 * MINUTE)),
      };
      const before = spans.at(-1);
      // Two commits close together are one stretch of work.
      if (before !== undefined && span.from <= before.to + 5 * MINUTE) before.to = span.to;
      else spans.push(span);
    }
    sessions.push({
      id: `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`,
      folder,
      branch:
        next() < 0.6
          ? 'main'
          : `agent/${['cleanup', 'tests', 'docs', 'refactor'][Math.floor(next() * 4)] ?? 'cleanup'}`,
      spans,
      commits: times.map((time) => time - 15_000),
      last: 'end-turn',
      turns: spans.length + Math.floor(next() * 3),
    });
  }

  for (const session of sessions) {
    saveSession(db, {
      file: `/home/rowan/.claude/projects/${session.folder}/${session.id}.jsonl`,
      id: session.id,
      size: 1,
      modifiedMs: session.spans.at(-1)?.to ?? at,
      readTo: 1,
      withTitles: false,
      tally: tallyOf(session, next),
    });
  }
  saveAgentEvent(
    db,
    { event: 'waiting', session: WAITING, cwd: folderOf('harbor-api') },
    new Date(at - 5 * MINUTE),
  );
  keepDemoAgentWorking(db, now);
}

/** Says, as a hook would, that the demo's working session did something just now. */
export function keepDemoAgentWorking(db: DatabaseSync, now: Date): void {
  saveAgentEvent(db, { event: 'active', session: WORKING, cwd: folderOf('notes-engine') }, now);
}

/** One of the stand-in Conductor's teams, as the demo seeds the sessions of its agents. */
export interface DemoTeam {
  mission: string;
  /** The project, `owner/name`, as Conductor names it. */
  project: string;
  agents: readonly TreeAgent[];
}

/** The last word of a session that ended in an agent's state. */
function lastOf(state: string): LastEntry {
  if (state === 'done') return 'end-turn';
  return ['waiting', 'approval', 'stuck'].includes(state) ? 'tool-use' : 'tool-result';
}

/**
 * Adds a session for each agent of the stand-in's teams that names one, in
 * the agent's worktree, marked as the hook marks Conductor's sessions. Each
 * was last heard of before the window in which a session counts as at work,
 * so the demo's own working and waiting sessions stay the ones at work.
 */
export function seedDemoTeamSessions(
  db: DatabaseSync,
  now: Date,
  teams: readonly DemoTeam[],
): void {
  // A random source of their own, so the other sessions are the same with or without them.
  const next = random(20261213);
  const at = now.getTime();
  for (const { mission, project, agents } of teams) {
    const slug = project.split('/').at(-1) ?? project;
    for (const agent of agents) {
      if (agent.sessionId === null || agent.startedAt === null) continue;
      const from = Date.parse(agent.startedAt);
      const end = agent.endedAt === null ? at : Date.parse(agent.endedAt);
      const to = Math.min(end, at - 4 * MINUTE);
      if (to - from < MINUTE) continue;
      const cwd = `/home/rowan/.conductor/worktrees/${slug}/${mission}/${agent.name}`;
      const session: DemoSession = {
        id: agent.sessionId,
        folder: slug,
        cwd,
        branch: `conductor/${mission}/${agent.name}`,
        spans: [{ from, to }],
        last: lastOf(agent.state),
        turns: 1 + Math.floor(next() * 4),
      };
      saveSession(db, {
        file: `/home/rowan/.claude/projects/${cwd.replaceAll(/[/.]/g, '-')}/${session.id}.jsonl`,
        id: session.id,
        size: 1,
        modifiedMs: to,
        readTo: 1,
        withTitles: false,
        tally: tallyOf(session, next),
      });
      takeMarks(
        db,
        {
          event: 'active',
          session: session.id,
          cwd,
          conductor: {
            contract: CONDUCTOR_CONTRACT,
            mission,
            agent: agent.id,
            parent: agent.parent,
            depth: agent.depth,
            name: agent.name,
            project,
          },
        },
        '',
        new Date(to),
      );
    }
  }
}
