// @vitest-environment jsdom
import {
  CONDUCTOR_STATES,
  type ConductorState,
  type ConductorTokenFrom,
  type Settings,
} from '@repo-pulse/shared';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONDUCTOR_WORDS, conductorMeaning, contractWords, swarmFileWords } from '../lib/conductor';
import { fakeServer, renderPage, screen, within } from '../test/render';
import {
  CONDUCTOR_STORE_COMMAND,
  CONDUCTOR_TOKEN_WORDS,
  conductorStoreCommand,
  conductorTokenWords,
  every,
  sectionsOf,
  valueWords,
} from './logic';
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
    foreignManifests: 0,
    manifestContract: null,
  },
  store: 'linux',
  dataDir: '/home/rowan/.local/share/repo-pulse',
  version: '1.2.3',
};

const row = (name: RegExp) => within(screen.getByRole('row', { name }));

afterEach(() => {
  vi.unstubAllGlobals();
  // A test that failed before it set the clock back must not leave a fake one to the next.
  vi.useRealTimers();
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

  const conductorFact = () =>
    within(screen.getByText('Conductor', { selector: 'dt' }).closest('div') ?? document.body);
  const withConductor = (conductor: Partial<Settings['conductor']>): Settings => ({
    ...SETTINGS,
    conductor: {
      ...SETTINGS.conductor,
      state: 'connected',
      url: 'http://127.0.0.1:3000',
      readAt: '2026-03-09T09:58:00Z',
      tokenFrom: 'environment',
      ...conductor,
    },
  });

  it('says that Conductor is off until it has an address, after Telegram', async () => {
    fakeServer({ '/api/v1/settings': SETTINGS });
    renderPage(<SettingsPage />);
    await screen.findByRole('table');
    const facts = screen.getByRole('region', { name: 'This installation' }).querySelectorAll('dt');
    expect([...facts].map((fact) => fact.textContent).slice(-3)).toEqual([
      'Telegram',
      'Conductor',
      'Cache',
    ]);
    expect(conductorFact().getByText('Off')).toBeDefined();
    expect(conductorFact().getByText(/set url under \[conductor\]/)).toBeDefined();
    // Nothing about a token while nothing is read.
    expect(conductorFact().queryByText(/read token/)).toBeNull();
    expect(conductorFact().queryByRole('button')).toBeNull();
  });

  it('still says what was ignored after Conductor was turned off', async () => {
    fakeServer({
      '/api/v1/settings': { ...SETTINGS, conductor: { ...SETTINGS.conductor, foreignMarks: 1 } },
    });
    renderPage(<SettingsPage />);
    await screen.findByRole('table');
    expect(conductorFact().getByText('Off')).toBeDefined();
    expect(
      conductorFact().getByText('Ignored 1 session marked with another contract.'),
    ).toBeDefined();
  });

  it('says how Conductor stands, where its token comes from, and never shows one', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-03-09T10:00:00Z') });
    fakeServer({ '/api/v1/settings': withConductor({ foreignMarks: 2 }) });
    const connected = renderPage(<SettingsPage />);
    await screen.findByRole('table');
    expect(conductorFact().getByText('Connected')).toBeDefined();
    expect(conductorFact().getByText('http://127.0.0.1:3000')).toBeDefined();
    expect(conductorFact().getByText('Last read 2 minutes ago.')).toBeDefined();
    expect(
      conductorFact().getByText('The read token comes from REPO_PULSE_CONDUCTOR_TOKEN.'),
    ).toBeDefined();
    expect(
      conductorFact().getByText('Ignored 2 sessions marked with another contract.'),
    ).toBeDefined();
    expect(conductorFact().queryByRole('button')).toBeNull();
    connected.unmount();

    fakeServer({
      '/api/v1/settings': withConductor({ state: 'not-running', tokenFrom: 'store' }),
    });
    const down = renderPage(<SettingsPage />);
    await screen.findByRole('table');
    expect(conductorFact().getByText('Not connected')).toBeDefined();
    expect(conductorFact().getByText(/^Nothing answers at its address/)).toBeDefined();
    expect(conductorFact().getByText(/from the credential store of this system/)).toBeDefined();
    expect(conductorFact().queryByText(/another contract/)).toBeNull();
    expect(conductorFact().queryByText(/swarm file/)).toBeNull();
    down.unmount();

    fakeServer({
      '/api/v1/settings': withConductor({ state: 'connecting', readAt: null, tokenFrom: 'none' }),
    });
    renderPage(<SettingsPage />);
    await screen.findByRole('table');
    expect(conductorFact().getByText('Connecting')).toBeDefined();
    // Not looked for yet, so nothing is said of it.
    expect(conductorFact().queryByText(/read token/)).toBeNull();
    expect(conductorFact().queryByText(/^Last read/)).toBeNull();
    vi.useRealTimers();
  });

  it('does not ask for a token that Conductor does not need, or that was not looked for', async () => {
    fakeServer({ '/api/v1/settings': withConductor({ tokenFrom: 'none' }) });
    const connected = renderPage(<SettingsPage />);
    await screen.findByRole('table');
    expect(conductorFact().getByText('Conductor is read without a token.')).toBeDefined();
    expect(conductorFact().queryByRole('button')).toBeNull();
    connected.unmount();

    // A round that failed before it looked for the token says nothing of it.
    fakeServer({ '/api/v1/settings': withConductor({ state: 'unexpected', tokenFrom: 'none' }) });
    const unexpected = renderPage(<SettingsPage />);
    await screen.findByRole('table');
    expect(conductorFact().getByText('Answer not understood')).toBeDefined();
    expect(conductorFact().queryByText(/read token/)).toBeNull();
    expect(conductorFact().queryByRole('button')).toBeNull();
    unexpected.unmount();

    fakeServer({ '/api/v1/settings': withConductor({ tokenFrom: 'demo' }) });
    renderPage(<SettingsPage />);
    await screen.findByRole('table');
    expect(
      conductorFact().getByText(
        'The demo uses a read token of its own, for its stand-in Conductor.',
      ),
    ).toBeDefined();
  });

  it('says every state of Conductor with its own words', async () => {
    for (const state of ['no-api', 'rejected', 'unexpected'] as const) {
      fakeServer({ '/api/v1/settings': withConductor({ state }) });
      const page = renderPage(<SettingsPage />);
      await screen.findByRole('table');
      expect(conductorFact().getByText(CONDUCTOR_WORDS[state].text)).toBeDefined();
      expect(conductorFact().getByText(CONDUCTOR_WORDS[state].detail)).toBeDefined();
      page.unmount();
    }
  });

  it('names both contracts when Conductor speaks another one', async () => {
    fakeServer({ '/api/v1/settings': withConductor({ state: 'mismatch', theirContract: 2 }) });
    renderPage(<SettingsPage />);
    await screen.findByRole('table');
    expect(conductorFact().getByText('Speaks a different contract')).toBeDefined();
    expect(
      conductorFact().getByText(/^repo-pulse speaks contract 1; this Conductor speaks 2\./),
    ).toBeDefined();
  });

  it('says calmly how many swarm files speak another contract, and which', async () => {
    fakeServer({
      '/api/v1/settings': withConductor({
        state: 'not-running',
        foreignManifests: 2,
        manifestContract: 2,
      }),
    });
    renderPage(<SettingsPage />);
    await screen.findByRole('table');
    expect(conductorFact().getByText('Not connected')).toBeDefined();
    const line = conductorFact().getByText(
      '2 swarm files speak contract 2; repo-pulse speaks 1. They are ignored.',
    );
    // Said as a fact, not as a warning: muted, with no glyph of its own.
    expect(line.className).toBe('text-sm text-muted');
    expect(line.querySelector('svg')).toBeNull();
    // The one glyph is the state's, and it is not a warning's.
    const fact = screen.getByText('Conductor', { selector: 'dt' }).closest('div');
    const glyphs = [...(fact?.querySelectorAll('svg') ?? [])];
    expect(glyphs.map((glyph) => glyph.getAttribute('class'))).toEqual(['text-none']);
  });

  it('leads from a missing read token to the command for the credential store of the server', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    for (const store of ['windows', 'mac', 'linux'] as const) {
      fakeServer({
        '/api/v1/settings': {
          ...withConductor({ state: 'no-token', tokenFrom: 'none', readAt: null }),
          store,
        },
      });
      const page = renderPage(<SettingsPage />);
      await screen.findByRole('table');
      expect(conductorFact().getByText('Needs a read token')).toBeDefined();
      expect(
        conductorFact().getByText(/^No read token was found: set REPO_PULSE_CONDUCTOR_TOKEN, or/),
      ).toBeDefined();
      await userEvent.click(conductorFact().getByRole('button', { name: 'Copy store command' }));
      expect(writeText).toHaveBeenLastCalledWith(CONDUCTOR_STORE_COMMAND[store]);
      page.unmount();
    }

    // A system whose store the server cannot read: the variable is the only way.
    fakeServer({
      '/api/v1/settings': {
        ...withConductor({ state: 'no-token', tokenFrom: 'none', readAt: null }),
        store: null,
      },
    });
    renderPage(<SettingsPage />);
    await screen.findByRole('table');
    expect(
      conductorFact().getByText(
        'No read token was found: set REPO_PULSE_CONDUCTOR_TOKEN. It is looked for again every 10 minutes.',
      ),
    ).toBeDefined();
    expect(conductorFact().queryByRole('button')).toBeNull();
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

  it('put the read token where the server looks for it, asking for it rather than taking it', () => {
    expect(CONDUCTOR_STORE_COMMAND).toEqual({
      windows: 'cmdkey /generic:repo-pulse:conductor-token /user:repo-pulse /pass',
      mac: 'security add-generic-password -U -s repo-pulse -a conductor-token -w',
      linux:
        'secret-tool store --label="repo-pulse Conductor token" service repo-pulse account conductor-token',
    });
  });

  it('offer the store command only where it helps', () => {
    const offered = (state: ConductorState, tokenFrom: ConductorTokenFrom) =>
      conductorStoreCommand({ state, tokenFrom }, 'linux') !== null;
    expect(offered('no-token', 'none')).toBe(true);
    // A refused token from the store is replaced there.
    expect(offered('rejected', 'store')).toBe(true);
    expect(offered('rejected', 'environment')).toBe(false);
    expect(offered('connected', 'none')).toBe(false);
    expect(offered('unexpected', 'none')).toBe(false);
    expect(conductorStoreCommand({ state: 'no-token', tokenFrom: 'none' }, null)).toBeNull();
  });

  it('speak of the read token only once it was looked for', () => {
    for (const state of ['off', 'connecting'] as const) {
      expect(conductorTokenWords({ state, tokenFrom: 'environment' }, 'linux')).toBeNull();
    }
    for (const state of ['not-running', 'no-api', 'mismatch', 'unexpected'] as const) {
      expect(conductorTokenWords({ state, tokenFrom: 'none' }, 'linux')).toBeNull();
    }
    expect(conductorTokenWords({ state: 'rejected', tokenFrom: 'store' }, 'mac')).toBe(
      CONDUCTOR_TOKEN_WORDS.store,
    );
  });

  it('say every state of Conductor, and only some of them in the header', () => {
    expect(CONDUCTOR_STATES.filter((state) => CONDUCTOR_WORDS[state].header !== null)).toEqual([
      'not-running',
      'no-api',
      'no-token',
      'rejected',
      'mismatch',
      'unexpected',
    ]);
    expect(contractWords(2)).toBe(
      'repo-pulse speaks contract 1; this Conductor speaks 2. Update repo-pulse.',
    );
    expect(contractWords(0)).toBe(
      'repo-pulse speaks contract 1; this Conductor speaks 0. Update Conductor.',
    );
    expect(contractWords(null)).toBe(
      'repo-pulse speaks contract 1; this Conductor speaks another.',
    );
    expect(swarmFileWords({ foreignManifests: 1, manifestContract: 2 })).toBe(
      '1 swarm file speaks contract 2; repo-pulse speaks 1. It is ignored.',
    );
    expect(swarmFileWords({ foreignManifests: 3, manifestContract: null })).toBe(
      '3 swarm files speak other contracts; repo-pulse speaks 1. They are ignored.',
    );
    expect(swarmFileWords({ foreignManifests: 1, manifestContract: null })).toBe(
      '1 swarm file speaks another contract; repo-pulse speaks 1. It is ignored.',
    );
    expect(conductorMeaning({ state: 'rejected', theirContract: null })).toBe(
      CONDUCTOR_WORDS.rejected.detail,
    );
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
