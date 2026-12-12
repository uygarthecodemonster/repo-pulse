import { readFileSync } from 'node:fs';

/**
 * The version of repo-pulse that is running, from the package's own
 * description. It is read once, from the same place whether this runs from
 * the source or from the build.
 */
export function readVersion(): string {
  try {
    const file = new URL('../../package.json', import.meta.url);
    const data = JSON.parse(readFileSync(file, 'utf8')) as { version?: unknown };
    return typeof data.version === 'string' ? data.version : 'unknown';
  } catch {
    return 'unknown';
  }
}
