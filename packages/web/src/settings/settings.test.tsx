// @vitest-environment jsdom
import type { Settings } from '@repo-pulse/shared';
import userEvent from '@testing-library/user-event';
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
    { key: 'conductor.url', value: '', source: 'default' },
    { key: 'neglect.quiet_days', value: 21, source: 'default' },
  ],
  file: { path: '/home/rowan/.config/repo-pulse/config.toml', found: true },
  token: 'gh',
  telegram: { state: 'off', lastSentAt: null },
  conductor: {
    state: 'off',
    url: null,
    readAt: null,
    theirContract: null,
    tokenFrom: 'none',
    onHold: false,
    killed: false,
    foreignMarks: 0,
  },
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
    expect(row(/Conductor's address/).getByText('Off')).toBeDefined();
    expect(row(/raised as gone quiet/).getByText('After 21 days')).toBeDefined();
  });

  it('keeps its columns whatever the length of a name or a folder, so a phone never scrolls sideways', async () => {
    fakeServer({ '/api/v1/settings': SETTINGS });
    renderPage(<SettingsPage />);
    const table = await screen.findByRole('table', { name: 'Settings in effect' });
    // A table sizes itself to its longest word unless it is told not to; a real browser checks the result.
    expect(table.className).toContain('table-fixed');
    expect(table.className).toContain('[overflow-wrap:anywhere]');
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
    ).toEqual([
      'Server',
      'Clones on this machine',
      'GitHub',
      'Sync',
      'Notifications',
      'Conductor',
      'Neglect',
    ]);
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

  it('says how Telegram stands, and never shows a token', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-03-09T10:00:00Z') });
    const telegram = () => within(screen.getByText('Telegram').closest('div') ?? document.body);
    fakeServer({ '/api/v1/settings': SETTINGS });
    const off = renderPage(<SettingsPage />);
    await screen.findByRole('table');
    expect(telegram().getByText('Off')).toBeDefined();
    expect(telegram().getByText(/^Nothing is sent\./)).toBeDefined();
    expect(telegram().queryByRole('button')).toBeNull();
    off.unmount();

    fakeServer({
      '/api/v1/settings': {
        ...SETTINGS,
        telegram: { state: 'ready', lastSentAt: '2026-03-09T08:00:00Z' },
      },
    });
    const on = renderPage(<SettingsPage />);
    await screen.findByRole('table');
    expect(telegram().getByText('On')).toBeDefined();
    expect(telegram().getByText(/^It only sends/)).toBeDefined();
    expect(telegram().getByText('The last message went out 2 hours ago.')).toBeDefined();
    on.unmount();
    vi.useRealTimers();
  });

  it('leads from a problem with Telegram to the command that says what it is', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const telegram = () => within(screen.getByText('Telegram').closest('div') ?? document.body);
    for (const [state, words] of [
      ['no-credentials', 'Token or chat not found'],
      ['rejected', 'Not accepted by Telegram'],
    ] as const) {
      fakeServer({
        '/api/v1/settings': { ...SETTINGS, telegram: { state, lastSentAt: null } },
      });
      const page = renderPage(<SettingsPage />);
      await screen.findByRole('table');
      expect(telegram().getByText(words)).toBeDefined();
      await userEvent.click(telegram().getByRole('button', { name: 'Copy test command' }));
      expect(writeText).toHaveBeenLastCalledWith('repo-pulse telegram test');
      page.unmount();
    }

    // Not reached is nothing to fix: it is tried again by itself.
    fakeServer({
      '/api/v1/settings': { ...SETTINGS, telegram: { state: 'unreachable', lastSentAt: null } },
    });
    renderPage(<SettingsPage />);
    await screen.findByRole('table');
    expect(telegram().getByText('Telegram was not reached')).toBeDefined();
    expect(telegram().queryByRole('button')).toBeNull();
  });

  it('says that Telegram is starting before the token was looked for', async () => {
    fakeServer({
      '/api/v1/settings': { ...SETTINGS, telegram: { state: 'waiting', lastSentAt: null } },
    });
    renderPage(<SettingsPage />);
    expect(await screen.findByText('Looking for the bot token and the chat.')).toBeDefined();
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

  it('say after how many days, and that Conductor is off until it has an address', () => {
    expect(valueWords('neglect.quiet_days', 21)).toBe('After 21 days');
    expect(valueWords('neglect.quiet_days', 1)).toBe('After 1 day');
    expect(valueWords('neglect.quiet_days', 0)).toBe('Off');
    expect(valueWords('neglect.projects', ['tidewater/harbor-api=14'])).toEqual([
      'tidewater/harbor-api=14',
    ]);
    expect(valueWords('conductor.url', '')).toBe('Off');
    expect(valueWords('conductor.url', 'http://127.0.0.1:3000')).toBe('http://127.0.0.1:3000');
  });

  it('put a setting this page does not know under its own heading, without a description', () => {
    expect(sectionsOf([{ key: 'someday.enabled', value: false, source: 'default' }])).toEqual([
      {
        name: 'Other',
        settings: [{ key: 'someday.enabled', value: false, source: 'default', about: '' }],
      },
    ]);
  });
});
