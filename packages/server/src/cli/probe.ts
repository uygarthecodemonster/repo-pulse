import { API_BASE, type Meta, type SyncStatus } from '@repo-pulse/shared';
import { LOOPBACK } from '../security/local-only.js';
import type { Io } from './io.js';

export interface Running {
  url: string;
  meta: Meta;
  /** What the sync is doing, or null when that could not be read. */
  status: SyncStatus | null;
}

/** The address repo-pulse is served at on a port. */
export function localUrl(port: number): string {
  return `http://${LOOPBACK}:${port}`;
}

async function getJson(io: Io, url: string): Promise<unknown> {
  // A server on this machine answers in milliseconds: one that has not by now is not there.
  const response = await io.fetch(url, { signal: AbortSignal.timeout(1500) });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response.json();
}

/**
 * Asks whether repo-pulse is answering on a port. Returns null when nothing
 * answers, or when what answers is some other program.
 */
export async function probe(io: Io, port: number): Promise<Running | null> {
  const url = localUrl(port);
  let meta: Meta;
  try {
    meta = (await getJson(io, `${url}${API_BASE}/meta`)) as Meta;
  } catch {
    return null;
  }
  if (typeof meta !== 'object' || (meta as Partial<Meta> | null)?.name !== 'repo-pulse') {
    return null;
  }
  let status: SyncStatus | null = null;
  try {
    status = (await getJson(io, `${url}${API_BASE}/status`)) as SyncStatus;
  } catch {
    // The page is up but busy: running, with nothing more to say.
  }
  return { url, meta, status };
}
