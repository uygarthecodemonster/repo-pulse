import { describe, expect, it } from 'vitest';
import { gitHubRepoId, parseRemoteUrl } from './remote.js';

const atlas = { host: 'github.com', owner: 'rowan-vale', name: 'atlas-cli' };

describe('parseRemoteUrl', () => {
  it('reads every common form of the same address', () => {
    for (const address of [
      'https://github.com/rowan-vale/atlas-cli',
      'https://github.com/rowan-vale/atlas-cli.git',
      'https://github.com/rowan-vale/atlas-cli/',
      'https://github.com/rowan-vale/atlas-cli.git/',
      'http://github.com/rowan-vale/atlas-cli.git',
      'git://github.com/rowan-vale/atlas-cli.git',
      'git@github.com:rowan-vale/atlas-cli.git',
      'git@github.com:rowan-vale/atlas-cli',
      'github.com:rowan-vale/atlas-cli.git',
      'ssh://git@github.com/rowan-vale/atlas-cli.git',
      'ssh://git@github.com:22/rowan-vale/atlas-cli.git',
      'HTTPS://GitHub.com/rowan-vale/atlas-cli.GIT',
      '  https://github.com/rowan-vale/atlas-cli.git\r\n',
    ]) {
      expect(parseRemoteUrl(address), address).toEqual(atlas);
    }
  });

  it('drops credentials that are part of the address', () => {
    const parsed = parseRemoteUrl(
      'https://sam:not-a-real-token@github.com/rowan-vale/atlas-cli.git',
    );
    expect(parsed).toEqual(atlas);
    expect(JSON.stringify(parsed)).not.toMatch(/sam|token/);
  });

  it('keeps dots and case in the owner and the name', () => {
    expect(parseRemoteUrl('git@github.com:Fernhill-Labs/docs.site.git')).toEqual({
      host: 'github.com',
      owner: 'Fernhill-Labs',
      name: 'docs.site',
    });
  });

  it('reads other hosts too', () => {
    expect(parseRemoteUrl('git@gitlab.example:team/tool.git')).toEqual({
      host: 'gitlab.example',
      owner: 'team',
      name: 'tool',
    });
  });

  it('returns null for what is not a repository on a host', () => {
    for (const address of [
      '',
      '/srv/git/atlas-cli.git',
      '../atlas-cli',
      'C:\\code\\atlas-cli',
      'C:/code/atlas-cli',
      'file:///srv/git/atlas-cli.git',
      'https://github.com/rowan-vale',
      'https://github.com/',
      'https://gitlab.example/group/subgroup/tool.git',
      'git@github.com:atlas-cli.git',
      'not an address',
    ]) {
      expect(parseRemoteUrl(address), address).toBeNull();
    }
  });
});

describe('gitHubRepoId', () => {
  it('is the lower-cased owner and name for GitHub', () => {
    expect(gitHubRepoId(parseRemoteUrl('git@github.com:Fernhill-Labs/Quillmark.git'))).toBe(
      'fernhill-labs/quillmark',
    );
    expect(
      gitHubRepoId(parseRemoteUrl('ssh://git@ssh.github.com:443/rowan-vale/atlas-cli.git')),
    ).toBe('rowan-vale/atlas-cli');
  });

  it('is null for another host, and for no remote', () => {
    expect(gitHubRepoId(parseRemoteUrl('git@gitlab.example:team/tool.git'))).toBeNull();
    expect(gitHubRepoId(parseRemoteUrl('https://github.com.evil.example/a/b'))).toBeNull();
    expect(gitHubRepoId(null)).toBeNull();
  });
});
