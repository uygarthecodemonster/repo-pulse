import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { CONDUCTOR_URL } from './conductor.test-support.js';
import {
  needRef,
  quietTask,
  REF_PATTERN,
  sendTeamLink,
  stalledTask,
  TASK_MAX,
  workTask,
} from './send-a-team.js';

const REPOS = [
  { id: 'tidewater/harbor-api', owner: 'Tidewater', name: 'Harbor-API', isArchived: false },
];

/** The fields of the page a link opens, as Conductor reads them. */
const fields = (link: string | null): Record<string, string> => {
  if (link === null) throw new Error('expected a link');
  const url = new URL(link);
  return { page: `${url.origin}${url.pathname}`, ...Object.fromEntries(url.searchParams) };
};

describe('needRef', () => {
  it('is n and the first 15 hex digits of the sha-256 of the need id', () => {
    const id = 'project-quiet:tidewater/harbor-api';
    const ref = needRef(id);
    expect(ref).toBe(`n${createHash('sha256').update(id).digest('hex').slice(0, 15)}`);
    expect(ref).toMatch(REF_PATTERN);
    expect(ref).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
    expect(needRef(id)).toBe(ref);
    expect(needRef('project-quiet:local:C:\\code\\notes')).not.toBe(ref);
  });
});

describe('sendTeamLink', () => {
  it('opens Conductor on its page for a new mission, with the project as GitHub writes it', () => {
    const link = sendTeamLink(
      CONDUCTOR_URL,
      REPOS,
      'tidewater/harbor-api',
      quietTask('Harbor-API', '4 weeks'),
      'project-quiet:tidewater/harbor-api',
    );
    expect(fields(link)).toEqual({
      page: `${CONDUCTOR_URL}/missions/new`,
      repo: 'Tidewater/Harbor-API',
      task: 'Pick up Harbor-API again: it has been quiet for 4 weeks.',
      source: 'repo-pulse',
      ref: needRef('project-quiet:tidewater/harbor-api'),
    });
  });

  it('finds the repository whatever case it is named in, and carries no ref when it is for no need', () => {
    expect(
      fields(sendTeamLink(CONDUCTOR_URL, REPOS, 'Tidewater/HARBOR-api', workTask('Harbor-API'))),
    ).toEqual({
      page: `${CONDUCTOR_URL}/missions/new`,
      repo: 'Tidewater/Harbor-API',
      task: 'Work on Harbor-API.',
      source: 'repo-pulse',
    });
  });

  it('is not there while Conductor is off, nor for a folder or a repository the cache does not know', () => {
    const task = workTask('notes');
    expect(sendTeamLink('', REPOS, 'tidewater/harbor-api', task)).toBeNull();
    expect(sendTeamLink(CONDUCTOR_URL, REPOS, 'local:C:\\code\\notes', task)).toBeNull();
    expect(sendTeamLink(CONDUCTOR_URL, REPOS, 'local:tidewater/harbor-api', task)).toBeNull();
    expect(sendTeamLink(CONDUCTOR_URL, REPOS, 'fernhill-labs/quillmark', task)).toBeNull();
    expect(sendTeamLink(CONDUCTOR_URL, [], 'tidewater/harbor-api', task)).toBeNull();
  });

  it('is not there for an archived repository, which takes no more changes', () => {
    const archived = REPOS.map((entry) => ({ ...entry, isArchived: true }));
    expect(
      sendTeamLink(CONDUCTOR_URL, archived, 'tidewater/harbor-api', workTask('Harbor-API')),
    ).toBeNull();
  });

  it('keeps the task to its length, and never cuts a character in half', () => {
    const long = `${'a'.repeat(TASK_MAX - 1)}😀 and more`;
    const { task } = fields(sendTeamLink(CONDUCTOR_URL, REPOS, 'tidewater/harbor-api', long));
    expect(task).toBe('a'.repeat(TASK_MAX - 1));
    expect(stalledTask('Timezone fixes')).toBe(
      'Take over from the stalled mission Timezone fixes.',
    );
  });
});
