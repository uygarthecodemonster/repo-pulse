// @vitest-environment jsdom
import type { NeedItem } from '@repo-pulse/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fakeServer, renderPage, waitFor } from '../test/render';
import { setBadge, useAppBadge } from './badge';
import { DATA } from './queries';

const need = (id: string): NeedItem => ({
  id,
  kind: 'review-requested',
  urgency: 'soon',
  repo: 'tidewater/harbor-web',
  title: id,
  evidence: '',
  risk: '',
  since: '2026-03-12T09:00:00.000Z',
  primary: { label: 'Review changes', method: 'link', target: 'https://github.com/x' },
  more: [],
});

const set = vi.fn(() => Promise.resolve());
const clear = vi.fn(() => Promise.resolve());
function withBadge() {
  Object.assign(navigator, { setAppBadge: set, clearAppBadge: clear });
}
afterEach(() => {
  set.mockClear();
  clear.mockClear();
  // The badge is not there in every browser, and not by default in the tests.
  Reflect.deleteProperty(navigator, 'setAppBadge');
  Reflect.deleteProperty(navigator, 'clearAppBadge');
  vi.unstubAllGlobals();
});

function Badge() {
  useAppBadge();
  return null;
}

describe('the badge on the app icon', () => {
  it('shows how many things need the user, and follows the list as it changes', async () => {
    withBadge();
    let needs = [need('a'), need('b'), need('c')];
    fakeServer({ '/api/v1/needs': () => ({ needs, hidden: [], aside: [] }) });
    const { client } = renderPage(<Badge />);
    await waitFor(() => {
      expect(set).toHaveBeenLastCalledWith(3);
    });

    needs = [need('a')];
    await act(() => client.invalidateQueries({ queryKey: DATA }));
    await waitFor(() => {
      expect(set).toHaveBeenLastCalledWith(1);
    });
    expect(clear).not.toHaveBeenCalled();
  });

  it('is taken off when nothing needs the user', async () => {
    withBadge();
    fakeServer({ '/api/v1/needs': { needs: [], hidden: [], aside: [] } });
    renderPage(<Badge />);
    await waitFor(() => {
      expect(clear).toHaveBeenCalledOnce();
    });
    expect(set).not.toHaveBeenCalled();
  });

  it('is left as it is until the list has loaded', () => {
    withBadge();
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => undefined)),
    );
    renderPage(<Badge />);
    expect(set).not.toHaveBeenCalled();
    expect(clear).not.toHaveBeenCalled();
  });

  it('does nothing in a browser without a badge, and survives one that refuses', async () => {
    expect(() => {
      setBadge(2);
    }).not.toThrow();

    Object.assign(navigator, {
      setAppBadge: () => Promise.reject(new Error('not installed')),
      clearAppBadge: () => Promise.reject(new Error('not installed')),
    });
    setBadge(2);
    setBadge(0);
    await Promise.resolve();
  });
});
