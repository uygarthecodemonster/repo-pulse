import type { NeedItem } from '@repo-pulse/shared';
import { useState } from 'react';
import { runAction } from '../lib/actions';
import { plain, useKeys } from '../lib/keys';

/** Moves the keyboard's place among the items by one, and keeps it on the page. */
function step(needs: readonly NeedItem[], current: string | null, by: number): string | null {
  if (needs.length === 0) return null;
  const index = needs.findIndex((need) => need.id === current);
  const next = needs[Math.min(needs.length - 1, Math.max(0, index + by))] ?? needs[0];
  return next?.id ?? null;
}

/**
 * The keys of a list of things that need the user: J and K move through
 * them, Enter takes the selected one's next step. Returns the id of the
 * selected item. `other` gets the keys this did not use.
 */
export function useNeedKeys(
  needs: readonly NeedItem[],
  other?: (event: KeyboardEvent) => boolean,
): string | null {
  const [chosen, setChosen] = useState<string | null>(null);
  // The keyboard starts on the first item, and stays on its item while that is on the page.
  const selected = needs.some((need) => need.id === chosen) ? chosen : (needs[0]?.id ?? null);

  useKeys((event) => {
    if (!plain(event)) return false;
    if (event.key === 'j' || event.key === 'k') {
      const next = step(needs, selected, event.key === 'j' ? 1 : -1);
      setChosen(next);
      if (next !== null) {
        document
          .querySelector(`[data-need="${CSS.escape(next)}"]`)
          ?.scrollIntoView({ block: 'nearest' });
      }
      return true;
    }
    // Enter on a focused button or link is that button's own; anywhere else it is the selected item's action.
    const onControl = event.target instanceof Element && event.target.closest('a, button') !== null;
    const need = needs.find((item) => item.id === selected);
    if (event.key === 'Enter' && !onControl && need !== undefined) {
      runAction(need.primary);
      return true;
    }
    return other?.(event) ?? false;
  });

  return selected;
}
