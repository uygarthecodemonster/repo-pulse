import type { DoneItem, NeedItem, WeekDay, WeeklyReview } from '@repo-pulse/shared';

const day = (date: string, changes: Partial<WeekDay> = {}): WeekDay => ({
  day: date,
  commits: 0,
  merged: 0,
  reviewed: 0,
  resolved: 0,
  released: 0,
  closed: 0,
  mission: 0,
  ...changes,
});

export const doneItem = (id: string, changes: Partial<DoneItem> = {}): DoneItem => ({
  id,
  kind: 'merged',
  repo: 'tidewater/harbor-api',
  title: `Title of ${id}`,
  at: '2026-03-10T09:00:00.000Z',
  url: `https://github.com/tidewater/harbor-api/pull/${id}`,
  ...changes,
});

export const needItem = (id: string, changes: Partial<NeedItem> = {}): NeedItem => ({
  id,
  kind: 'unpushed',
  urgency: 'soon',
  repo: 'rowan-vale/ledger-lite',
  title: `Title of ${id}`,
  evidence: '',
  risk: '',
  since: '2026-03-03T15:00:00.000Z',
  primary: { label: 'Copy push command', method: 'copy', target: 'git push -u origin HEAD' },
  more: [],
  ...changes,
});

/** The week of Monday 9 March 2026, looked back on from Thursday: invented, like every name in it. */
export function review(changes: Partial<WeeklyReview> = {}): WeeklyReview {
  return {
    week: '2026-03-09',
    ends: '2026-03-15',
    weeksBack: 0,
    days: [
      day('2026-03-09', { commits: 3 }),
      day('2026-03-10', { commits: 5, merged: 1, reviewed: 1 }),
      day('2026-03-11', { commits: 2, resolved: 1 }),
      day('2026-03-12', { commits: 1 }),
      day('2026-03-13'),
      day('2026-03-14'),
      day('2026-03-15'),
    ],
    totals: {
      week: '2026-03-09',
      commits: 11,
      merged: 1,
      agentHours: 4.5,
      reviewed: 1,
      cleared: 1,
      released: 0,
      missions: 0,
    },
    previous: [
      { week: '2026-02-09', commits: 8, merged: 2, agentHours: 3, missions: 0 },
      { week: '2026-02-16', commits: 0, merged: 0, agentHours: 0, missions: 0 },
      { week: '2026-02-23', commits: 12, merged: 1, agentHours: 6, missions: 0 },
      { week: '2026-03-02', commits: 20, merged: 1, agentHours: 2.2, missions: 0 },
    ],
    projects: [
      { repo: 'tidewater/harbor-api', commits: 8, agentHours: 3.5, merged: 1, missions: 0 },
      { repo: 'rowan-vale/tinycron', commits: 3, agentHours: 0, merged: 0, missions: 0 },
      { repo: 'local:/home/rowan/tmp/scratch', commits: 0, agentHours: 1, merged: 0, missions: 0 },
    ],
    merged: [doneItem('905')],
    cleared: [
      doneItem('r1', { kind: 'reviewed', title: 'Cache the tide tables' }),
      doneItem('c1', { kind: 'resolved', title: 'Work pushed', url: null }),
    ],
    missions: [],
    stale: [
      needItem('stale', {
        kind: 'stale-pr',
        urgency: 'later',
        repo: 'rowan-vale/paper-trail',
        primary: {
          label: 'Open pull request',
          method: 'link',
          target: 'https://github.com/rowan-vale/paper-trail/pull/7',
        },
      }),
    ],
    atRisk: [needItem('secret', { kind: 'secret', urgency: 'now' }), needItem('unpushed')],
    activeWeeks: { active: 2, of: 3, longest: { weeks: 1, from: '2026-03-09', to: '2026-03-15' } },
    ...changes,
  };
}
