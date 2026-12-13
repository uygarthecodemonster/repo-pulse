// @vitest-environment jsdom
import type { SyncStatus } from '@repo-pulse/shared';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from './app';
import { themeChoice } from './lib/theme';
import { dismissToast, showToast } from './lib/toast';
import { describeConductor, describeFreshness } from './shell/freshness';
import { Shell } from './shell/shell';
import { act, fakeServer, renderPage, screen, waitFor } from './test/render';

afterEach(() => {
  dismissToast();
  vi.unstubAllGlobals();
  delete document.documentElement.dataset['theme'];
  delete document.documentElement.dataset['calm'];
  localStorage.clear();
});

const NOW = new Date('2026-03-12T15:00:00.000Z');
const status = (changes: Partial<SyncStatus> = {}): SyncStatus => ({
  state: 'idle',
  lastSyncAt: '2026-03-12T14:59:46.000Z',
  retryAt: null,
  problem: null,
  budgets: [
    { resource: 'graphql', limit: 5000, remaining: 4312, resetAt: '2026-03-12T15:40:00.000Z' },
  ],
  tasks: [{ name: 'repos', lastOkAt: '2026-03-12T14:59:46.000Z', ok: true }],
  conductor: null,
  ...changes,
});

describe('describeFreshness', () => {
  it('says how old the data is, with the budget as detail', () => {
    const fresh = describeFreshness(status(), 'open', NOW);
    expect(fresh).toMatchObject({ glyph: 'ok', text: 'Synced 14s ago' });
    expect(fresh.detail.join(' ')).toContain('GitHub graphql: 4,312 of 5,000 requests left');
    expect(
      describeFreshness(status({ lastSyncAt: '2026-03-12T12:00:00.000Z' }), 'open', NOW).text,
    ).toBe('Synced 3 hours ago');
  });

  it('says what is wrong in words and keeps the age of what is shown', () => {
    const offline = describeFreshness(
      status({
        state: 'offline',
        problem: 'GitHub cannot be reached.',
        retryAt: '2026-03-12T15:05:00.000Z',
      }),
      'open',
      NOW,
    );
    expect(offline).toMatchObject({ glyph: 'warn', text: 'Offline. Data from 14s ago' });
    expect(offline.detail[0]).toBe('GitHub cannot be reached.');
    expect(offline.detail[1]).toMatch(/^Next try at /);

    expect(describeFreshness(status({ state: 'rate-limited' }), 'open', NOW).text).toBe(
      'GitHub limit reached. Data from 14s ago',
    );
    expect(
      describeFreshness(status({ state: 'signed-out', lastSyncAt: null }), 'open', NOW).text,
    ).toBe('Not signed in to GitHub');
    expect(
      describeFreshness(status({ state: 'offline', lastSyncAt: null }), 'open', NOW).text,
    ).toBe('Offline. No data yet');
  });

  it('shows work in flight while it syncs, and never claims a sync that did not happen', () => {
    expect(describeFreshness(status({ state: 'syncing' }), 'open', NOW)).toMatchObject({
      glyph: 'run',
      text: 'Syncing',
    });
    expect(describeFreshness(status({ state: 'starting' }), 'open', NOW).text).toBe('Starting');
    expect(describeFreshness(status({ lastSyncAt: null }), 'open', NOW)).toMatchObject({
      glyph: 'none',
      text: 'Not synced yet',
    });
    expect(describeFreshness(undefined, 'connecting', NOW).text).toBe('Connecting');
  });

  it('warns when one part of the sync failed', () => {
    const fresh = describeFreshness(
      status({ tasks: [{ name: 'statistics', lastOkAt: null, ok: false }] }),
      'open',
      NOW,
    );
    expect(fresh.glyph).toBe('warn');
    expect(fresh.detail[0]).toBe(
      'The statistics sync failed last time, so that part may be out of date.',
    );
  });

  it('says so when the local server is gone, whatever the last status was', () => {
    const lost = describeFreshness(status(), 'lost', NOW);
    expect(lost).toMatchObject({ glyph: 'none', text: 'repo-pulse is not answering' });
    expect(lost.detail.join(' ')).toContain('repo-pulse start');
  });

  it('says nothing of Conductor while it is off', () => {
    expect(describeFreshness(status(), 'open', NOW).conductor).toBeNull();
    expect(describeConductor(null, NOW)).toEqual({ note: null, detail: [] });
    expect(describeConductor({ state: 'off', readAt: null, theirContract: null }, NOW)).toEqual({
      note: null,
      detail: [],
    });
    expect(describeFreshness(undefined, 'connecting', NOW).conductor).toBeNull();
    expect(
      describeFreshness(
        status({ conductor: { state: 'not-running', readAt: null, theirContract: null } }),
        'lost',
        NOW,
      ).conductor,
    ).toBeNull();
  });

  it('gives the age of what Conductor said while it is read, one hover away', () => {
    const connected = describeFreshness(
      status({
        conductor: { state: 'connected', readAt: '2026-03-12T14:59:52.000Z', theirContract: null },
      }),
      'open',
      NOW,
    );
    expect(connected).toMatchObject({ glyph: 'ok', text: 'Synced 14s ago', conductor: null });
    expect(connected.detail).toContain('Conductor read 8s ago.');
    expect(
      describeConductor({ state: 'connected', readAt: null, theirContract: null }, NOW),
    ).toEqual({ note: null, detail: [] });

    // Never on screen while it connects: it would flicker at every start.
    expect(
      describeConductor({ state: 'connecting', readAt: null, theirContract: null }, NOW),
    ).toEqual({ note: null, detail: ['Connecting to Conductor.'] });
  });

  it('says calmly when Conductor cannot be read, and never turns the mark into a warning', () => {
    const notes = (
      ['not-running', 'no-api', 'no-token', 'rejected', 'mismatch', 'unexpected'] as const
    ).map((state) => {
      const fresh = describeFreshness(
        status({ conductor: { state, readAt: null, theirContract: 2 } }),
        'open',
        NOW,
      );
      expect(fresh.glyph).toBe('ok');
      expect(fresh.text).toBe('Synced 14s ago');
      return fresh.conductor;
    });
    expect(notes).toEqual([
      'Conductor not connected',
      'Conductor has no status API yet',
      'Conductor needs a read token',
      'Conductor refused the read token',
      'Conductor speaks a different contract',
      "Conductor's answer was not understood",
    ]);

    const down = describeFreshness(
      status({
        conductor: {
          state: 'not-running',
          readAt: '2026-03-12T14:46:00.000Z',
          theirContract: null,
        },
      }),
      'open',
      NOW,
    );
    // After what is wrong with the sync, before the GitHub budget.
    expect(down.detail.slice(-4, -1)).toEqual([
      'Nothing answers at its address, which is fine while Conductor is not running. It is tried again every 15 seconds; until then its missions are shown as last known.',
      'Last read from Conductor 14 minutes ago.',
      'Settings has the details.',
    ]);
    expect(down.detail.at(-1)).toMatch(/^GitHub graphql: /);

    const never = describeConductor({ state: 'mismatch', readAt: null, theirContract: 2 }, NOW);
    expect(never.detail[0]).toBe(
      'repo-pulse speaks contract 1; this Conductor speaks 2. Update repo-pulse. Nothing is read from it until both speak the same one.',
    );
    expect(never.detail[1]).toBe('Nothing has been read from Conductor yet.');

    // A GitHub problem keeps its own glyph; Conductor adds no warning of its own.
    expect(
      describeFreshness(
        status({
          state: 'offline',
          conductor: { state: 'unexpected', readAt: null, theirContract: null },
        }),
        'open',
        NOW,
      ),
    ).toMatchObject({ glyph: 'warn', conductor: "Conductor's answer was not understood" });
  });
});

const VIEWS = [
  { to: '/', label: 'Overview', goKey: 'o' },
  { to: '/repos', label: 'Repositories', goKey: 'r' },
];
const shell = (at = '/') =>
  renderPage(
    <Routes>
      <Route element={<Shell views={VIEWS} tools={<span>tools here</span>} />}>
        <Route index element={<h1>The overview</h1>} />
        <Route path="repos" element={<h1>The repositories</h1>} />
      </Route>
    </Routes>,
    { at },
  );

describe('Shell', () => {
  it('shows the views, marks the current one, and goes to another', async () => {
    fakeServer({ '/api/v1/status': status() });
    shell();
    const nav = screen.getByRole('navigation', { name: 'Views' });
    expect(nav.querySelector('[aria-current="page"]')?.textContent).toBe('Overview');
    expect(screen.getByText('tools here')).toBeDefined();

    await userEvent.click(screen.getByRole('link', { name: 'Repositories' }));
    expect(screen.getByRole('heading', { name: 'The repositories' })).toBeDefined();
    expect(nav.querySelector('[aria-current="page"]')?.textContent).toBe('Repositories');
  });

  it('always shows how fresh the data is, and starts a sync on request', async () => {
    const calls = fakeServer({
      '/api/v1/status': status({ lastSyncAt: null }),
      '/api/v1/sync': { accepted: true },
    });
    shell();
    await waitFor(() => {
      expect(screen.getByText('Not synced yet')).toBeDefined();
    });
    await userEvent.click(screen.getByRole('button', { name: 'Sync now' }));
    expect(calls.map((call) => call.url)).toContain('/api/v1/sync');
  });

  it('says beside the sync time, muted and hidden on a phone, that Conductor is not connected', async () => {
    fakeServer({
      '/api/v1/status': status({
        conductor: { state: 'not-running', readAt: null, theirContract: null },
      }),
    });
    shell();
    const note = await screen.findByText('Conductor not connected');
    expect(note.className).toContain('max-sm:hidden');
    expect(note.className).not.toContain('font-medium');
    // In a tight header the note gives way first, not the sync time.
    expect(note.className).toContain('shrink-100');
    // One focusable mark: the note is part of what the tooltip explains.
    expect(note.closest('[tabindex="0"]')?.textContent).toMatch(
      /^Synced .*· Conductor not connected$/,
    );
  });

  it('has a way past the navigation, and a main area to land in', () => {
    fakeServer({ '/api/v1/status': status() });
    shell();
    expect(screen.getByRole('link', { name: 'Skip to content' }).getAttribute('href')).toBe(
      '#main',
    );
    expect(screen.getByRole('main').id).toBe('main');
  });

  it('switches the theme and stops motion from one menu', async () => {
    fakeServer({ '/api/v1/status': status() });
    shell();
    await userEvent.click(screen.getByRole('button', { name: 'Theme and motion' }));
    await userEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Dark' }));
    expect(themeChoice()).toBe('dark');

    await userEvent.click(screen.getByRole('button', { name: 'Theme and motion' }));
    expect(
      screen.getByRole('menuitemcheckbox', { name: 'Dark' }).getAttribute('aria-checked'),
    ).toBe('true');
    await userEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Stop all motion' }));
    expect(document.documentElement.dataset['calm']).toBe('true');
  });

  it('goes to a view from the menu that replaces the navigation on a phone', async () => {
    fakeServer({ '/api/v1/status': status() });
    shell();
    await userEvent.click(screen.getByRole('button', { name: 'Views' }));
    await userEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Repositories' }));
    expect(screen.getByRole('heading', { name: 'The repositories' })).toBeDefined();
  });

  it('shows a toast with its undo, and closes it', async () => {
    fakeServer({ '/api/v1/status': status() });
    shell();
    const undo = vi.fn();
    act(() => {
      showToast({ text: 'Snoozed until tomorrow', action: { label: 'Undo', run: undo } });
    });
    expect(screen.getByRole('status').textContent).toContain('Snoozed until tomorrow');
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(undo).toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toBe('');

    act(() => {
      showToast({ text: 'Copied', code: 'git push' });
    });
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.getByRole('status').textContent).toBe('');
  });
});

describe('AppRoutes', () => {
  it('says so at an address that is not a view, and offers the way back', () => {
    fakeServer({ '/api/v1/status': status() });
    renderPage(<AppRoutes />, { at: '/no-such-view' });
    expect(screen.getByRole('heading', { name: 'There is no view at this address' })).toBeDefined();
    expect(screen.getByRole('link', { name: 'Go to the overview' }).getAttribute('href')).toBe('/');
  });

  it('has the weekly review among its views', async () => {
    fakeServer({ '/api/v1/status': status() });
    renderPage(<AppRoutes />, { at: '/review' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Weekly review' })).toBeDefined();
    expect(
      screen
        .getAllByRole('link', { name: 'Review' })
        .some((link) => link.getAttribute('aria-current') === 'page'),
    ).toBe(true);
  });
});
