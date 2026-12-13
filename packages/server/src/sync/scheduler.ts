import type { LiveEvent, RateBudget, SyncState, SyncStatus, Topic } from '@repo-pulse/shared';
import { GitHubError } from '../github/client.js';
import type { Bus } from './bus.js';

/** One part of the sync that runs again and again. */
export interface SyncTask {
  name: string;
  intervalMs: number;
  /** True when it talks to GitHub, so it waits while GitHub cannot be reached or says to slow down. */
  github: boolean;
  /** Does the work and returns the kinds of data that changed. */
  run: () => Promise<readonly Topic[]>;
}

export interface SchedulerOptions {
  tasks: readonly SyncTask[];
  bus: Bus<LiveEvent>;
  now?: () => Date;
  /** The rate-limit budgets as last reported by GitHub. */
  budgets?: () => RateBudget[];
  /** Called with the time whenever a task that talks to GitHub finishes without an error. */
  onSynced?: (at: Date) => void;
  /** When data was last fetched from GitHub, as remembered from an earlier run of the program. */
  lastSyncAt?: Date | null;
  /** How Conductor was last read, as the sync task left it; null when it is off. */
  conductor?: () => SyncStatus['conductor'];
}

/** How long to wait after a failure: 30 seconds, doubling each time, up to 10 minutes. */
export function backoffMs(failures: number): number {
  return Math.min(30_000 * 2 ** Math.max(0, failures - 1), 600_000);
}

/**
 * Runs the sync tasks, one at a time, each when it is due. Running them one
 * after another is what keeps the load on GitHub and on the disk small.
 *
 * It decides what is due from the clock on every tick, so it needs no care
 * after the computer sleeps: everything is simply due, and runs once.
 * When GitHub cannot be reached, says to slow down, or rejects the token,
 * the tasks that need GitHub wait and the local ones carry on.
 */
export class Scheduler {
  readonly #tasks: readonly SyncTask[];
  readonly #bus: Bus<LiveEvent>;
  readonly #now: () => Date;
  readonly #budgets: () => RateBudget[];
  readonly #onSynced: (at: Date) => void;
  readonly #conductor: () => SyncStatus['conductor'];
  readonly #due = new Map<string, number>();
  readonly #lastOk = new Map<string, Date>();
  readonly #failed = new Set<string>();

  #state: SyncState = 'starting';
  #problem: string | null = null;
  #lastSyncAt: Date | null;
  /** GitHub tasks do not run before this time. */
  #githubBlockedUntil = 0;
  #githubFailures = 0;
  #running = false;
  #timer: ReturnType<typeof setInterval> | null = null;
  #published = '';

  constructor({
    tasks,
    bus,
    now = () => new Date(),
    budgets = () => [],
    onSynced = () => undefined,
    lastSyncAt = null,
    conductor = () => null,
  }: SchedulerOptions) {
    this.#tasks = tasks;
    this.#bus = bus;
    this.#now = now;
    this.#budgets = budgets;
    this.#onSynced = onSynced;
    this.#lastSyncAt = lastSyncAt;
    this.#conductor = conductor;
  }

  /** Starts ticking once a second. The first tick runs every task. */
  start(): void {
    if (this.#timer !== null) return;
    this.#timer = setInterval(() => void this.tick(), 1000);
    this.#timer.unref();
    void this.tick();
  }

  stop(): void {
    if (this.#timer !== null) clearInterval(this.#timer);
    this.#timer = null;
  }

  /** Makes every task due now, and lifts a wait that came from a failure. A rate limit still holds. */
  async syncNow(): Promise<void> {
    this.#due.clear();
    if (this.#state !== 'rate-limited') this.#githubBlockedUntil = 0;
    await this.tick();
  }

  /** Makes one task due now, for when something says its data has changed. Unknown names do nothing. */
  async runSoon(name: string): Promise<void> {
    if (!this.#tasks.some((task) => task.name === name)) return;
    this.#due.delete(name);
    await this.tick();
  }

  status(): SyncStatus {
    const waiting = this.#githubBlockedUntil > this.#now().getTime();
    return {
      state: this.#state,
      lastSyncAt: this.#lastSyncAt?.toISOString() ?? null,
      retryAt: waiting ? new Date(this.#githubBlockedUntil).toISOString() : null,
      problem: this.#problem,
      budgets: this.#budgets(),
      tasks: this.#tasks.map((task) => ({
        name: task.name,
        lastOkAt: this.#lastOk.get(task.name)?.toISOString() ?? null,
        ok: !this.#failed.has(task.name),
      })),
      conductor: this.#conductorStatus(),
    };
  }

  /** How Conductor was read. A provider that fails, as one reading a cache that was just closed would, says nothing. */
  #conductorStatus(): SyncStatus['conductor'] {
    try {
      return this.#conductor();
    } catch {
      return null;
    }
  }

  /** Runs every task that is due. Does nothing if a tick is already running. */
  async tick(): Promise<void> {
    if (this.#running) return;
    this.#running = true;
    try {
      for (const task of this.#tasks) {
        const time = this.#now().getTime();
        if (time < (this.#due.get(task.name) ?? 0)) continue;
        if (task.github && time < this.#githubBlockedUntil) continue;
        await this.#run(task);
      }
      if (this.#state === 'starting' || this.#state === 'syncing') this.#state = 'idle';
    } finally {
      this.#running = false;
      this.#publishStatus();
    }
  }

  async #run(task: SyncTask): Promise<void> {
    if (task.github && (this.#state === 'idle' || this.#state === 'starting')) {
      this.#state = 'syncing';
      this.#publishStatus();
    }
    try {
      const topics = await task.run();
      const finished = this.#now();
      this.#due.set(task.name, finished.getTime() + task.intervalMs);
      this.#lastOk.set(task.name, finished);
      this.#failed.delete(task.name);
      if (task.github) {
        this.#githubFailures = 0;
        this.#lastSyncAt = finished;
        this.#onSynced(finished);
        if (this.#state !== 'syncing') this.#state = 'syncing';
      }
      if (this.#failed.size === 0) this.#problem = null;
      if (topics.length > 0) this.#bus.publish({ type: 'changed', topics: [...new Set(topics)] });
    } catch (error) {
      this.#failed.add(task.name);
      this.#failure(task, error);
    }
  }

  #failure(task: SyncTask, error: unknown): void {
    const time = this.#now().getTime();
    if (!(error instanceof GitHubError)) {
      // An unexpected error may carry anything, so only a fixed sentence is shown.
      this.#problem = `The ${task.name} sync failed.`;
      this.#due.set(task.name, time + Math.max(task.intervalMs, 30_000));
      return;
    }
    this.#problem = error.message;
    this.#githubFailures++;
    switch (error.failure) {
      case 'rate-limited':
        this.#state = 'rate-limited';
        this.#githubBlockedUntil = (error.retryAt ?? new Date(time + 60_000)).getTime();
        break;
      case 'unauthorized':
        this.#state = 'signed-out';
        this.#githubBlockedUntil = time + 60_000;
        break;
      case 'network':
        this.#state = 'offline';
        this.#githubBlockedUntil = time + backoffMs(this.#githubFailures);
        break;
      default:
        // GitHub answered, so the connection is fine: only this task waits.
        this.#due.set(task.name, time + backoffMs(this.#githubFailures));
    }
  }

  #publishStatus(): void {
    const status = this.status();
    const text = JSON.stringify(status);
    if (text === this.#published) return;
    this.#published = text;
    this.#bus.publish({ type: 'status', status });
  }
}
