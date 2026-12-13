import type { NeedItem } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { CONDUCTOR_URL } from '../conductor/conductor.test-support.js';
import { needRef } from '../conductor/send-a-team.js';
import { WINDOWS } from '../sync/tasks.js';
import { clone, daysAgo, NOW, pr, repo, VIEWER } from './data.test-support.js';
import type { ActivityKind, LastActivity } from './last-activity.js';
import { quietFor, quietNeeds, WATCHED_DAYS, type QuietContext } from './neglect.js';
import { buildNeeds } from './needs.js';

const DAY = 24 * 60 * 60 * 1000;
const ATLAS = 'rowan-vale/atlas-cli';
const NOTES = 'local:C:\\code\\notes';

const last = (days: number, what: ActivityKind = 'commit'): LastActivity => ({
  at: daysAgo(days),
  what,
});

/** A pull request in atlas-cli, the user's unless said. */
const atlasPr = (
  number: number,
  node: Parameters<typeof pr>[0] = {},
  involvement?: Parameters<typeof pr>[1],
) =>
  pr(
    { id: `PR_${String(number)}`, number, repository: { nameWithOwner: ATLAS }, ...node },
    involvement,
  );

const quiet = (input: Partial<QuietContext> = {}): NeedItem[] =>
  quietNeeds({
    activity: new Map([[ATLAS, last(28)]]),
    neglect: { quietDays: 21, projects: [] },
    missions: [],
    conductorUrl: '',
    timeZone: 'UTC',
    viewer: VIEWER,
    repos: [repo(ATLAS)],
    clones: [],
    pullRequests: [],
    now: NOW,
    ...input,
  });
const ids = (input: Partial<QuietContext> = {}) => quiet(input).map((need) => need.id);

describe('a project gone quiet', () => {
  it('says when the user last worked there and what they left open, to pick up in the editor', () => {
    const [need, ...rest] = quiet({
      clones: [
        clone({ ahead: 2, changed: 3 }),
        // Another clone of it, clean: what is open is said once.
        clone({ path: 'D:\\backup\\atlas-cli' }),
      ],
      pullRequests: [
        atlasPr(7),
        atlasPr(8),
        // Not the user's, not open, or elsewhere: none is theirs to pick up here.
        atlasPr(9, {}, { reviewRequested: true }),
        atlasPr(10, { state: 'MERGED' }),
        pr({ id: 'PR_11' }),
      ],
      missions: [{ repo: ATLAS }, { repo: 'tidewater/harbor-api' }],
    });
    expect(rest).toEqual([]);
    expect(need).toEqual({
      id: `project-quiet:${ATLAS}`,
      kind: 'project-quiet',
      urgency: 'later',
      repo: ATLAS,
      title: 'atlas-cli has been quiet for 4 weeks',
      evidence:
        'Last: a commit on 9 Feb. Left open: 2 pull requests, unpushed commits, uncommitted work, an unfinished mission.',
      risk: 'Quiet is fine when it is on purpose: set it aside.',
      since: daysAgo(28),
      primary: {
        label: 'Open in editor',
        method: 'editor',
        target: 'vscode://file/C:/code/atlas-cli',
      },
      more: [{ label: 'Open on GitHub', method: 'link', target: `https://github.com/${ATLAS}` }],
    });
  });

  it('offers to send a team first while Conductor is on, with a link that names the need', () => {
    const [need] = quiet({ conductorUrl: CONDUCTOR_URL, clones: [clone()] });
    expect(need?.risk).toBe('Quiet is fine when it is on purpose: set it aside. Or send a team.');
    expect(need?.primary.label).toBe('Send a team');
    expect(need?.primary.method).toBe('link');
    const url = new URL(need?.primary.target ?? '');
    expect(`${url.origin}${url.pathname}`).toBe(`${CONDUCTOR_URL}/missions/new`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      repo: ATLAS,
      task: 'Pick up atlas-cli again: it has been quiet for 4 weeks.',
      source: 'repo-pulse',
      ref: needRef(`project-quiet:${ATLAS}`),
    });
    expect(need?.more.map((action) => action.label)).toEqual(['Open in editor', 'Open on GitHub']);
  });

  it('is a folder of the user’s own too, which no team is sent to', () => {
    const [need] = quiet({
      activity: new Map([[NOTES, last(40, 'session')]]),
      repos: [],
      clones: [clone({ path: 'C:\\code\\notes', name: 'notes', repoId: null, hasRemote: false })],
      conductorUrl: CONDUCTOR_URL,
    });
    expect(need).toMatchObject({
      id: `project-quiet:${NOTES}`,
      repo: NOTES,
      title: 'notes has been quiet for 5 weeks',
      evidence: 'Last: an agent session on 28 Jan.',
      risk: 'Quiet is fine when it is on purpose: set it aside.',
      primary: { label: 'Open in editor', method: 'editor', target: 'vscode://file/C:/code/notes' },
      more: [],
    });
  });

  it('names what the user last did, and the year when it was another', () => {
    const evidence = (days: number, what: ActivityKind) =>
      quiet({ activity: new Map([[ATLAS, last(days, what)]]) })[0]?.evidence;
    expect(evidence(30, 'mission')).toBe('Last: a mission on 7 Feb.');
    expect(evidence(30, 'pull-request')).toBe('Last: a pull request on 7 Feb.');
    expect(evidence(100, 'session')).toBe('Last: an agent session on 29 Nov 2025.');
  });

  it('comes back after a dismiss only when the user worked there and left it again', () => {
    expect(quiet()[0]?.since).toBe(daysAgo(28));
    expect(quiet({ activity: new Map([[ATLAS, last(22)]]) })[0]?.since).toBe(daysAgo(22));
  });
});

describe('which projects are watched', () => {
  it('raises none before the quiet days have passed, and none when they are 0', () => {
    expect(ids({ activity: new Map([[ATLAS, last(20)]]) })).toEqual([]);
    expect(ids({ activity: new Map([[ATLAS, last(21)]]) })).toEqual([`project-quiet:${ATLAS}`]);
    expect(ids({ neglect: { quietDays: 0, projects: [] } })).toEqual([]);
  });

  it('gives a project named in the settings its own days, 0 for never', () => {
    const named = (projects: string[], quietDays = 21) => ids({ neglect: { quietDays, projects } });
    expect(named([`${ATLAS}=60`])).toEqual([]);
    expect(named([`${ATLAS}=0`])).toEqual([]);
    expect(named(['Rowan-Vale/Atlas-CLI=10'], 0)).toEqual([`project-quiet:${ATLAS}`]);
    // An entry that is not one, as a hand-edited cache could hold, changes nothing.
    expect(named(['atlas-cli=5'])).toEqual([`project-quiet:${ATLAS}`]);
  });

  it('finds a folder named in the settings with either slash', () => {
    const local = {
      activity: new Map([[NOTES, last(12)]]),
      repos: [],
      clones: [clone({ path: 'C:\\code\\notes', name: 'notes', repoId: null })],
    };
    expect(ids(local)).toEqual([]);
    expect(
      ids({ ...local, neglect: { quietDays: 21, projects: ['local:C:/code/notes=7'] } }),
    ).toEqual([`project-quiet:${NOTES}`]);
  });

  it('watches only what the user worked on in the last year, or named while their last work is kept', () => {
    const old = new Map([[ATLAS, last(WATCHED_DAYS + 1)]]);
    expect(ids({ activity: old })).toEqual([]);
    expect(ids({ activity: new Map([[ATLAS, last(WATCHED_DAYS)]]) })).toEqual([
      `project-quiet:${ATLAS}`,
    ]);
    const named = { quietDays: 21, projects: [`${ATLAS}=30`] };
    // Named, past the year: the cache still holds a commit or a session a year and a day old.
    expect(ids({ activity: old, neglect: named })).toEqual([`project-quiet:${ATLAS}`]);
    // Commits and sessions are gone after 372 days, but an open pull request of the user's is
    // kept while it is open, so a named project still dated by one is raised however long ago.
    expect(
      ids({ activity: new Map([[ATLAS, last(3 * WATCHED_DAYS, 'pull-request')]]), neglect: named }),
    ).toEqual([`project-quiet:${ATLAS}`]);
    // Never worked on at all, or not since the cache let go of that work: there is no
    // quiet spell to speak of, so a named project that has none known is not raised.
    expect(ids({ activity: new Map(), neglect: named })).toEqual([]);
  });

  it('keeps commits and sessions past the watched year, for as long as the docs say', () => {
    // README and docs/conductor.md say commits and sessions are kept 372 days.
    expect(WINDOWS.commitDays).toBe(372);
    expect(WINDOWS.sessionDays).toBe(372);
    expect(WINDOWS.commitDays).toBeGreaterThan(WATCHED_DAYS);
  });

  it('leaves out an archived repository and a fork of someone else’s', () => {
    expect(ids({ repos: [repo(ATLAS, { isArchived: true })] })).toEqual([]);
    const fork = (upstream: string | null) =>
      ids({
        repos: [
          repo(ATLAS, {
            isFork: true,
            parent: upstream === null ? null : { nameWithOwner: upstream },
          }),
        ],
      });
    expect(fork('tidewater/atlas-cli')).toEqual([]);
    expect(fork(null)).toEqual([]);
    // A fork of the user's own repository, in an organisation say, is theirs.
    expect(fork(`${VIEWER.toUpperCase()}/atlas`)).toEqual([`project-quiet:${ATLAS}`]);
    expect(
      quietNeeds({
        activity: new Map([[ATLAS, last(28)]]),
        neglect: { quietDays: 21, projects: [] },
        missions: [],
        conductorUrl: '',
        timeZone: 'UTC',
        viewer: null,
        repos: [repo(ATLAS, { isFork: true, parent: { nameWithOwner: `${VIEWER}/atlas` } })],
        clones: [],
        pullRequests: [],
        now: NOW,
      }),
    ).toEqual([]);
  });

  it('leaves out a clone of a repository the cache does not know, unless the user named it', () => {
    const other = {
      activity: new Map([['tidewater/harbor-api', last(30, 'session')]]),
      repos: [],
      clones: [
        clone({ path: 'C:\\code\\harbor-api', name: 'harbor-api', repoId: 'tidewater/harbor-api' }),
      ],
    };
    expect(ids(other)).toEqual([]);
    const named = quiet({
      ...other,
      neglect: { quietDays: 21, projects: ['tidewater/harbor-api=14'] },
    });
    expect(named.map((need) => need.id)).toEqual(['project-quiet:tidewater/harbor-api']);
    // It is not a repository the cache knows, so no team can be sent there by name.
    expect(named[0]?.primary.label).toBe('Open in editor');
    expect(named[0]?.more).toEqual([]);
  });

  it('is one need for a repository and its clones', () => {
    expect(ids({ clones: [clone(), clone({ path: 'D:\\atlas-cli' })] })).toEqual([
      `project-quiet:${ATLAS}`,
    ]);
  });
});

describe('quietFor', () => {
  it('says how long roughly, in days, weeks, months or years', () => {
    expect(quietFor(-DAY)).toBe('0 days');
    expect(quietFor(DAY)).toBe('1 day');
    expect(quietFor(13 * DAY)).toBe('13 days');
    expect(quietFor(14 * DAY)).toBe('2 weeks');
    expect(quietFor(62 * DAY)).toBe('8 weeks');
    expect(quietFor(63 * DAY)).toBe('2 months');
    expect(quietFor(729 * DAY)).toBe('24 months');
    expect(quietFor(730 * DAY)).toBe('2 years');
  });
});

describe('buildNeeds', () => {
  it('ranks a quiet project after everything else that can wait', () => {
    const needs = buildNeeds({
      viewer: VIEWER,
      pullRequests: [atlasPr(3, { updatedAt: daysAgo(20) })],
      issues: [],
      clones: [],
      repos: [repo(ATLAS)],
      runs: [],
      quiet: {
        activity: new Map([[ATLAS, last(28)]]),
        neglect: { quietDays: 21, projects: [] },
        missions: [],
        conductorUrl: '',
        timeZone: 'UTC',
      },
      now: NOW,
    });
    expect(needs.map((need) => need.kind)).toEqual(['stale-pr', 'project-quiet']);
    // The pull request open there is said, too.
    expect(needs[1]?.evidence).toBe('Last: a commit on 9 Feb. Left open: a pull request.');
  });
});
