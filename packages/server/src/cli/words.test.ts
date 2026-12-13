import type { RateBudget, SyncStatus } from '@repo-pulse/shared';
import { describe, expect, it } from 'vitest';
import { ago, budgetWords, clock, syncWords, tightestBudget } from './words.js';

const NOW = new Date(2026, 2, 2, 10, 0, 0);
const before = (seconds: number) => new Date(NOW.getTime() - seconds * 1000);

function status(changes: Partial<SyncStatus> = {}): SyncStatus {
  return {
    state: 'idle',
    lastSyncAt: before(12).toISOString(),
    retryAt: null,
    problem: null,
    budgets: [],
    tasks: [],
    conductor: null,
    ...changes,
  };
}

const budget = (resource: string, remaining: number, limit = 5000): RateBudget => ({
  resource,
  limit,
  remaining,
  resetAt: new Date(2026, 2, 2, 11, 5).toISOString(),
});

describe('ago', () => {
  it('uses the largest unit that fits', () => {
    expect(ago(before(0), NOW)).toBe('0 seconds ago');
    expect(ago(before(1), NOW)).toBe('1 second ago');
    expect(ago(before(59), NOW)).toBe('59 seconds ago');
    expect(ago(before(60), NOW)).toBe('1 minute ago');
    expect(ago(before(45 * 60), NOW)).toBe('45 minutes ago');
    expect(ago(before(3 * 3600), NOW)).toBe('3 hours ago');
    expect(ago(before(47 * 3600), NOW)).toBe('47 hours ago');
    expect(ago(before(72 * 3600), NOW)).toBe('3 days ago');
  });

  it('never speaks of the future when the clocks disagree', () => {
    expect(ago(new Date(NOW.getTime() + 5000), NOW)).toBe('0 seconds ago');
  });
});

describe('clock', () => {
  it('shows the time of day with two digits each', () => {
    expect(clock(new Date(2026, 2, 2, 9, 5))).toBe('09:05');
  });
});

describe('syncWords', () => {
  it('says what the sync is doing and when it last worked', () => {
    expect(syncWords(status(), NOW)).toBe('up to date, last synced 12 seconds ago');
    expect(syncWords(status({ state: 'syncing' }), NOW)).toBe(
      'syncing now, last synced 12 seconds ago',
    );
    expect(syncWords(status({ state: 'starting', lastSyncAt: null }), NOW)).toBe(
      'starting, nothing fetched yet',
    );
  });

  it('says when it will try again while it cannot reach GitHub', () => {
    const retryAt = new Date(2026, 2, 2, 10, 4).toISOString();
    expect(syncWords(status({ state: 'offline', retryAt }), NOW)).toBe(
      'offline, last synced 12 seconds ago, next try at 10:04',
    );
    expect(syncWords(status({ state: 'rate-limited', retryAt }), NOW)).toBe(
      "waiting for GitHub's limit to refill, last synced 12 seconds ago, next try at 10:04",
    );
    expect(syncWords(status({ state: 'offline' }), NOW)).toBe(
      'offline, last synced 12 seconds ago',
    );
  });

  it('says how to sign in when there is no token', () => {
    expect(syncWords(status({ state: 'signed-out', lastSyncAt: null }), NOW)).toBe(
      'not signed in to GitHub, nothing fetched yet. Run: gh auth login',
    );
  });
});

describe('the GitHub budget', () => {
  it('is the allowance closest to its limit', () => {
    const budgets = [budget('core', 4000), budget('graphql', 1200), budget('search', 0, 0)];
    expect(tightestBudget(budgets)?.resource).toBe('graphql');
    expect(budgetWords(budgets)).toBe('1,200 of 5,000 requests left, refilled at 11:05');
  });

  it('says so when GitHub has not been asked yet', () => {
    expect(tightestBudget([])).toBeNull();
    expect(budgetWords([])).toBe('not asked for anything yet');
  });
});
