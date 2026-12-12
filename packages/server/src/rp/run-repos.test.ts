import type { RepoDetail, RepoRow } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { json, rp, useCaches } from './rp.test-support.js';

useCaches();

describe('rp repos', () => {
  it('lists the repositories where something is going on', async () => {
    const run = await rp(['repos']);
    expect(run.lines[0]).toMatch(
      /^Repository\s+Health\s+Needs you\s+On this machine\s+CI\s+Active$/,
    );
    expect(run.lines.at(-1)).toMatch(/^And \d+ quiet repositor(y|ies): rp repos --all$/);
    const all = await rp(['repos', '--all']);
    expect(all.lines.length).toBeGreaterThan(run.lines.length - 1);
    expect(all.lines.at(-1)).not.toContain('quiet');
    expect((json(await rp(['repos', '--json'])) as RepoRow[]).length).toBe(all.lines.length - 1);
  });
});

describe('rp repo', () => {
  it('shows one repository, found by a part of its name', async () => {
    const run = await rp(['repo', 'ledger']);
    expect(run.code).toBe(0);
    expect(run.lines[0]).toMatch(/^rowan-vale\/ledger-lite {2}health \d+ · /);
    expect(run.lines).toContain('Needs you');
    expect(run.lines).toContain('On this machine');
    expect(run.lines.join('\n')).toContain('only here: feat/csv-import');
    expect((json(await rp(['repo', 'ledger', '--json'])) as RepoDetail).row.id).toBe(
      'rowan-vale/ledger-lite',
    );
  });

  it('shows the build and the open pull requests of a repository that has them', async () => {
    const run = await rp(['repo', 'tidewater/harbor-web']);
    expect(run.lines[1]).toBe('https://github.com/tidewater/harbor-web');
    expect(run.lines.at(-1)).toMatch(
      /^CI passing on main, \d+h ago · 2 open pull requests that involve you$/,
    );
  });

  it('asks which one is meant when the name fits several', async () => {
    const run = await rp(['repo', 'harbor']);
    expect(run.code).toBe(2);
    expect(run.errors).toEqual(['"harbor" could be: tidewater/harbor-api, tidewater/harbor-web']);
  });

  it('says so when no repository matches, or none was named', async () => {
    expect(await rp(['repo', 'nowhere'])).toMatchObject({
      code: 2,
      errors: ['No repository in the cache matches "nowhere".'],
    });
    expect(await rp(['repo'])).toMatchObject({
      code: 2,
      errors: ['Which repository? For example: rp repo harbor-web'],
    });
  });
});

describe('rp open with a repository', () => {
  it('opens one repository in it', async () => {
    expect(await rp(['open', 'quill'])).toMatchObject({
      code: 0,
      opened: ['/repos/fernhill-labs/quillmark'],
    });
  });

  it('opens nothing for a name that is not clear', async () => {
    expect(await rp(['open', 'harbor'])).toMatchObject({ code: 2, opened: [] });
  });
});
