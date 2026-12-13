import type { Budget, IsoDateTime, MissionBudgets } from '@repo-pulse/shared';
import { addDays, localDay } from './calendar.js';

/*
 * How Conductor's numbers, times and codes are put in words. Each formatter
 * names its locale, and each time its zone, so the words are the same on
 * every machine whatever its language: the zone is the user's, passed in.
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** The locale of every word built here: repo-pulse speaks English, with a 24-hour clock. */
const LOCALE = 'en-GB';

const plural = (count: number, one: string, many = `${one}s`) =>
  `${String(count)} ${count === 1 ? one : many}`;

/** A moment as a time of day on the user's clock, such as "14:02". */
export function clockTime(at: IsoDateTime, timeZone: string): string {
  return new Intl.DateTimeFormat(LOCALE, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).format(new Date(at));
}

/**
 * A moment to come, as it reads from now on the user's clock: "at 14:44"
 * today, "tomorrow at 00:05", else "on Tue 15 Dec at 09:00". A time of day
 * alone would read as one already past when the moment is on another day.
 */
export function clockMoment(at: IsoDateTime, now: Date, timeZone: string): string {
  const time = `at ${clockTime(at, timeZone)}`;
  const day = localDay(at, timeZone);
  const today = localDay(now, timeZone);
  if (day === today) return time;
  if (day === addDays(today, 1)) return `tomorrow ${time}`;
  const date = new Intl.DateTimeFormat(LOCALE, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone,
  }).format(new Date(at));
  // Some versions of the calendar data put a comma after the weekday; the words do not.
  return `on ${date.replace(',', '')} ${time}`;
}

/** How long something lasted, roughly: "25 min", "3 hours", "2 days". Never less than a minute. */
export function duration(ms: number): string {
  const minutes = Math.max(1, Math.floor(ms / MINUTE));
  if (minutes < 60) return `${String(minutes)} min`;
  const hours = Math.floor(ms / HOUR);
  if (hours < 48) return plural(hours, 'hour');
  return plural(Math.floor(hours / 24), 'day');
}

const DOLLARS = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const SHORT = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 1 });

/** An amount of US dollars, such as "$10.00". */
export function money(usd: number): string {
  return DOLLARS.format(usd);
}

/** A large count kept short, such as "1.2 M" or "340 k". */
export function amount(value: number): string {
  if (value >= 1_000_000) return `${SHORT.format(value / 1_000_000)} M`;
  if (value >= 10_000) return `${SHORT.format(value / 1_000)} k`;
  return SHORT.format(value);
}

/** The budgets of a mission that are put in words, in the order they are said. */
export const BUDGET_NAMES = [
  'spendUsd',
  'tokens',
  'minutes',
  'agents',
  'liveAgents',
  'depth',
] as const;
export type BudgetName = (typeof BUDGET_NAMES)[number];

const BUDGET_WORDS: Record<BudgetName, { label: string; value: (n: number) => string }> = {
  spendUsd: { label: 'Spend', value: money },
  tokens: { label: 'Tokens', value: amount },
  minutes: { label: 'Time', value: (n) => `${SHORT.format(n)} min` },
  agents: { label: 'Agents', value: (n) => SHORT.format(n) },
  liveAgents: { label: 'Live agents', value: (n) => SHORT.format(n) },
  depth: { label: 'Depth', value: (n) => SHORT.format(n) },
};

/** One budget in words, such as "Spend $2.40 of $10.00 (estimated)" or "Tokens 1.2 M". */
export function budgetLine(name: BudgetName, budget: Budget, estimated = false): string {
  const { label, value } = BUDGET_WORDS[name];
  const limit = budget.limit === null ? '' : ` of ${value(budget.limit)}`;
  return `${label} ${value(budget.used)}${limit}${estimated ? ' (estimated)' : ''}`;
}

/** Whether a budget has a limit and has reached it. */
export function reached(budget: Budget | null): budget is Budget & { limit: number } {
  return budget !== null && budget.limit !== null && budget.used >= budget.limit;
}

/** The budgets of a mission that have reached their limit, in words. */
export function reachedBudgets(budgets: MissionBudgets): string[] {
  return BUDGET_NAMES.flatMap((name) => {
    const budget = budgets[name];
    if (!reached(budget)) return [];
    return [budgetLine(name, budget, name === 'spendUsd' && budgets.spendEstimated)];
  });
}

/** Why a mission failed, from the fixed code Conductor gives. A code this version does not know is shown as it is. */
export function reasonWords(code: string): string {
  switch (code) {
    case 'lead_failed':
      return 'Its lead failed.';
    case 'budget_cap':
      return 'It ran out of budget.';
    case 'recalled':
      return 'It was recalled.';
    case 'killed':
      return 'It was stopped with the kill switch.';
    default:
      return `Reason: ${code}.`;
  }
}
