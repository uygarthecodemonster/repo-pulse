// @vitest-environment jsdom
import type { NeedItem, Overview, SyncStatus } from '@repo-pulse/shared';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../test/render';
import { connectLive, useLink } from './live';
import {
  createQueryClient,
  DATA,
  snoozeChoices,
  STATUS,
  useNeedActions,
  useOverview,
  useRepo,
} from './queries';
import { dismissToast, useToast } from './toast';

afterEach(() => {
  dismissToast();
  vi.unstubAllGlobals();
});

const need = (id: string): NeedItem => ({
  id,
  kind: 'conflict',
  urgency: 'soon',
  repo: 'fernhill-labs/quillmark',
  title: 'Streaming parser for nested block quotes',
  evidence: 'Conflicts with main',
  risk: 'It cannot be merged until the conflict is resolved.',
  since: '2026-03-11T10:00:00.000Z',
  primary: {
    label: 'Resolve conflict',
    method: 'link',
    target: 'https://github.com/fernhill-labs/quillmark/pull/207',
  },
  more: [],
});
const overview = (ids: string[]): Overview => ({
  needs: ids.map(need),
  moving: [],
  done: [],
  fleet: [],
  week: [],
  hidden: 0,
  aside: [],
});

/** A server that answers from a table of routes and remembers what it was sent. */
function server(routes: Record<string, () => unknown>) {
  const calls: { url: string; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      calls.push({
        url,
        body: init?.body === undefined ? undefined : JSON.parse(init.body as string),
      });
      const answer = routes[url.split('?')[0] ?? ''];
      if (answer === undefined)
        return Promise.resolve(new Response('{"error":"not_found"}', { status: 404 }));
      const body = answer();
      return Promise.resolve(
        body === null ? new Response(null, { status: 204 }) : new Response(JSON.stringify(body)),
      );
    }),
  );
  return calls;
}

function setup() {
  const client = createQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, wrapper };
}

describe('reading', () => {
  it('asks for the overview of one repository when the page is filtered', async () => {
    const calls = server({ '/api/v1/overview': () => overview(['a']) });
    const { wrapper } = setup();
    const { result } = renderHook(() => useOverview('tidewater/harbor-web'), { wrapper });
    await waitFor(() => {
      expect(result.current.data?.needs).toHaveLength(1);
    });
    expect(calls[0]?.url).toBe('/api/v1/overview?repo=tidewater%2Fharbor-web');
  });

  it('keeps the slash of a repository id in the address, and escapes the rest', async () => {
    const calls = server({});
    const { wrapper } = setup();
    const { result } = renderHook(() => useRepo('local:/home/rowan/code/scratch experiments'), {
      wrapper,
    });
    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });
    expect(calls[0]?.url).toBe('/api/v1/repos/local%3A/home/rowan/code/scratch%20experiments');
    // A refusal is not asked for again.
    expect(calls).toHaveLength(1);
  });
});

describe('putting an item away', () => {
  const actions = () => {
    const { client, wrapper } = setup();
    client.setQueryData([...DATA, 'overview', null], overview(['a', 'b']));
    // The overview is on the page, so it is read again when it changes.
    const hook = renderHook(
      () => ({ overview: useOverview(null), actions: useNeedActions(), toast: useToast() }),
      { wrapper },
    );
    const shown = () =>
      client.getQueryData<Overview>([...DATA, 'overview', null])?.needs.map((item) => item.id);
    return { hook, shown };
  };

  it('takes it off the page at once, saves it, and offers to undo', async () => {
    let saved = ['a', 'b'];
    const calls = server({
      '/api/v1/needs/snooze': () => {
        saved = ['b'];
        return null;
      },
      '/api/v1/needs/restore': () => {
        saved = ['a', 'b'];
        return null;
      },
      '/api/v1/overview': () => overview(saved),
    });
    const { hook, shown } = actions();
    const until = new Date('2026-03-13T09:00:00.000Z');

    let pending!: Promise<void>;
    act(() => {
      pending = hook.result.current.actions.snooze(need('a'), until, 'until tomorrow');
    });
    expect(shown()).toEqual(['b']);
    await act(() => pending);
    expect(calls[0]).toEqual({
      url: '/api/v1/needs/snooze',
      body: { id: 'a', until: until.toISOString() },
    });
    expect(hook.result.current.toast).toMatchObject({
      text: 'Snoozed until tomorrow',
      action: { label: 'Undo' },
    });

    act(() => {
      hook.result.current.toast?.action?.run();
    });
    await waitFor(() => {
      expect(shown()).toEqual(['a', 'b']);
    });
    expect(calls.map((call) => call.url)).toContain('/api/v1/needs/restore');
  });

  it('dismisses without a time', async () => {
    const calls = server({
      '/api/v1/needs/dismiss': () => null,
      '/api/v1/overview': () => overview(['b']),
    });
    const { hook } = actions();
    await act(() => hook.result.current.actions.dismiss(need('a')));
    expect(calls[0]).toEqual({ url: '/api/v1/needs/dismiss', body: { id: 'a' } });
    expect(hook.result.current.toast?.text).toBe('Dismissed');
  });

  it('says so and puts it back when it could not be saved', async () => {
    server({ '/api/v1/overview': () => overview(['a', 'b']) });
    const { hook, shown } = actions();
    await act(() => hook.result.current.actions.dismiss(need('a')));
    expect(hook.result.current.toast).toMatchObject({
      text: 'Could not save that: repo-pulse is not answering.',
    });
    expect(hook.result.current.toast?.action).toBeUndefined();
    await waitFor(() => {
      expect(shown()).toEqual(['a', 'b']);
    });
  });

  it('asks for a sync', async () => {
    const calls = server({ '/api/v1/sync': () => ({ accepted: true }) });
    const { hook } = actions();
    await act(() => hook.result.current.actions.syncNow());
    expect(calls[0]?.url).toBe('/api/v1/sync');
  });
});

describe('snoozeChoices', () => {
  const untils = (now: string) => snoozeChoices(new Date(now)).map((choice) => choice.until);
  const day = (date: Date) =>
    `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()} ${date.getDay()} ${date.getHours()}`;

  it('offers tomorrow, the coming Monday and two weeks, each at nine in the morning', () => {
    // A Thursday.
    expect(untils('2026-03-12T15:00:00').map(day)).toEqual([
      '2026-3-13 5 9',
      '2026-3-16 1 9',
      '2026-3-26 4 9',
    ]);
  });

  it('means the next Monday on a Monday, and tomorrow on a Sunday', () => {
    expect(day(untils('2026-03-09T08:00:00')[1] ?? new Date(0))).toBe('2026-3-16 1 9');
    expect(day(untils('2026-03-15T23:00:00')[1] ?? new Date(0))).toBe('2026-3-16 1 9');
  });
});

/** An event stream whose events the test sends by hand. */
class FakeEvents extends EventTarget {
  static readonly CLOSED = 2;
  static all: FakeEvents[] = [];
  readyState = 0;
  closed = false;
  constructor() {
    super();
    FakeEvents.all.push(this);
  }
  close() {
    this.closed = true;
  }
  send(type: string, data?: unknown) {
    this.dispatchEvent(Object.assign(new Event(type), { data: JSON.stringify(data) }));
  }
}

describe('connectLive', () => {
  const start = () => {
    FakeEvents.all = [];
    vi.stubGlobal('EventSource', FakeEvents);
    const { client, wrapper } = setup();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const link = renderHook(() => useLink(), { wrapper });
    const stop = connectLive(client, () => new FakeEvents() as unknown as EventSource);
    return {
      client,
      invalidate,
      link,
      stop,
      events: () => FakeEvents.all.at(-1) ?? new FakeEvents(),
    };
  };
  const status: SyncStatus = {
    state: 'idle',
    lastSyncAt: null,
    retryAt: null,
    problem: null,
    budgets: [],
    tasks: [],
    conductor: null,
  };

  it('keeps the sync status current and reads the data again when it changed', () => {
    const { client, invalidate, link, stop, events } = start();
    expect(link.result.current).toBe('connecting');
    act(() => {
      events().send('open');
      events().send('status', { type: 'status', status });
      events().send('changed', { type: 'changed', topics: ['work'] });
    });
    expect(link.result.current).toBe('open');
    expect(client.getQueryData(STATUS)).toEqual(status);
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: DATA });
    stop();
    expect(events().closed).toBe(true);
  });

  it('says when the server is gone, and catches up when it is back', () => {
    const { invalidate, link, stop, events } = start();
    act(() => {
      events().send('open');
      events().send('error');
    });
    expect(link.result.current).toBe('lost');
    act(() => {
      events().send('open');
    });
    expect(link.result.current).toBe('open');
    expect(invalidate).toHaveBeenCalledTimes(1);
    stop();
  });

  it('connects again by itself when the server refused the stream', () => {
    vi.useFakeTimers();
    try {
      const { stop, events } = start();
      const first = events();
      first.readyState = FakeEvents.CLOSED;
      act(() => {
        first.send('error');
        vi.advanceTimersByTime(5000);
      });
      expect(FakeEvents.all).toHaveLength(2);

      // Once stopped, it stays stopped.
      const second = events();
      second.readyState = FakeEvents.CLOSED;
      stop();
      act(() => {
        second.send('error');
        vi.advanceTimersByTime(10_000);
      });
      expect(FakeEvents.all).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
