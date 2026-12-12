import type { RateBudget, SyncStatus } from '@repo-pulse/shared';

function count(value: number, unit: string): string {
  return `${value} ${unit}${value === 1 ? '' : 's'}`;
}

/** How long ago something happened, in the largest unit that fits: "12 seconds ago", "3 hours ago". */
export function ago(then: Date, now: Date): string {
  const seconds = Math.max(0, Math.round((now.getTime() - then.getTime()) / 1000));
  if (seconds < 60) return `${count(seconds, 'second')} ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${count(minutes, 'minute')} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${count(hours, 'hour')} ago`;
  return `${count(Math.round(hours / 24), 'day')} ago`;
}

/** A time of day on this machine's clock, as "09:05". */
export function clock(at: Date): string {
  const two = (value: number) => String(value).padStart(2, '0');
  return `${two(at.getHours())}:${two(at.getMinutes())}`;
}

/** What the sync is doing, and when it last worked, in one line. */
export function syncWords(status: SyncStatus, now: Date): string {
  const last =
    status.lastSyncAt === null
      ? 'nothing fetched yet'
      : `last synced ${ago(new Date(status.lastSyncAt), now)}`;
  const retry = status.retryAt === null ? '' : `, next try at ${clock(new Date(status.retryAt))}`;
  switch (status.state) {
    case 'starting':
      return `starting, ${last}`;
    case 'syncing':
      return `syncing now, ${last}`;
    case 'idle':
      return `up to date, ${last}`;
    case 'offline':
      return `offline, ${last}${retry}`;
    case 'rate-limited':
      return `waiting for GitHub's limit to refill, ${last}${retry}`;
    case 'signed-out':
      return `not signed in to GitHub, ${last}. Run: gh auth login`;
  }
}

/** The allowance closest to its limit, which is the one that stops the sync. */
export function tightestBudget(budgets: readonly RateBudget[]): RateBudget | null {
  const [tightest] = budgets
    .filter((budget) => budget.limit > 0)
    .sort((a, b) => a.remaining / a.limit - b.remaining / b.limit);
  return tightest ?? null;
}

/** GitHub's hourly allowance: what is left of the limit, and when it is refilled. */
export function budgetWords(budgets: readonly RateBudget[]): string {
  const budget = tightestBudget(budgets);
  if (budget === null) return 'not asked for anything yet';
  const number = (value: number) => value.toLocaleString('en');
  return `${number(budget.remaining)} of ${number(budget.limit)} requests left, refilled at ${clock(new Date(budget.resetAt))}`;
}
