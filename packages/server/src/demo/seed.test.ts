import { describe, expect, it } from 'vitest';
import { loadFeed } from '../data/activity.js';
import { loadAgents } from '../data/load-agents.js';
import { loadReview } from '../data/load-review.js';
import { loadStats } from '../data/load-stats.js';
import { loadOverview } from '../data/overview.js';
import { loadRepoRows } from '../data/repos.js';
import { trackNeeds } from '../data/track-needs.js';
import { openDatabase } from '../db/open.js';
import { Bus } from '../sync/bus.js';
import { seedDemo } from './seed.js';

// Thursday afternoon, and the first minutes of a Monday: the demo has to hold up on both.
const THURSDAY = new Date('2026-03-12T15:00:00.000Z');
const MONDAY = new Date('2026-03-09T00:20:00.000Z');
/** Where the demo's stand-in Conductor would be. Nothing listens there: the seed only names it. */
const STAND_IN = 'http://127.0.0.1:4400';

function demo(now: Date) {
  const db = openDatabase(':memory:');
  seedDemo(db, now, 'UTC', STAND_IN);
  trackNeeds({ db, bus: new Bus(), now: () => now });
  return db;
}
const count = <T>(items: readonly T[], key: (item: T) => string) =>
  items.reduce<Record<string, number>>(
    (counts, item) => ({ ...counts, [key(item)]: (counts[key(item)] ?? 0) + 1 }),
    {},
  );

describe('seedDemo', () => {
  it('shows every state of work, with a few things that cannot wait', () => {
    const overview = loadOverview(demo(THURSDAY), { now: THURSDAY, timeZone: 'UTC' });
    expect(count(overview.needs, (need) => need.urgency)).toEqual({ now: 5, soon: 12, later: 3 });
    expect(count(overview.needs, (need) => need.kind)).toEqual({
      secret: 1,
      'agent-waiting': 1,
      'mission-waiting': 1,
      'review-requested': 3,
      'checks-failing': 1,
      conflict: 1,
      'changes-requested': 1,
      'unanswered-comment': 2,
      'mission-failed': 1,
      'mission-stalled': 1,
      'mission-review': 1,
      'mission-capped': 1,
      unpushed: 1,
      uncommitted: 1,
      'ci-failing': 1,
      'stale-pr': 1,
      // One project the user stopped working on; the one set aside is not raised.
      'project-quiet': 1,
    });
    expect(count(overview.moving, (item) => item.kind)).toEqual({
      'mission-running': 1,
      'agent-working': 1,
      'ci-running': 1,
      'ready-to-merge': 1,
      'in-review': 2,
      draft: 1,
      branch: 1,
    });
    expect(count(overview.done, (item) => item.kind)).toEqual({
      merged: 4,
      reviewed: 2,
      resolved: 2,
      released: 1,
      closed: 1,
      mission: 1,
    });
    expect(overview.moving.find((item) => item.kind === 'ci-running')?.progress).toBeCloseTo(
      0.5,
      1,
    );
    expect(count(overview.fleet, (tile) => tile.state)).toMatchObject({
      now: 4,
      moving: 1,
      asleep: 1,
      aside: 1,
    });
    expect(overview.fleet).toHaveLength(16);
    expect(overview.week.reduce((sum, day) => sum + day.commits, 0)).toBeGreaterThan(30);
  });

  it('has one project gone quiet, with a team to send from the stand-in, and one set aside', () => {
    const overview = loadOverview(demo(THURSDAY), { now: THURSDAY, timeZone: 'UTC' });
    const quiet = overview.needs.filter((need) => need.kind === 'project-quiet');
    expect(quiet.map((need) => [need.repo, need.title])).toEqual([
      ['rowan-vale/homelab', 'homelab has been quiet for 5 weeks'],
    ]);
    expect(quiet[0]?.primary).toMatchObject({ label: 'Send a team' });
    expect(new URL(quiet[0]?.primary.target ?? '').origin).toBe(STAND_IN);
    expect(
      overview.needs.find((need) => need.kind === 'mission-stalled')?.more.map((a) => a.label),
    ).toContain('Send a team');

    expect(overview.aside).toEqual([
      {
        repo: 'tidewater/infra',
        name: 'infra',
        reason: 'Waiting for the API freeze',
        until: '2026-03-22',
        endsOnActivity: false,
      },
    ]);
    expect(overview.needs.some((need) => need.repo === 'tidewater/infra')).toBe(false);
    expect(overview.fleet.find((tile) => tile.name === 'infra')?.state).toBe('aside');
  });

  it('has a Conductor at work, read as the stand-in would answer, and no Conductor without one', () => {
    const db = demo(THURSDAY);
    const agents = loadAgents(db, THURSDAY, 'UTC');
    // The teams that wait for the user come first: one asks, one is ready to review, one is held at its budget.
    expect(agents.swarms.map((swarm) => [swarm.name, swarm.live, swarm.sessions.length])).toEqual([
      ['Payments retry', true, 6],
      ['Docs pass', true, 0],
      ['Fixture cleanup', true, 0],
      ['Search index', true, 5],
      ['Timezone fixes', true, 0],
    ]);
    // A team that waits on a review or a budget says what its need on the overview says.
    const needs = loadOverview(db, { now: THURSDAY, timeZone: 'UTC' }).needs;
    const turns = agents.swarms.flatMap((swarm) => swarm.turn ?? []);
    expect(turns.map((turn) => [turn.kind, turn.primary.label])).toEqual([
      ['mission-review', 'Review result'],
      ['mission-capped', 'Open mission'],
    ]);
    for (const turn of turns) expect(turn).toEqual(needs.find((need) => need.id === turn.id));
    // The teams' sessions are theirs, and none of them is the one the demo keeps at work.
    const teams = new Set(agents.swarms.flatMap((swarm) => swarm.sessions.map((one) => one.id)));
    expect(agents.sessions.some((session) => teams.has(session.id))).toBe(false);
    for (const swarm of agents.swarms) {
      for (const session of swarm.sessions) {
        expect(session.state).not.toBe('working');
        expect(session.repo).toBe(swarm.repo);
      }
    }

    const none = openDatabase(':memory:');
    seedDemo(none, THURSDAY, 'UTC');
    const off = loadOverview(none, { now: THURSDAY, timeZone: 'UTC' });
    expect(off.needs.some((need) => need.kind.startsWith('mission-'))).toBe(false);
    expect(loadAgents(none, THURSDAY, 'UTC').swarms).toEqual([]);
    // Without its stand-in, the quiet project is offered a way back that is not Conductor's.
    expect(off.needs.find((need) => need.kind === 'project-quiet')?.primary.label).not.toBe(
      'Send a team',
    );
  });

  it('keeps everything done inside the week, even minutes after it began', () => {
    const overview = loadOverview(demo(MONDAY), { now: MONDAY, timeZone: 'UTC' });
    expect(overview.done).toHaveLength(10);
    expect(overview.week[0]?.merged).toBe(4);
    expect(overview.needs.length).toBeGreaterThan(8);
  });

  it('has a week worth looking back on, and one before it', () => {
    const db = demo(THURSDAY);
    const review = loadReview(db, THURSDAY, 'UTC');
    expect(review.weeksBack).toBe(0);
    expect(review.totals.commits).toBeGreaterThan(30);
    expect(review.totals.merged).toBe(4);
    expect(review.totals.agentHours).toBeGreaterThan(1);
    expect(review.projects.length).toBeGreaterThan(4);
    expect(review.projects.some((project) => project.agentHours > 0)).toBe(true);
    expect(review.merged).toHaveLength(4);
    // The stand-in Conductor's finished mission is in the comparison and in its project's row.
    expect(review.totals.missions).toBe(1);
    expect(review.projects.find((project) => project.missions > 0)).toMatchObject({
      repo: 'rowan-vale/atlas-cli',
      missions: 1,
    });
    expect(review.cleared.length).toBeGreaterThan(3);
    expect(review.atRisk.map((need) => need.kind)).toContain('secret');
    expect(review.stale.length).toBeGreaterThan(0);
    expect(review.previous).toHaveLength(4);
    expect(review.previous.every((week) => week.commits > 0)).toBe(true);
    expect(review.activeWeeks.longest).not.toBeNull();

    const last = loadReview(db, THURSDAY, 'UTC', 1);
    expect(last.week).toBe(review.previous.at(-1)?.week);
    expect(last.totals.commits).toBe(review.previous.at(-1)?.commits);
  });

  it('fills the table, the statistics and the feed', () => {
    const db = demo(THURSDAY);
    const rows = loadRepoRows(db, THURSDAY, 'UTC');
    expect(rows).toHaveLength(16);
    expect(rows.filter((row) => row.local !== null)).toHaveLength(11);
    expect(count(rows, (row) => row.health.grade)).toMatchObject({
      good: expect.any(Number) as number,
      fair: expect.any(Number) as number,
    });

    const stats = loadStats(db, THURSDAY, 'UTC');
    expect(stats.heatmap.total).toBeGreaterThan(800);
    expect(stats.activeWeeks.active).toBeLessThan(stats.activeWeeks.of);
    expect(stats.weekly.repos).toHaveLength(7);
    expect(stats.cycleTime.count).toBeGreaterThan(15);
    expect(stats.reviewTurnaround.count).toBe(2);
    expect(stats.stars.map((entry) => entry.repo)[0]).toBe('fernhill-labs/quillmark');

    const feed = loadFeed(db, { limit: 500 });
    expect(feed.length).toBeGreaterThan(80);
    expect(feed.some((entry) => entry.involvesMe)).toBe(true);
    expect(feed.every((entry) => Date.parse(entry.at) <= THURSDAY.getTime())).toBe(true);
  });

  it('shows agents in every state, and twelve weeks of their work', () => {
    const agents = loadAgents(demo(THURSDAY), THURSDAY, 'UTC');
    expect(count(agents.sessions, (session) => session.state)).toMatchObject({
      waiting: 1,
      working: 1,
      failed: 1,
      unknown: 1,
      done: expect.any(Number) as number,
    });
    expect(agents.sessions[0]).toMatchObject({
      state: 'waiting',
      repo: 'tidewater/harbor-api',
      branch: 'feat/idempotency-keys',
      title: null,
    });
    expect(agents.sessions.every((session) => session.repo !== null)).toBe(true);
    expect(agents.unrecognised).toBe(0);
    // Every week but the weeks of rest has agent hours, and no week is unbelievable.
    expect(agents.weeks.filter((week) => week.hours > 0).length).toBeGreaterThan(8);
    expect(Math.max(...agents.weeks.map((week) => week.hours))).toBeLessThan(40);
    // Part of the work is the agents', part is not.
    const made = agents.weeks.reduce((sum, week) => sum + week.agentCommits, 0);
    const other = agents.weeks.reduce((sum, week) => sum + week.otherCommits, 0);
    expect(made / (made + other)).toBeGreaterThan(0.2);
    expect(made / (made + other)).toBeLessThan(0.7);
    expect(agents.timeline.rows.length).toBeGreaterThan(3);

    // Minutes into a week, nothing lies in the future or runs backwards.
    const early = loadAgents(demo(MONDAY), MONDAY, 'UTC');
    for (const row of early.timeline.rows) {
      for (const span of row.spans) {
        expect(span.from <= span.to).toBe(true);
        expect(span.to <= MONDAY.toISOString()).toBe(true);
      }
    }
    expect(early.sessions.every((session) => session.activeMs >= 0)).toBe(true);
  });

  it('is the same every time', () => {
    const one = loadStats(demo(THURSDAY), THURSDAY, 'UTC');
    const two = loadStats(demo(THURSDAY), THURSDAY, 'UTC');
    expect(two).toEqual(one);
  });

  it('holds nothing but invented names', () => {
    const db = demo(THURSDAY);
    const text = JSON.stringify([
      loadOverview(db, { now: THURSDAY, timeZone: 'UTC' }),
      loadFeed(db, { limit: 500 }),
    ]);
    const owners = new Set(
      [...text.matchAll(/github\.com\/([a-z0-9-]+)\//g)].map((match) => match[1]),
    );
    expect([...owners].sort()).toEqual(['fernhill-labs', 'rowan-vale', 'tidewater']);
  });
});
