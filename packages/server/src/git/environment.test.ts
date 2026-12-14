import { afterEach, describe, expect, it, vi } from 'vitest';
import { childEnvironment, isSecretVariable } from './environment.js';

describe('isSecretVariable', () => {
  it('knows the variables that hold a GitHub token', () => {
    for (const name of [
      'GITHUB_TOKEN',
      'GH_TOKEN',
      'GH_ENTERPRISE_TOKEN',
      'GITHUB_ENTERPRISE_TOKEN',
    ]) {
      expect(isSecretVariable(name), name).toBe(true);
    }
  });

  it('knows repo-pulse’s own credentials, of today and of later', () => {
    for (const name of [
      'REPO_PULSE_TELEGRAM_TOKEN',
      'REPO_PULSE_TELEGRAM_CHAT',
      'REPO_PULSE_COPPICER_TOKEN',
      // No longer read, but a token left in it is still a token.
      'REPO_PULSE_CONDUCTOR_TOKEN',
      'REPO_PULSE_TOKEN',
      'REPO_PULSE_WEBHOOK_SECRET',
      'REPO_PULSE_MAIL_PASSWORD',
      'REPO_PULSE_STORE_CREDENTIALS',
    ]) {
      expect(isSecretVariable(name), name).toBe(true);
    }
  });

  it('matches in any case, as Windows does', () => {
    for (const name of ['github_token', 'Gh_Token', 'repo_pulse_telegram_token']) {
      expect(isSecretVariable(name), name).toBe(true);
    }
  });

  it('keeps everything else, repo-pulse’s other settings included', () => {
    for (const name of [
      'PATH',
      'Path',
      'HOME',
      'USERPROFILE',
      'SystemRoot',
      'LANG',
      'GIT_DIR',
      'GITHUB_ACTIONS',
      'GH_HOST',
      'REPO_PULSE_CONFIG',
      'REPO_PULSE_DATA_DIR',
      'REPO_PULSE_PORT',
      'MY_GITHUB_TOKEN_NOTE',
      'XREPO_PULSE_TOKEN',
    ]) {
      expect(isSecretVariable(name), name).toBe(false);
    }
  });
});

describe('childEnvironment', () => {
  const env = {
    PATH: '/usr/bin',
    HOME: '/home/rowan-vale',
    GITHUB_TOKEN: 'not-a-real-token',
    gh_token: 'not-a-real-token',
    GH_ENTERPRISE_TOKEN: 'not-a-real-token',
    GITHUB_ENTERPRISE_TOKEN: 'not-a-real-token',
    REPO_PULSE_TELEGRAM_TOKEN: 'not-a-real-token',
    REPO_PULSE_TELEGRAM_CHAT: '1234',
    REPO_PULSE_COPPICER_TOKEN: 'not-a-real-token',
    REPO_PULSE_DATA_DIR: '/home/rowan-vale/cache',
    UNSET: undefined,
  };

  it('passes on everything but the tokens, and drops what is not set', () => {
    expect(childEnvironment({}, env)).toEqual({
      PATH: '/usr/bin',
      HOME: '/home/rowan-vale',
      REPO_PULSE_DATA_DIR: '/home/rowan-vale/cache',
    });
  });

  it('puts the given settings on top', () => {
    expect(childEnvironment({ LC_ALL: 'C', HOME: '/tmp/tidewater' }, env)).toEqual({
      PATH: '/usr/bin',
      HOME: '/tmp/tidewater',
      REPO_PULSE_DATA_DIR: '/home/rowan-vale/cache',
      LC_ALL: 'C',
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('starts from this process’s own environment, and changes nothing in it', () => {
    vi.stubEnv('GITHUB_TOKEN', 'not-a-real-token');
    vi.stubEnv('REPO_PULSE_DATA_DIR', '/home/rowan-vale/cache');
    const before = JSON.stringify(process.env);
    const child = childEnvironment({ GIT_TERMINAL_PROMPT: '0' });
    expect(child['GIT_TERMINAL_PROMPT']).toBe('0');
    expect(child['REPO_PULSE_DATA_DIR']).toBe('/home/rowan-vale/cache');
    expect('GITHUB_TOKEN' in child).toBe(false);
    // Compared as text, so a failure does not print this machine's environment.
    expect(JSON.stringify(process.env) === before).toBe(true);
  });
});
