// @vitest-environment jsdom
import type { Settings } from '@repo-pulse/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeServer, renderPage, screen, within } from '../test/render';
import { every, sectionsOf, valueWords } from './logic';
import { SettingsPage } from './settings';

const SETTINGS: Settings = {
  settings: [
    { key: 'port', value: 4343, source: 'environment' },
    { key: 'scan.roots', value: ['/home/rowan/code', '/home/rowan/src'], source: 'file' },
    { key: 'scan.max_depth', value: 4, source: 'default' },
    { key: 'github.hide', value: [], source: 'default' },
    { key: 'github.show_archived', value: false, source: 'default' },
    { key: 'sync.local_seconds', value: 30, source: 'default' },
    { key: 'sync.stats_seconds', value: 3600, source: 'default' },
    { key: 'notifications.desktop', value: true, source: 'file' },
  ],
  file: { path: '/home/rowan/.config/repo-pulse/config.toml', found: true },
  token: 'gh',
  dataDir: '/home/rowan/.local/share/repo-pulse',
  version: '1.2.3',
};

const row = (name: RegExp) => within(screen.getByRole('row', { name }));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the settings page', () => {
  it('shows every setting with what it does, its value and where the value comes from', async () => {
    fakeServer({ '/api/v1/settings': SETTINGS });
    renderPage(<SettingsPage />);
    await screen.findByRole('table', { name: 'Settings in effect' });

    expect(row(/The local port/).getByText('4343')).toBeDefined();
    expect(row(/The local port/).getByText('Environment')).toBeDefined();
    expect(row(/The local port/).getByText('port')).toBeDefined();

    const roots = row(/Folders searched for clones/);
    expect(roots.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      '/home/rowan/code',
      '/home/rowan/src',
    ]);
    expect(roots.getByText('Configuration file')).toBeDefined();

    expect(row(/Repositories to leave out/).getByText('None')).toBeDefined();
    expect(row(/Show archived repositories/).getByText('Off')).toBeDefined();
    expect(row(/Show archived repositories/).getByText('Default')).toBeDefined();
    expect(row(/How often the clones/).getByText('Every 30 seconds')).toBeDefined();
    expect(row(/How often the year of commits/).getByText('Every hour')).toBeDefined();
    expect(row(/^Desktop notifications/).getByText('On')).toBeDefined();
  });

  it('groups the settings by the sections of the file', async () => {
    fakeServer({ '/api/v1/settings': SETTINGS });
    renderPage(<SettingsPage />);
    await screen.findByRole('table');
    expect(
      screen
        .getAllByRole('columnheader')
        .slice(3)
        .map((cell) => cell.textContent),
    ).toEqual(['Server', 'Clones on this machine', 'GitHub', 'Sync', 'Notifications']);
  });

  it('says where the token came from, and never shows one', async () => {
    fakeServer({ '/api/v1/settings': SETTINGS });
    renderPage(<SettingsPage />);
    const installation = within(await screen.findByRole('region', { name: 'This installation' }));
    expect(installation.getByText('From the GitHub CLI')).toBeDefined();
    expect(installation.getByText('Read-only')).toBeDefined();
    expect(installation.getByText('1.2.3')).toBeDefined();
    expect(installation.getByText('/home/rowan/.config/repo-pulse/config.toml')).toBeDefined();
    expect(installation.getByText(/^Found\./)).toBeDefined();
    expect(installation.getByRole('button', { name: 'Copy path' })).toBeDefined();
    expect(installation.getByText('/home/rowan/.local/share/repo-pulse')).toBeDefined();
    // The page offers nothing to type a token into, and nothing to change.
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('says what to do when no token was found, and what the demo is', async () => {
    fakeServer({
      '/api/v1/settings': { ...SETTINGS, token: 'none', file: { ...SETTINGS.file, found: false } },
    });
    const first = renderPage(<SettingsPage />);
    expect(await screen.findByText('Not found')).toBeDefined();
    expect(screen.getByText(/Sign in with "gh auth login"/)).toBeDefined();
    expect(screen.getByText(/^Not there yet/)).toBeDefined();
    first.unmount();

    fakeServer({ '/api/v1/settings': { ...SETTINGS, token: 'demo', file: null, dataDir: null } });
    renderPage(<SettingsPage />);
    expect(await screen.findByText(/This is the demo/)).toBeDefined();
    expect(screen.getByText('None. Every setting has its default.')).toBeDefined();
    expect(screen.getByText(/^In memory\./)).toBeDefined();
  });

  it('shows its shape while loading, and says so when the server is gone', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => undefined)),
    );
    const first = renderPage(<SettingsPage />);
    expect(screen.getByLabelText('Loading the settings').getAttribute('aria-busy')).toBe('true');
    first.unmount();

    fakeServer({});
    renderPage(<SettingsPage />);
    expect(await screen.findByText(/repo-pulse is not answering/)).toBeDefined();
  });
});

describe('the words for a setting', () => {
  it('say how often in the largest unit that fits exactly', () => {
    expect([1, 30, 60, 90, 300, 3600, 7200].map(every)).toEqual([
      'Every second',
      'Every 30 seconds',
      'Every minute',
      'Every 90 seconds',
      'Every 5 minutes',
      'Every hour',
      'Every 2 hours',
    ]);
  });

  it('keep a plain number a number, and a list a list', () => {
    expect(valueWords('scan.max_depth', 4)).toBe('4');
    expect(valueWords('sync.needs_seconds', 60)).toBe('Every minute');
    expect(valueWords('github.include', ['fernhill-labs'])).toEqual(['fernhill-labs']);
    expect(valueWords('notifications.comments', true)).toBe('On');
  });

  it('put a setting this page does not know under its own heading, without a description', () => {
    expect(sectionsOf([{ key: 'telegram.enabled', value: false, source: 'default' }])).toEqual([
      {
        name: 'Other',
        settings: [{ key: 'telegram.enabled', value: false, source: 'default', about: '' }],
      },
    ]);
  });
});
