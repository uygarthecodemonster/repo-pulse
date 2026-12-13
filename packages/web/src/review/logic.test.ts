import { describe, expect, it } from 'vitest';
import {
  comparisons,
  headline,
  hours,
  projectHref,
  projectName,
  projectWords,
  rangeWords,
  takeAlong,
  weekName,
} from './logic';
import { needItem, review } from './review.test-support';

describe('rangeWords', () => {
  it('writes a week as a span of days, the way the language does', () => {
    // The spaces around the dash differ between versions of the language data.
    const plain = (text: string) => text.replace(/\s*–\s*/, '–');
    expect(plain(rangeWords('2026-03-09', '2026-03-15', 'en-GB'))).toBe('9–15 March 2026');
    expect(plain(rangeWords('2026-03-30', '2026-04-05', 'en-GB'))).toBe('30 March–5 April 2026');
    expect(plain(rangeWords('2026-03-09', '2026-03-15', 'en-US'))).toBe('March 9–15, 2026');
    expect(rangeWords('2026-03-09', '2026-03-15')).toContain('2026');
  });
});

describe('weekName', () => {
  it('counts back from the running week', () => {
    expect([0, 1, 2, 4].map(weekName)).toEqual([
      'This week so far',
      'Last week',
      '2 weeks ago',
      '4 weeks ago',
    ]);
  });
});

describe('headline', () => {
  it('says the week in one sentence, what was finished first', () => {
    expect(headline(review())).toBe(
      '1 pull request merged, 1 review given, 1 problem cleared, 11 commits in 2 projects and 4.5 agent hours.',
    );
    const totals = { ...review().totals, merged: 0, reviewed: 0, cleared: 0, agentHours: 0 };
    expect(headline({ totals, projects: review().projects })).toBe('11 commits in 2 projects.');
    expect(
      headline({
        totals: { ...totals, commits: 0, merged: 2, released: 2 },
        projects: [],
      }),
    ).toBe('2 pull requests merged and 2 releases.');
    expect(headline({ totals: { ...totals, missions: 3 }, projects: review().projects })).toBe(
      '3 missions finished and 11 commits in 2 projects.',
    );
  });

  it('calls a week with nothing a quiet week, and nothing worse', () => {
    const totals = {
      ...review().totals,
      commits: 0,
      merged: 0,
      reviewed: 0,
      cleared: 0,
      agentHours: 0,
    };
    expect(headline({ totals, projects: [] })).toBe(
      'A quiet week: nothing was committed, merged or cleared.',
    );
  });
});

describe('takeAlong', () => {
  it('says what is still open, the things at risk first', () => {
    const [a, b] = [needItem('a'), needItem('b')];
    expect(takeAlong({ atRisk: [a, b], stale: [a] })).toBe(
      '2 things at risk and 1 stale to take into next week',
    );
    expect(takeAlong({ atRisk: [a], stale: [] })).toBe('1 thing at risk to take into next week');
    expect(takeAlong({ atRisk: [], stale: [a, b] })).toBe('2 stale to take into next week');
  });
});

describe('comparisons', () => {
  it('puts the week beside the four before it, with their mean and no verdict', () => {
    const [commits, merged, agentHours] = comparisons(review());
    expect(commits).toEqual({
      measure: 'commits',
      label: 'Commits',
      values: [8, 0, 12, 20, 11],
      weeks: ['2026-02-09', '2026-02-16', '2026-02-23', '2026-03-02', '2026-03-09'],
      usual: 10,
      words: '11, against 10 a week before',
    });
    expect(merged).toMatchObject({ label: 'Merged', usual: 1, values: [2, 0, 1, 1, 1] });
    expect(agentHours).toMatchObject({ usual: 2.8, words: '4.5, against 2.8 a week before' });
  });

  it('compares the missions Conductor finished only where one of the five weeks had one', () => {
    expect(comparisons(review()).map((comparison) => comparison.measure)).toEqual([
      'commits',
      'merged',
      'agentHours',
    ]);
    const base = review();
    const [oldest, ...rest] = base.previous;
    if (oldest === undefined) throw new Error('no weeks');
    // A week of only Conductor's work is no empty week beside the ones before it.
    const onlyMissions = { ...base.totals, commits: 0, merged: 0, agentHours: 0, missions: 2 };
    const missions = comparisons({ totals: onlyMissions, previous: base.previous }).at(-1);
    expect(missions).toEqual({
      measure: 'missions',
      label: 'Missions',
      values: [0, 0, 0, 0, 2],
      weeks: ['2026-02-09', '2026-02-16', '2026-02-23', '2026-03-02', '2026-03-09'],
      usual: null,
      words: '2',
    });
    // A mission in an earlier week alone is enough, so that this week's nought is seen beside it.
    const earlier = comparisons({
      totals: base.totals,
      previous: [{ ...oldest, missions: 4 }, ...rest],
    }).at(-1);
    expect(earlier).toMatchObject({
      measure: 'missions',
      usual: 1,
      words: '0, against 1 a week before',
    });
  });

  it('has no usual when the weeks before were empty', () => {
    const empty = review().previous.map((week) => ({
      ...week,
      commits: 0,
      merged: 0,
      agentHours: 0,
    }));
    const [commits] = comparisons({ totals: review().totals, previous: empty });
    expect(commits).toMatchObject({ usual: null, words: '11' });
  });
});

describe('a project', () => {
  it('is named by its repository, or by the last part of its folder', () => {
    expect(projectName('tidewater/harbor-api')).toBe('harbor-api');
    expect(projectName('local:/home/rowan/tmp/scratch')).toBe('scratch');
    expect(projectName('local:C:\\code\\scratch\\')).toBe('scratch');
  });

  it('links to its page, unless it is a folder that has none', () => {
    expect(projectHref({ repo: 'tidewater/harbor-api', commits: 0, merged: 0 })).toBe(
      '/repos/tidewater/harbor-api',
    );
    expect(projectHref({ repo: 'local:/code/scratch', commits: 2, merged: 0 })).toBe(
      '/repos/local:/code/scratch',
    );
    expect(projectHref({ repo: 'local:/tmp/x', commits: 0, merged: 0 })).toBeNull();
  });

  it('says what it got in words, leaving out what it did not get', () => {
    const [first, second, third] = review().projects;
    if (first === undefined || second === undefined || third === undefined)
      throw new Error('no projects');
    expect(projectWords(first)).toBe('8 commits · 1 merged · 3.5 h of agents');
    expect(projectWords(second)).toBe('3 commits');
    expect(projectWords(third)).toBe('1 h of agents');
    expect(projectWords({ ...first, missions: 2 })).toBe(
      '8 commits · 1 merged · 3.5 h of agents · 2 missions',
    );
    expect(projectWords({ ...third, agentHours: 0, missions: 1 })).toBe('1 mission');
  });

  it('writes hours with one decimal at most', () => {
    expect([4.5, 12, 0.25, 3.04].map(hours)).toEqual(['4.5', '12', '0.3', '3']);
  });
});
