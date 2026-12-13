import type { NeedItem, NeedKind, Setting } from '@repo-pulse/shared';
import { useEffect, useRef } from 'react';
import { runAction } from './actions';
import { useNeeds, useSettings } from './queries';

/** Whether this browser may show notifications. `default` means it has not been asked. */
export type Permission = NotificationPermission | 'unsupported';

export function permission(): Permission {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
}

/** Asks the browser, which asks the user. It has to be called from a click. */
export async function askPermission(): Promise<Permission> {
  if (typeof Notification === 'undefined') return 'unsupported';
  try {
    return await Notification.requestPermission();
  } catch {
    return permission();
  }
}

/** What each setting notifies about: the kinds of need, and what the notification is headed. */
export const NOTIFY: Record<string, { kinds: readonly NeedKind[]; words: string }> = {
  'notifications.review_requests': { kinds: ['review-requested'], words: 'new review requests' },
  'notifications.failing_ci': { kinds: ['checks-failing', 'ci-failing'], words: 'failing CI' },
  'notifications.comments': {
    kinds: ['unanswered-comment'],
    words: 'new comments on your pull requests',
  },
};

const HEAD: Partial<Record<NeedKind, string>> = {
  'review-requested': 'Review requested',
  'checks-failing': 'Checks are failing',
  'ci-failing': 'CI is failing',
  'unanswered-comment': 'New comment',
};

const isOn = (settings: readonly Setting[], key: string) =>
  settings.some((setting) => setting.key === key && setting.value === true);

/** The settings that are on, of those that say what to notify about. None when notifications are off. */
export function notifyingAbout(settings: readonly Setting[]): string[] {
  if (!isOn(settings, 'notifications.desktop')) return [];
  return Object.keys(NOTIFY).filter((key) => isOn(settings, key));
}

/** What to notify about now: what was not there before, of the kinds the settings turn on. */
export function newsIn(
  before: ReadonlySet<string>,
  needs: readonly NeedItem[],
  settings: readonly Setting[],
): NeedItem[] {
  const kinds = new Set(notifyingAbout(settings).flatMap((key) => NOTIFY[key]?.kinds ?? []));
  return needs.filter((need) => !before.has(need.id) && kinds.has(need.kind));
}

/** More new things than this at once become one notification: a first sync is not ten alarms. */
const AT_ONCE = 3;

/** Shows the notifications. A click on one brings the page to the front and takes the item's next step. */
export function announce(news: readonly NeedItem[]): void {
  if (news.length > AT_ONCE) {
    const all = new Notification(`${news.length} new things need you`, {
      body: news
        .slice(0, AT_ONCE)
        .map((need) => need.title)
        .join('\n'),
      tag: 'repo-pulse:many',
    });
    all.onclick = () => {
      window.focus();
      all.close();
    };
    return;
  }
  for (const need of news) {
    // The name without the owner, or the folder of a clone that is in no repository on GitHub.
    const name = need.repo.split(/[\\/]/).pop() ?? need.repo;
    const one = new Notification(`${HEAD[need.kind] ?? 'Needs you'}: ${name}`, {
      body: `${need.title}\n${need.evidence}`,
      // The same item never stacks up twice.
      tag: need.id,
    });
    one.onclick = () => {
      window.focus();
      if (need.primary.method === 'link') runAction(need.primary);
      one.close();
    };
  }
}

/**
 * Notifies on the desktop about what newly needs the user, while a page is
 * open. It does nothing unless the configuration turns notifications on and
 * the browser was allowed to show them. What needs the user when the page
 * opens is not news.
 */
export function useNeedNotifications(): void {
  const settings = useSettings().data?.settings;
  const on =
    settings !== undefined && notifyingAbout(settings).length > 0 && permission() === 'granted';
  const needs = useNeeds(on).data?.needs;
  const known = useRef<ReadonlySet<string> | null>(null);
  useEffect(() => {
    if (!on || needs === undefined) return;
    const before = known.current;
    known.current = new Set(needs.map((need) => need.id));
    if (before === null) return;
    const news = newsIn(before, needs, settings);
    if (news.length > 0) announce(news);
  }, [on, needs, settings]);
}
