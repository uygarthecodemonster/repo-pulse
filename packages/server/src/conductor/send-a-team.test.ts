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

  it('percent-encodes every value as the contract writes it, with a space as %20 and never +', () => {
    const repos = [
      { id: 'northwind/ledger-api', owner: 'northwind', name: 'ledger-api', isArchived: false },
    ];
    const link = sendTeamLink(
      'http://127.0.0.1:3000',
      repos,
      'northwind/ledger-api',
      'Fix the failing check on main',
    );
    expect(link).toBe(
      'http://127.0.0.1:3000/missions/new?repo=northwind%2Fledger-api&task=Fix%20the%20failing%20check%20on%20main&source=repo-pulse',
    );
    expect(link).not.toContain('+');
  });

  it('writes a + in the task as %2B and other text as UTF-8, so each value reads back whole', () => {
    const task = 'Work on C++ bindings: café, 東京 & 50% done?';
    const link = sendTeamLink(CONDUCTOR_URL, REPOS, 'tidewater/harbor-api', task, 'need:1');
    if (link === null) throw new Error('expected a link');
    expect(link).not.toContain('+');
    const raw = new URL(link).search.slice(1).split('&');
    expect(raw).toEqual([
      'repo=Tidewater%2FHarbor-API',
      'task=Work%20on%20C%2B%2B%20bindings%3A%20caf%C3%A9%2C%20%E6%9D%B1%E4%BA%AC%20%26%2050%25%20done%3F',
      'source=repo-pulse',
      `ref=${needRef('need:1')}`,
    ]);
    // Read as Conductor reads it, one value at a time with decodeURIComponent.
    const values = Object.fromEntries(
      raw.map((pair): [string, string] => {
        const [name = '', value = ''] = pair.split('=');
        return [decodeURIComponent(name), decodeURIComponent(value)];
      }),
    );
    expect(values).toEqual({
      repo: 'Tidewater/Harbor-API',
      task,
      source: 'repo-pulse',
      ref: needRef('need:1'),
    });
    // A form decoder, which reads + as a space, reads the same text.
    expect(fields(link)['task']).toBe(task);
  });

  it('writes half a character, which encodeURIComponent cannot, as U+FFFD instead of failing', () => {
    const link = sendTeamLink(
      CONDUCTOR_URL,
      REPOS,
      'tidewater/harbor-api',
      stalledTask('A\uD800B and C\uDC00D'),
      'need:1',
    );
    expect(link).toContain('A%EF%BF%BDB%20and%20C%EF%BF%BDD');
    expect(link).not.toContain('+');
    // A whole character made of two halves is kept as it is.
    const whole = sendTeamLink(CONDUCTOR_URL, REPOS, 'tidewater/harbor-api', 'Ship 😀');
    expect(whole).toContain('task=Ship%20%F0%9F%98%80');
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
