import type { SyncStatus } from '@repo-pulse/shared';
import { useMeta, useStatus } from '../lib/queries';
import { Glyph } from '../ui/glyph';
import { Kbd } from '../ui/kbd';

const CLOCK = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });

export interface Budget {
  /** The budget in words: what is left of the limit, and when it is refilled. */
  text: string;
  /** How much of the limit is used, from 0 to 1, or null when GitHub has not been asked yet. */
  used: number | null;
  /** True while GitHub answers nothing more until the refill. */
  limited: boolean;
}

/**
 * GitHub's hourly allowance, as the footer says it. Of several allowances
 * it is the one closest to its limit, because that is the one that stops the sync.
 */
export function describeBudget(status: SyncStatus | undefined): Budget | null {
  if (status === undefined) return null;
  const limited = status.state === 'rate-limited';
  const [tightest] = [...status.budgets]
    .filter((budget) => budget.limit > 0)
    .sort((a, b) => a.remaining / a.limit - b.remaining / b.limit);
  if (tightest === undefined) {
    return { text: 'GitHub has not been asked for anything yet', used: null, limited };
  }
  const left = `${tightest.remaining.toLocaleString('en')} of ${tightest.limit.toLocaleString('en')} GitHub requests left`;
  const refill = `refilled at ${CLOCK.format(new Date(tightest.resetAt))}`;
  return {
    text: limited ? `GitHub limit reached: ${left}, ${refill}` : `${left}, ${refill}`,
    used: Math.min(1, Math.max(0, 1 - tightest.remaining / tightest.limit)),
    limited,
  };
}

/**
 * Under every view: how much of GitHub's allowance is left, as a number and
 * a bar, and the way to the keyboard shortcuts. The bar is neutral: an
 * allowance that is being used is not a problem.
 */
export function Footer({ onHelp }: { onHelp: () => void }) {
  const budget = describeBudget(useStatus().data);
  const version = useMeta().data?.version;
  return (
    <footer className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-6 gap-y-2 border-t border-line-subtle px-6 py-4 text-sm text-muted max-sm:px-4">
      {budget !== null && (
        <p className="flex min-w-0 items-center gap-2">
          {budget.limited && <Glyph kind="warn" size={12} />}
          <span className={budget.limited ? 'font-medium text-fg' : undefined}>{budget.text}</span>
          {budget.used !== null && (
            <span aria-hidden className="h-1 w-16 flex-none overflow-hidden rounded-full bg-inset">
              <span
                className="block h-full rounded-full bg-series-other"
                style={{ width: `${budget.used * 100}%` }}
              />
            </span>
          )}
        </p>
      )}
      <p className="ml-auto flex items-center gap-4">
        <button
          type="button"
          className="flex cursor-pointer items-center gap-2 rounded-sm hover:text-fg max-sm:hidden"
          onClick={onHelp}
        >
          Keyboard shortcuts
          <span aria-hidden>
            <Kbd>?</Kbd>
          </span>
        </button>
        {version !== undefined && <span>repo-pulse {version}</span>}
      </p>
    </footer>
  );
}
