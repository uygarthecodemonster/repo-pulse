import type { NeedItem, NeedKind } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import type { ProjectPause } from '../db/project-pauses.js';
import { asideFinder, pausesInEffect, projectName, withoutAside } from './aside.js';
import { clone, daysAgo, repo } from './data.test-support.js';
import type { LastActivity } from './last-activity.js';

const pause = (changes: Partial<ProjectPause> = {}): ProjectPause => ({
  repo: 'rowan-vale/atlas-cli',
  reason: 'Waiting for the API freeze',
  until: '2026-03-19',
  endsOnActivity: true,
  since: daysAgo(3),
  ...changes,
});

const need = (kind: NeedKind, repoId: string): NeedItem => ({
  id: `${kind}:${repoId}`,
  kind,
  urgency: 'soon',
  repo: repoId,
  title: '',
  evidence: '',
  risk: '',
  since: daysAgo(1),
  primary: { label: '', method: 'link', target: '' },
  more: [],
});

const did = (at: string): LastActivity => ({ at, what: 'commit' });

describe('pausesInEffect', () => {
  it('holds a break to the end of its last day on the calendar', () => {
    const pauses = [pause()];
    expect(pausesInEffect(pauses, new Map(), '2026-03-18')).toEqual(pauses);
    expect(pausesInEffect(pauses, new Map(), '2026-03-19')).toEqual(pauses);
    expect(pausesInEffect(pauses, new Map(), '2026-03-20')).toEqual([]);
  });

  it('ends a break early when the user works on the project after setting it aside, if they asked', () => {
    const before = new Map([['rowan-vale/atlas-cli', did(daysAgo(4))]]);
    const after = new Map([['rowan-vale/atlas-cli', did(daysAgo(2))]]);
    const today = '2026-03-09';
    expect(pausesInEffect([pause()], before, today)).toHaveLength(1);
    expect(pausesInEffect([pause()], after, today)).toEqual([]);
    expect(pausesInEffect([pause({ endsOnActivity: false })], after, today)).toHaveLength(1);
    // Work in another project changes nothing here.
    expect(pausesInEffect([pause({ repo: 'a/b' })], after, today)).toHaveLength(1);
  });

  it('finds the work in a project however its id is spelled', () => {
    const activity = new Map([['local:C:\\Code\\Scratch', did(daysAgo(1))]]);
    expect(
      pausesInEffect([pause({ repo: 'local:c:/code/scratch' })], activity, '2026-03-09'),
    ).toEqual([]);
  });
});

describe('withoutAside', () => {
  const needs = [
    need('conflict', 'rowan-vale/atlas-cli'),
    need('secret', 'rowan-vale/atlas-cli'),
    need('agent-waiting', 'rowan-vale/atlas-cli'),
    need('mission-waiting', 'rowan-vale/atlas-cli'),
    need('mission-capped', 'rowan-vale/atlas-cli'),
    need('mission-failed', 'rowan-vale/atlas-cli'),
    need('conflict', 'tidewater/harbor-api'),
  ];

  it('leaves out the needs of a project set aside, except what must not wait', () => {
    expect(withoutAside(needs, [{ repo: 'Rowan-Vale/Atlas-Cli' }]).map((item) => item.id)).toEqual([
      'secret:rowan-vale/atlas-cli',
      'agent-waiting:rowan-vale/atlas-cli',
      'mission-waiting:rowan-vale/atlas-cli',
      'mission-capped:rowan-vale/atlas-cli',
      'conflict:tidewater/harbor-api',
    ]);
  });

  it('keeps everything when nothing is set aside', () => {
    expect(withoutAside(needs, [])).toEqual(needs);
  });
});

describe('asideFinder', () => {
  it('finds a break by any spelling of its project, and nothing for another', () => {
    const find = asideFinder([{ repo: 'local:C:\\code\\scratch', until: '2026-03-19' }]);
    expect(find('local:c:/code/scratch/')).toEqual({
      repo: 'local:C:\\code\\scratch',
      until: '2026-03-19',
    });
    expect(find('local:C:\\code\\other')).toBeNull();
    expect(asideFinder([])('a/b')).toBeNull();
  });
});

describe('projectName', () => {
  const repos = [repo('tidewater/harbor-api')];
  const clones = [clone({ path: '/code/scratch', name: 'scratch', repoId: null })];

  it('is the name of its repository or clone, else the last part of its id', () => {
    expect(projectName('tidewater/harbor-api', repos, clones)).toBe('harbor-api');
    expect(projectName('local:/code/scratch', repos, clones)).toBe('scratch');
    expect(projectName('fernhill-labs/notes-engine', repos, clones)).toBe('notes-engine');
    expect(projectName('local:C:\\code\\attic', repos, clones)).toBe('attic');
  });
});
