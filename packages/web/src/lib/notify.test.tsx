// @vitest-environment jsdom
import type { NeedItem, Setting } from '@repo-pulse/shared';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationState } from '../settings/notifications';
import { act, fakeServer, renderPage, screen, waitFor } from '../test/render';
import { announce, newsIn, notifyingAbout, permission, useNeedNotifications } from './notify';
import { DATA } from './queries';

/** The browser's notifications, as far as the page uses them. */
class FakeNotification {
  static permission: NotificationPermission = 'granted';
  static requestPermission = vi.fn(() => {
    FakeNotification.permission = 'granted';
    return Promise.resolve(FakeNotification.permission);
  });
  static shown: FakeNotification[] = [];
  onclick: (() => void) | null = null;
  close = vi.fn();
  constructor(
    public title: string,
    public options: NotificationOptions,
  ) {
    FakeNotification.shown.push(this);
  }
}
const shown = () => FakeNotification.shown.map((one) => one.title);

const need = (id: string, changes: Partial<NeedItem> = {}): NeedItem => ({
  id,
  kind: 'review-requested',
  urgency: 'soon',
  repo: 'tidewater/harbor-web',
  title: `Title of ${id}`,
  evidence: `Evidence of ${id}.`,
  risk: '',
  since: '2026-03-12T09:00:00.000Z',
  primary: { label: 'Review changes', method: 'link', target: `https://github.com/x/${id}` },
  more: [],
  ...changes,
});
const settings = (off: string[] = []): Setting[] =>
  [
    'notifications.desktop',
    'notifications.review_requests',
    'notifications.failing_ci',
    'notifications.comments',
  ].map((key) => ({ key, value: !off.includes(key), source: 'file' }));

const open = vi.fn();
const focus = vi.fn();
beforeEach(() => {
  FakeNotification.permission = 'granted';
  FakeNotification.shown = [];
  vi.stubGlobal('Notification', FakeNotification);
  vi.stubGlobal('open', open);
  vi.stubGlobal('focus', focus);
});
afterEach(() => {
  open.mockClear();
  focus.mockClear();
  vi.unstubAllGlobals();
});

describe('what to notify about', () => {
  it('is nothing while desktop notifications are off, whatever else is on', () => {
    expect(notifyingAbout(settings(['notifications.desktop']))).toEqual([]);
    expect(notifyingAbout([])).toEqual([]);
  });

  it('is each kind that is on', () => {
    expect(notifyingAbout(settings(['notifications.failing_ci']))).toEqual([
      'notifications.review_requests',
      'notifications.comments',
    ]);
  });

  it('is what was not there before, of the kinds that are on', () => {
    const needs = [
      need('old'),
      need('review'),
      need('checks', { kind: 'checks-failing' }),
      need('main', { kind: 'ci-failing' }),
      need('comment', { kind: 'unanswered-comment' }),
      need('unpushed', { kind: 'unpushed' }),
    ];
    const ids = (off: string[]) =>
      newsIn(new Set(['old']), needs, settings(off)).map((item) => item.id);
    expect(ids([])).toEqual(['review', 'checks', 'main', 'comment']);
    expect(ids(['notifications.failing_ci', 'notifications.comments'])).toEqual(['review']);
    expect(ids(['notifications.desktop'])).toEqual([]);
  });
});

describe('announce', () => {
  it('shows one notification per item, and a click takes the item’s next step', () => {
    announce([
      need('a'),
      need('b', {
        kind: 'ci-failing',
        primary: { label: 'Copy command', method: 'copy', target: 'git push' },
      }),
    ]);
    expect(shown()).toEqual(['Review requested: harbor-web', 'CI is failing: harbor-web']);
    const [first, second] = FakeNotification.shown;
    expect(first?.options).toEqual({ body: 'Title of a\nEvidence of a.', tag: 'a' });

    first?.onclick?.();
    expect(focus).toHaveBeenCalledOnce();
    expect(open).toHaveBeenCalledWith('https://github.com/x/a', '_blank', 'noopener,noreferrer');
    expect(first?.close).toHaveBeenCalledOnce();

    // A command to copy needs the page: the click only brings it to the front.
    second?.onclick?.();
    expect(open).toHaveBeenCalledOnce();
    expect(focus).toHaveBeenCalledTimes(2);
  });

  it('names a clone that is in no repository by its folder, on Windows too', () => {
    announce([
      need('a', { kind: 'unpushed', repo: 'local:C:\\code\\scratch-experiments' }),
      need('b', { kind: 'unpushed', repo: 'local:/home/rowan/code/notes' }),
    ]);
    expect(shown().map((title) => title.split(': ')[1])).toEqual(['scratch-experiments', 'notes']);
  });

  it('shows one notification for many items at once', () => {
    announce(['a', 'b', 'c', 'd', 'e'].map((id) => need(id)));
    expect(shown()).toEqual(['5 new things need you']);
    const [all] = FakeNotification.shown;
    expect(all?.options.body).toBe('Title of a\nTitle of b\nTitle of c');
    all?.onclick?.();
    expect(focus).toHaveBeenCalledOnce();
    expect(open).not.toHaveBeenCalled();
  });
});

describe('useNeedNotifications', () => {
  function Probe() {
    useNeedNotifications();
    return null;
  }
  function page(given: Setting[]) {
    let needs = [need('a')];
    const calls = fakeServer({
      '/api/v1/settings': { settings: given },
      '/api/v1/needs': () => ({ needs, hidden: [], aside: [] }),
    });
    const { client } = renderPage(<Probe />);
    return {
      calls,
      asked: () => calls.filter((call) => call.url === '/api/v1/needs').length,
      loaded: () =>
        waitFor(() => {
          expect(client.getQueryData([...DATA, 'needs'])).toBeDefined();
        }),
      change: async (next: NeedItem[]) => {
        needs = next;
        await act(() => client.invalidateQueries({ queryKey: DATA }));
      },
    };
  }

  it('says nothing about what needs the user when the page opens, then announces what comes in', async () => {
    const { loaded, change } = page(settings());
    await loaded();
    expect(shown()).toEqual([]);

    await change([need('b'), need('a'), need('c', { kind: 'unpushed' })]);
    await waitFor(() => {
      expect(shown()).toEqual(['Review requested: harbor-web']);
    });
    // The same list again is not news, and neither is something that left.
    await change([need('b')]);
    await change([need('b')]);
    expect(shown()).toHaveLength(1);
  });

  it('does not even read what needs the user while notifications are off or not allowed', async () => {
    const off = page(settings(['notifications.desktop']));
    await waitFor(() => {
      expect(off.calls.map((call) => call.url)).toContain('/api/v1/settings');
    });
    await off.change([need('b')]);
    expect(off.asked()).toBe(0);

    FakeNotification.permission = 'default';
    const unasked = page(settings());
    await waitFor(() => {
      expect(unasked.calls.map((call) => call.url)).toContain('/api/v1/settings');
    });
    await unasked.change([need('b')]);
    expect(unasked.asked()).toBe(0);
    expect(shown()).toEqual([]);
  });
});

describe('the state of notifications on the settings page', () => {
  it('says how to turn them on while the configuration has them off', () => {
    renderPage(<NotificationState settings={settings(['notifications.desktop'])} />);
    expect(screen.getByText('Off')).toBeDefined();
    expect(screen.getByText('notifications.desktop = true')).toBeDefined();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('asks the browser from a button, and then says what is notified about', async () => {
    FakeNotification.permission = 'default';
    renderPage(<NotificationState settings={settings(['notifications.failing_ci'])} />);
    expect(screen.getByText('Not allowed in this browser yet')).toBeDefined();
    await userEvent.click(screen.getByRole('button', { name: 'Allow notifications' }));
    expect(FakeNotification.requestPermission).toHaveBeenCalledOnce();
    expect(await screen.findByText('On')).toBeDefined();
    expect(
      screen.getByText(
        'While repo-pulse is open in this browser: new review requests and new comments on your pull requests.',
      ),
    ).toBeDefined();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('says so when the browser blocks them or cannot show them', () => {
    FakeNotification.permission = 'denied';
    const blocked = renderPage(<NotificationState settings={settings()} />);
    expect(screen.getByText('Blocked in this browser')).toBeDefined();
    blocked.unmount();

    vi.stubGlobal('Notification', undefined);
    expect(permission()).toBe('unsupported');
    renderPage(<NotificationState settings={settings()} />);
    expect(screen.getByText('This browser cannot show them')).toBeDefined();
  });
});
