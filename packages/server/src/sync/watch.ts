import { statSync, watch as fsWatch, type FSWatcher } from 'node:fs';
import path from 'node:path';

export interface CloneWatcherOptions {
  /** Called when git changed something in a clone, once the changes have settled. */
  onChange: () => void;
  /** How long nothing more must change before `onChange` is called, so one git command is one call. */
  settleMs?: number;
  /** The shortest time between two calls, so a busy repository cannot keep the scan running. */
  minGapMs?: number;
  /** At most this many clones are watched. The rest are found by the regular scan. */
  max?: number;
  platform?: NodeJS.Platform;
  watch?: typeof fsWatch;
  now?: () => number;
}

/** What git writes while it works, and what holds file contents: neither says that the state changed. */
function isNoise(file: string): boolean {
  const name = file.replaceAll('\\', '/');
  return name === 'objects' || name.startsWith('objects/') || name.endsWith('.lock');
}

/**
 * Watches the `.git` folder of each clone, so that a commit, a checkout, a
 * fetch or a push shows up at once instead of at the next scan. It only
 * listens: it reads nothing and writes nothing.
 *
 * Windows and macOS can watch a folder with everything below it at the cost
 * of one handle, which also sees branches move. Linux would need a handle
 * per folder, so there only the top of `.git` is watched: that still sees
 * commits, checkouts and fetches. Whatever is missed, and every clone that
 * cannot be watched, is found by the regular scan.
 */
export class CloneWatcher {
  readonly #onChange: () => void;
  readonly #settleMs: number;
  readonly #minGapMs: number;
  readonly #max: number;
  readonly #recursive: boolean;
  readonly #watch: typeof fsWatch;
  readonly #now: () => number;
  readonly #watchers = new Map<string, FSWatcher>();
  #timer: ReturnType<typeof setTimeout> | null = null;
  #lastCall = 0;

  constructor({
    onChange,
    settleMs = 400,
    minGapMs = 5000,
    max = 200,
    platform = process.platform,
    watch = fsWatch,
    now = Date.now,
  }: CloneWatcherOptions) {
    this.#onChange = onChange;
    this.#settleMs = settleMs;
    this.#minGapMs = minGapMs;
    this.#max = max;
    this.#recursive = platform === 'win32' || platform === 'darwin';
    this.#watch = watch;
    this.#now = now;
  }

  /** The clones that are being watched. */
  get watched(): string[] {
    return [...this.#watchers.keys()];
  }

  /** Watches exactly these clones: new ones are added, and ones that are gone are let go. */
  update(clones: readonly string[]): void {
    const wanted = new Set(clones.slice(0, this.#max));
    for (const [clone, watcher] of this.#watchers) {
      if (wanted.has(clone)) continue;
      watcher.close();
      this.#watchers.delete(clone);
    }
    for (const clone of wanted) {
      if (!this.#watchers.has(clone)) this.#add(clone);
    }
  }

  close(): void {
    if (this.#timer !== null) clearTimeout(this.#timer);
    this.#timer = null;
    for (const watcher of this.#watchers.values()) watcher.close();
    this.#watchers.clear();
  }

  #add(clone: string): void {
    const folder = path.join(clone, '.git');
    try {
      // A worktree or a submodule has a file named `.git`. Its changes are left to the scan.
      if (!statSync(folder).isDirectory()) return;
      const watcher = this.#watch(folder, { recursive: this.#recursive, persistent: false });
      watcher.on('change', (_event, file) => {
        if (typeof file === 'string' && isNoise(file)) return;
        this.#changed();
      });
      // A folder that is deleted, or a system out of handles: stop watching it, the scan still finds it.
      watcher.on('error', () => {
        watcher.close();
        this.#watchers.delete(clone);
      });
      this.#watchers.set(clone, watcher);
    } catch {
      // It cannot be watched. The scan finds its changes, a little later.
    }
  }

  #changed(): void {
    if (this.#timer !== null) clearTimeout(this.#timer);
    const wait = Math.max(this.#settleMs, this.#lastCall + this.#minGapMs - this.#now());
    this.#timer = setTimeout(() => {
      this.#timer = null;
      this.#lastCall = this.#now();
      this.#onChange();
    }, wait);
    this.#timer.unref();
  }
}
