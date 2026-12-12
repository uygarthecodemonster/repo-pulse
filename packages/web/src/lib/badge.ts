import { useEffect } from 'react';
import { useNeeds } from './queries';

/**
 * Puts a number on the installed app's icon, in the taskbar or the dock, or
 * takes it off for zero. Browsers and systems without such a badge do
 * nothing, and one that refuses is left alone: the page shows the number too.
 */
export function setBadge(count: number): void {
  if (!('setAppBadge' in navigator)) return;
  const done = count > 0 ? navigator.setAppBadge(count) : navigator.clearAppBadge();
  done.catch(() => undefined);
}

/**
 * Keeps the app icon's badge at the number of things that need the user.
 * The list is the same one the page shows, so the badge changes when a
 * live update changes the list.
 */
export function useAppBadge(): void {
  const count = useNeeds().data?.needs.length;
  useEffect(() => {
    if (count !== undefined) setBadge(count);
  }, [count]);
}
