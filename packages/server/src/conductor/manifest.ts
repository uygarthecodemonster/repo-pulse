import { constants, type BigIntStats, type Stats } from 'node:fs';
import { lstat, open, type FileHandle } from 'node:fs/promises';
import path from 'node:path';
import { CONDUCTOR_ID, type IsoDateTime, type TreeAgent } from '@repo-pulse/shared';
import { parseManifest } from './schemas.js';

/*
 * Conductor's swarm manifests (contract §4.3): one small file per mission
 * with its last known tree, so a team can still be shown while Conductor
 * is not running. Agents can write under Conductor's home, so a manifest
 * is read as something to show and nothing more, and with care: never
 * through a link, never from anything but a plain file, never more than
 * {@link MANIFEST_MAX}, never for longer than {@link MANIFEST_TIMEOUT_MS}.
 * It is never written, and why one could not be read is never logged.
 */

/** The most of a manifest that is read. A longer one is not one of Conductor's. */
export const MANIFEST_MAX = 1024 * 1024;
/** How long reading one manifest may take. A file that blocks (a pipe, say) is given up. */
export const MANIFEST_TIMEOUT_MS = 2000;

const ID = CONDUCTOR_ID;

/**
 * Open without following a link and without waiting on a pipe, where the
 * system has these flags. Where it has not (Windows), the checks before and
 * after opening still hold.
 */
const FLAGS =
  constants.O_RDONLY |
  ('O_NOFOLLOW' in constants ? constants.O_NOFOLLOW : 0) |
  ('O_NONBLOCK' in constants ? constants.O_NONBLOCK : 0);

/** The last known tree of a mission, as its manifest has it. */
export interface Manifest {
  agents: TreeAgent[];
  /** When the manifest was last written. */
  readAt: IsoDateTime;
}

export type ReadManifest = (
  home: string,
  missionId: string,
  base: string,
) => Promise<Manifest | null>;

const isPlainFile = (info: Stats | BigIntStats) => info.isFile() && !info.isSymbolicLink();

/** The bytes of a file, up to one more than {@link MANIFEST_MAX}, so a longer one shows as longer. */
async function readBytes(handle: FileHandle): Promise<Buffer> {
  const buffer = Buffer.alloc(MANIFEST_MAX + 1);
  let size = 0;
  while (size < buffer.length) {
    const { bytesRead } = await handle.read(buffer, size, buffer.length - size, size);
    if (bytesRead === 0) break;
    size += bytesRead;
  }
  return buffer.subarray(0, size);
}

async function readNow(home: string, missionId: string, base: string): Promise<Manifest | null> {
  const file = path.join(home, 'missions', missionId, 'swarm.json');
  // A link could lead anywhere, and something that is not a file could block or never end.
  if (!isPlainFile(await lstat(file))) return null;
  const handle = await open(file, FLAGS);
  try {
    const info = await handle.stat();
    if (!isPlainFile(info) || info.size > MANIFEST_MAX) return null;
    const bytes = await readBytes(handle);
    if (bytes.length > MANIFEST_MAX) return null;
    const body: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    const parsed = parseManifest(body, base, missionId);
    return parsed.kind === 'ok' ? { agents: parsed.value, readAt: info.mtime.toISOString() } : null;
  } finally {
    await handle.close();
  }
}

/**
 * The tree in a mission's manifest under Conductor's home, or null when
 * there is none or it cannot be read as one. Links in it are taken as
 * links on `base`, the configured Conductor. Never throws.
 */
export async function readManifest(
  home: string,
  missionId: string,
  base: string,
  timeoutMs: number = MANIFEST_TIMEOUT_MS,
): Promise<Manifest | null> {
  if (home === '' || !ID.test(missionId)) return null;
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      resolve(null);
    }, timeoutMs);
    timer.unref();
  });
  try {
    return await Promise.race([readNow(home, missionId, base).catch(() => null), late]);
  } finally {
    clearTimeout(timer);
  }
}
