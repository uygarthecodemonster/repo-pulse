import { mkdir, mkdtemp, rm, symlink, utimes, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MANIFEST_MAX, readManifest } from './manifest.js';
import { parseManifest } from './schemas.js';

const BASE = 'http://127.0.0.1:3000';
const WRITTEN = new Date('2026-12-12T13:50:00.000Z');

/** A manifest as Conductor writes it (contract §4.3), with invented names. */
const manifest = (id: string, changes: Record<string, unknown> = {}) => ({
  contract: 1,
  mission: {
    id,
    project: 'tidewater/harbor-api',
    name: 'Payments retry',
    state: 'running',
    startedAt: '2026-12-12T13:00:00Z',
  },
  agents: [
    {
      id: 'a-lead',
      parent: null,
      name: 'lead',
      depth: 1,
      sessionId: null,
      worktree: `/home/rowan/.conductor/worktrees/harbor-api/${id}/lead`,
      branch: `conductor/${id}/team`,
      state: 'working',
      startedAt: '2026-12-12T13:00:00Z',
      endedAt: null,
    },
    {
      id: 'a-worker',
      parent: 'a-lead',
      name: 'adapter-refunds',
      depth: 2,
      sessionId: null,
      state: 'approval',
      startedAt: '2026-12-12T13:05:00Z',
      endedAt: null,
    },
  ],
  ...changes,
});

let home: string;

async function write(id: string, content: string | Buffer): Promise<string> {
  const folder = path.join(home, 'missions', id);
  await mkdir(folder, { recursive: true });
  const file = path.join(folder, 'swarm.json');
  await writeFile(file, content);
  await utimes(file, WRITTEN, WRITTEN);
  return file;
}

beforeAll(async () => {
  home = await mkdtemp(path.join(os.tmpdir(), 'repo-pulse-conductor-'));
});

afterAll(async () => {
  await rm(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

describe('readManifest', () => {
  it("reads a mission's last known tree, as of when the file was written", async () => {
    await write('m-good', JSON.stringify(manifest('m-good')));
    const read = await readManifest(home, 'm-good', BASE);
    if (read?.kind !== 'ok') throw new Error('the manifest was not read');
    expect(read.readAt).toBe(WRITTEN.toISOString());
    expect(read.agents.map(({ id, parent, state, link }) => [id, parent, state, link])).toEqual([
      ['a-lead', null, 'working', `${BASE}/missions/m-good/agents/a-lead`],
      ['a-worker', 'a-lead', 'approval', `${BASE}/missions/m-good/agents/a-worker`],
    ]);
  });

  it('says which contract a manifest speaks when it is not ours, and reads nothing of it', async () => {
    await write('m-later', JSON.stringify(manifest('m-later', { contract: 2 })));
    expect(await readManifest(home, 'm-later', BASE)).toEqual({ kind: 'mismatch', contract: 2 });
    // No version is 0: such a file is one that cannot be used, and is not said.
    await write('m-zero', JSON.stringify(manifest('m-zero', { contract: 0 })));
    expect(await readManifest(home, 'm-zero', BASE)).toBeNull();
  });

  it('reads nothing where there is no manifest, or no home', async () => {
    expect(await readManifest(home, 'm-missing', BASE)).toBeNull();
    expect(await readManifest('', 'm-good', BASE)).toBeNull();
  });

  it('never looks outside the missions folder for an id that is not one', async () => {
    await write('m-good', JSON.stringify(manifest('m-good')));
    expect(await readManifest(home, '../missions/m-good', BASE)).toBeNull();
    expect(await readManifest(home, '', BASE)).toBeNull();
  });

  it('reads nothing that is not a plain file of a sane size', async () => {
    await mkdir(path.join(home, 'missions', 'm-folder', 'swarm.json'), { recursive: true });
    expect(await readManifest(home, 'm-folder', BASE)).toBeNull();

    const padding = ' '.repeat(MANIFEST_MAX);
    await write('m-large', `${JSON.stringify(manifest('m-large'))}${padding}`);
    expect(await readManifest(home, 'm-large', BASE)).toBeNull();
  });

  it('does not follow a link, wherever it leads', async (context) => {
    const target = await write('m-good', JSON.stringify(manifest('m-linked')));
    const folder = path.join(home, 'missions', 'm-linked');
    await mkdir(folder, { recursive: true });
    try {
      await symlink(target, path.join(folder, 'swarm.json'));
    } catch {
      // Windows lets only some users make links: then there is nothing to check here.
      context.skip();
    }
    expect(await readManifest(home, 'm-linked', BASE)).toBeNull();
  });

  it('reads nothing that is not JSON, not text, or not this mission', async () => {
    await write('m-broken', '{"contract": 1, "agents": [');
    expect(await readManifest(home, 'm-broken', BASE)).toBeNull();
    await write('m-bytes', Buffer.from([0x7b, 0xff, 0xfe, 0x7d]));
    expect(await readManifest(home, 'm-bytes', BASE)).toBeNull();
    await write('m-other', JSON.stringify(manifest('m-good')));
    expect(await readManifest(home, 'm-other', BASE)).toBeNull();
  });
});

describe('parseManifest', () => {
  it('reads only our contract, for the mission asked for', () => {
    expect(parseManifest(manifest('m-1'), BASE, 'm-1')).toMatchObject({ kind: 'ok', skipped: 0 });
    expect(parseManifest(manifest('m-1', { contract: 2 }), BASE, 'm-1')).toEqual({
      kind: 'mismatch',
      contract: 2,
    });
    expect(parseManifest(manifest('m-1', { contract: '1' }), BASE, 'm-1')).toEqual({
      kind: 'unexpected',
    });
    expect(parseManifest(manifest('m-1'), BASE, 'm-2')).toEqual({ kind: 'unexpected' });
    expect(parseManifest(manifest('m-1'), BASE, '../m-1')).toEqual({ kind: 'unexpected' });
    expect(parseManifest(manifest('m-1', { agents: {} }), BASE, 'm-1')).toEqual({
      kind: 'unexpected',
    });
    expect(parseManifest(manifest('m-1', { mission: null }), BASE, 'm-1')).toEqual({
      kind: 'unexpected',
    });
    expect(parseManifest([], BASE, 'm-1')).toEqual({ kind: 'unexpected' });
  });

  it('skips agents that are not right, and keeps the others', () => {
    const body = manifest('m-1');
    const parsed = parseManifest(
      { ...body, agents: [...body.agents, { id: 'not an id' }, body.agents[0]] },
      BASE,
      'm-1',
    );
    expect(parsed).toMatchObject({ kind: 'ok', skipped: 2, generatedAt: null });
  });
});
