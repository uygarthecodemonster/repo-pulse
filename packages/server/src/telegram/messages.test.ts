import type { DoneItem, NeedItem, WeeklyReview } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { alertText, digestText, needLine, weeklyText, type Wording } from './messages.js';

const NOW = new Date('2026-03-09T07:00:00.000Z');
const PUBLIC = new Set(['fernhill-labs/quillmark', 'rowan-vale/tinycron']);
const wording = (changes: Partial<Wording> = {}): Wording => ({
  named: (repo) => PUBLIC.has(repo),
  now: NOW,
  timeZone: 'UTC',
  ...changes,
});
const everything = wording({ named: () => true });

const need = (kind: NeedItem['kind'], changes: Partial<NeedItem> = {}): NeedItem => ({
  id: `${kind}:${changes.repo ?? 'x'}:${changes.title ?? ''}`,
  kind,
  urgency: 'soon',
  repo: 'fernhill-labs/quillmark',
  title: 'Sandbox the template loader',
  evidence: 'EVIDENCE that must never be sent',
  risk: 'RISK that must never be sent',
  since: '2026-03-08T07:00:00.000Z',
  primary: { label: 'Open', method: 'link', target: 'https://example.test/secret-link' },
  more: [],
  ...changes,
});

describe('needLine', () => {
  it('names a public repository and the pull request, with what is wrong in words', () => {
    expect(needLine(need('review-requested'), wording())).toBe(
      '• Sandbox the template loader (review requested) · fernhill-labs/quillmark',
    );
    expect(needLine(need('conflict'), wording())).toBe(
      '• Sandbox the template loader (conflicts) · fernhill-labs/quillmark',
    );
    expect(needLine(need('ci-failing', { title: 'CI failing on main' }), wording())).toBe(
      '• CI is failing on the default branch · fernhill-labs/quillmark',
    );
  });

  it('names nothing in a repository that is not public', () => {
    const hidden = need('review-requested', {
      repo: 'tidewater/harbor-api',
      title: 'Add idempotency keys to payment webhooks',
    });
    expect(needLine(hidden, wording())).toBe(
      '• A review is requested from you · a private repository',
    );
    expect(needLine(need('unpushed', { repo: 'local:/home/rowan/code/scratch' }), wording())).toBe(
      '• Commits that are only on one machine · a private repository',
    );
  });

  it('names a private repository when the user turned that on, a local clone by its folder', () => {
    expect(
      needLine(
        need('checks-failing', { repo: 'tidewater/harbor-api', title: 'Add keys' }),
        everything,
      ),
    ).toBe('• Add keys (checks failing) · tidewater/harbor-api');
    expect(needLine(need('unpushed', { repo: 'local:C:\\code\\scratch' }), everything)).toBe(
      '• Commits that are only on one machine · scratch',
    );
  });

  it('never sends the title of a secret or of a waiting agent, even where names are allowed', () => {
    expect(needLine(need('secret', { title: 'Secret in config/deploy.env' }), everything)).toBe(
      '• A secret in uncommitted work · fernhill-labs/quillmark',
    );
    expect(
      needLine(need('agent-waiting', { title: 'Rewrite the billing module' }), everything),
    ).toBe('• An agent is waiting for you · fernhill-labs/quillmark');
  });
});

describe('what Conductor waits for', () => {
  const kinds = [
    'mission-waiting',
    'mission-failed',
    'mission-stalled',
    'mission-review',
    'mission-capped',
  ] as const;

  it('never sends a mission’s name, its project or Conductor’s words, even where names are allowed', () => {
    const lines = kinds.map((kind) =>
      needLine(need(kind, { title: 'Payments retry is ready to review' }), everything),
    );
    expect(lines).toEqual([
      '• Conductor is waiting for you',
      '• A mission in Conductor failed',
      '• A mission in Conductor has stalled',
      '• A mission in Conductor is ready to review',
      '• A mission in Conductor is held at its budget',
    ]);
    expect(needLine(need('mission-waiting'), { named: () => false })).toBe(
      '• Conductor is waiting for you',
    );
    const text = digestText(
      kinds.map((kind) =>
        need(kind, {
          urgency: kind === 'mission-waiting' ? 'now' : 'soon',
          title: 'Payments retry',
        }),
      ),
      everything,
    );
    expect(text).not.toMatch(/Payments retry|quillmark|EVIDENCE|RISK|example\.test/);
  });

  it('counts missions with the rest', () => {
    const text = digestText(
      [
        need('mission-waiting', { title: 'a' }),
        need('mission-waiting', { title: 'b' }),
        need('mission-failed'),
        need('mission-stalled'),
        need('mission-review', { title: 'a' }),
        need('mission-review', { title: 'b' }),
        need('mission-capped', { title: 'a' }),
        need('mission-capped', { title: 'b' }),
      ],
      wording(),
    );
    expect(text.split('\n').at(-1)).toBe(
      'Also: 2 missions waiting in Conductor, 1 failed mission, 1 stalled mission, 2 missions ready to review, 2 missions held at their budget.',
    );
  });
});

describe('digestText', () => {
  it('says that nothing needs the user when nothing does', () => {
    expect(digestText([], wording())).toBe(
      'repo-pulse · Monday 9 March\n\nNothing needs you this morning.',
    );
  });

  it('lists what cannot wait, failing CI and work at risk, and counts the rest', () => {
    const needs = [
      need('secret', { urgency: 'now', repo: 'rowan-vale/tinycron' }),
      need('agent-waiting', { urgency: 'now', repo: 'tidewater/harbor-api' }),
      need('checks-failing', { repo: 'tidewater/harbor-api', title: 'Add keys' }),
      need('ci-failing', { repo: 'rowan-vale/tinycron', title: 'CI failing on main' }),
      need('unpushed', { repo: 'rowan-vale/ledger-lite' }),
      need('review-requested'),
      need('review-requested', { title: 'Another' }),
      need('unanswered-comment'),
      need('stale-pr', { urgency: 'later' }),
    ];
    expect(digestText(needs, wording()).split('\n')).toEqual([
      'repo-pulse · Monday 9 March',
      '',
      '9 things need you, 2 of them now.',
      '',
      "Can't wait",
      '• A secret in uncommitted work · rowan-vale/tinycron',
      '• An agent is waiting for you · a private repository',
      '',
      'CI failing',
      '• Checks are failing on a pull request of yours · a private repository',
      '• CI is failing on the default branch · rowan-vale/tinycron',
      '',
      'Unpushed work at risk',
      '• Commits that are only on one machine · a private repository',
      '',
      'Also: 2 reviews requested, 1 comment to answer, 1 stale pull request.',
    ]);
  });

  it('only counts the projects gone quiet, and names none of them', () => {
    const tinycron = need('project-quiet', {
      urgency: 'later',
      repo: 'rowan-vale/tinycron',
      title: 'tinycron has been quiet for 4 weeks',
    });
    const ledger = need('project-quiet', { urgency: 'later', repo: 'rowan-vale/ledger-lite' });
    const text = digestText([tinycron, ledger], everything);
    expect(text.split('\n').at(-1)).toBe('Also: 2 projects gone quiet.');
    expect(text).not.toMatch(/tinycron|ledger-lite|has been quiet/);
    expect(digestText([tinycron], everything)).toContain('Also: 1 project gone quiet.');
    // Were one ever listed, it is named only where the repository may be.
    expect(needLine(tinycron, wording({ named: () => false }))).toBe(
      '• A project of yours has gone quiet · a private repository',
    );
  });

  it('leaves out the sections that are empty, and counts what a section does not list', () => {
    const many = Array.from({ length: 7 }, (_, index) =>
      need('unpushed', { repo: 'rowan-vale/tinycron', title: String(index) }),
    );
    expect(digestText(many, wording()).split('\n')).toEqual([
      'repo-pulse · Monday 9 March',
      '',
      '7 things need you, none of them urgently.',
      '',
      'Unpushed work at risk',
      ...Array.from(
        { length: 5 },
        () => '• Commits that are only on one machine · rowan-vale/tinycron',
      ),
      '… and 2 more',
    ]);
    expect(digestText([need('unpushed')], wording())).toContain('1 thing needs you');
  });

  it('writes the day on the user’s calendar', () => {
    const late = wording({
      now: new Date('2026-03-08T23:30:00.000Z'),
      timeZone: 'Europe/Amsterdam',
    });
    expect(digestText([], late)).toContain('Monday 9 March');
  });

  it('never carries the evidence, the risk or a link of a need', () => {
    const text = digestText(
      [need('secret', { urgency: 'now' }), need('review-requested'), need('unpushed')],
      everything,
    );
    expect(text).not.toMatch(/EVIDENCE|RISK|example\.test/);
  });
});

describe('alertText', () => {
  it('is one line for one thing, and a count for several', () => {
    expect(alertText([need('secret', { urgency: 'now' })], wording())).toBe(
      'repo-pulse · needs you now\n• A secret in uncommitted work · fernhill-labs/quillmark',
    );
    const several = Array.from({ length: 7 }, (_, index) =>
      need('agent-waiting', { title: String(index) }),
    );
    const lines = alertText(several, wording()).split('\n');
    expect(lines[0]).toBe('repo-pulse · 7 things need you now');
    expect(lines).toHaveLength(7);
    expect(lines.at(-1)).toBe('… and 2 more');
  });
});

describe('weeklyText', () => {
  const merged = (id: string, repo: string): DoneItem => ({
    id,
    kind: 'merged',
    repo,
    title: `Title of ${id}`,
    at: '2026-03-10T09:00:00.000Z',
    url: null,
  });
  const review = (changes: Partial<WeeklyReview> = {}): WeeklyReview => ({
    week: '2026-03-09',
    ends: '2026-03-15',
    weeksBack: 0,
    days: [],
    totals: {
      week: '2026-03-09',
      commits: 14,
      merged: 2,
      agentHours: 6.25,
      reviewed: 1,
      cleared: 2,
      released: 1,
      missions: 0,
    },
    previous: [],
    projects: [
      { repo: 'tidewater/harbor-api', commits: 8, agentHours: 4, merged: 1, missions: 0 },
      { repo: 'rowan-vale/tinycron', commits: 4, agentHours: 0, merged: 1, missions: 0 },
      {
        repo: 'local:/home/rowan/code/scratch',
        commits: 2,
        agentHours: 2.25,
        merged: 0,
        missions: 0,
      },
    ],
    merged: [merged('a', 'tidewater/harbor-api'), merged('b', 'rowan-vale/tinycron')],
    cleared: [],
    missions: [],
    stale: [need('stale-pr')],
    atRisk: [need('unpushed'), need('secret')],
    activeWeeks: { active: 43, of: 53, longest: null },
    ...changes,
  });

  it('gives the week in a sentence, then projects, merges and what is left', () => {
    expect(weeklyText(review(), wording()).split('\n')).toEqual([
      'repo-pulse · your week, 9–15 March',
      '',
      '2 pull requests merged, 1 review given, 2 problems cleared, 1 release, 14 commits in 3 projects and 6.3 agent hours.',
      '',
      'Worked on',
      '• rowan-vale/tinycron: 4 commits, 1 merged',
      '• 2 private repositories: 10 commits, 6.3 h of agents',
      '',
      'Merged',
      '• Title of b · rowan-vale/tinycron',
      '… and 1 more',
      '',
      'To take into next week: 2 at risk, 1 stale.',
      'Active in 43 of the last 53 weeks.',
    ]);
  });

  it('counts the missions Conductor finished, and never names one', () => {
    const finished = { ...merged('m', 'tidewater/harbor-api'), kind: 'mission' as const };
    const text = weeklyText(
      review({
        totals: { ...review().totals, missions: 2 },
        missions: [
          { ...finished, id: 'mission:m-1', title: 'Lint rules' },
          { ...finished, id: 'mission:m-2', title: 'Docs pass' },
        ],
      }),
      everything,
    );
    expect(text.split('\n')[2]).toBe(
      '2 pull requests merged, 2 missions finished, 1 review given, 2 problems cleared, 1 release, 14 commits in 3 projects and 6.3 agent hours.',
    );
    expect(text).not.toContain('Lint rules');
    expect(text).not.toContain('Docs pass');
  });

  it('never ties a mission to a project, named or not', () => {
    const projects = [
      { repo: 'rowan-vale/tinycron', commits: 4, agentHours: 0, merged: 1, missions: 1 },
      { repo: 'tidewater/harbor-api', commits: 0, agentHours: 0, merged: 0, missions: 2 },
      { repo: 'fernhill-labs/quarry', commits: 0, agentHours: 0, merged: 0, missions: 1 },
    ];
    const text = weeklyText(review({ projects }), everything);
    const lines = text.split('\n');
    expect(lines).toContain('• rowan-vale/tinycron: 4 commits, 1 merged');
    expect(text).not.toContain('tidewater/harbor-api:');
    expect(text).not.toContain('fernhill-labs/quarry');
    expect(lines.filter((line) => line.startsWith('• ') && line.includes('mission'))).toEqual([]);

    const hiddenOnly = weeklyText(review({ projects: projects.slice(1) }), wording());
    expect(hiddenOnly).not.toContain('Worked on');
    expect(hiddenOnly).not.toContain('private repositor');
  });

  it('names everything when the user turned that on', () => {
    const lines = weeklyText(review(), everything).split('\n');
    expect(lines).toContain('• tidewater/harbor-api: 8 commits, 1 merged, 4 h of agents');
    expect(lines).toContain('• scratch: 2 commits, 2.3 h of agents');
    expect(lines).toContain('• Title of a · tidewater/harbor-api');
    expect(lines.some((line) => line.includes('private'))).toBe(false);
  });

  it('counts merges it may not name, and says so when nothing is left over', () => {
    const lines = weeklyText(
      review({
        projects: [
          { repo: 'tidewater/harbor-api', commits: 0, agentHours: 0, merged: 2, missions: 0 },
        ],
        merged: [merged('a', 'tidewater/harbor-api'), merged('c', 'tidewater/harbor-api')],
        stale: [],
        atRisk: [],
        activeWeeks: { active: 0, of: 53, longest: null },
      }),
      wording(),
    ).split('\n');
    expect(lines).toContain('• 1 private repository');
    expect(lines).toContain('• 2 pull requests');
    expect(lines.at(-1)).toBe('Nothing is at risk or stale going into next week.');
  });

  it('calls a quiet week a quiet week', () => {
    const quiet = review({
      totals: {
        week: '2026-03-09',
        commits: 0,
        merged: 0,
        agentHours: 0,
        reviewed: 0,
        cleared: 0,
        released: 0,
        missions: 0,
      },
      projects: [],
      merged: [],
    });
    const lines = weeklyText(quiet, wording()).split('\n');
    expect(lines[2]).toBe('A quiet week: nothing was committed, merged or cleared.');
    expect(lines).not.toContain('Worked on');
    expect(lines).not.toContain('Merged');
  });

  it('lists five projects and counts the rest', () => {
    const projects = Array.from({ length: 7 }, (_, index) => ({
      repo: `rowan-vale/p${String(index)}`,
      commits: 7 - index,
      agentHours: 0,
      merged: 0,
      missions: 0,
    }));
    const lines = weeklyText(review({ projects, merged: [] }), everything).split('\n');
    expect(lines.filter((line) => line.startsWith('• rowan-vale/p'))).toHaveLength(5);
    expect(lines).toContain('… and 2 more');
  });
});
