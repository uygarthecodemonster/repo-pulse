import { readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** The parts of the machine the configuration depends on, passed in so tests can stand in for any system. */
export interface ConfigEnvironment {
  env: Readonly<Record<string, string | undefined>>;
  platform: NodeJS.Platform;
  homeDir: string;
  /** Returns the file's text, or null when the file does not exist. */
  readFile: (file: string) => string | null;
}

/** The path functions for a platform, so Windows paths can be handled on any machine. */
export function pathsFor(platform: NodeJS.Platform): path.PlatformPath {
  return platform === 'win32' ? path.win32 : path.posix;
}

/**
 * Where the configuration file lives: `%APPDATA%\repo-pulse\config.toml` on
 * Windows and `~/.config/repo-pulse/config.toml` elsewhere. `REPO_PULSE_CONFIG`
 * overrides both.
 */
export function configFilePath({ env, platform, homeDir }: ConfigEnvironment): string {
  const paths = pathsFor(platform);
  const override = env['REPO_PULSE_CONFIG'];
  if (override) return paths.resolve(override);

  const base =
    platform === 'win32'
      ? (env['APPDATA'] ?? paths.join(homeDir, 'AppData', 'Roaming'))
      : (env['XDG_CONFIG_HOME'] ?? paths.join(homeDir, '.config'));
  return paths.join(base, 'repo-pulse', 'config.toml');
}

/** Turns `~` and `~/folder` into a path below the home folder. Other paths are returned normalised. */
export function expandHome(input: string, { platform, homeDir }: ConfigEnvironment): string {
  const paths = pathsFor(platform);
  if (input === '~') return homeDir;
  if (input.startsWith('~/') || input.startsWith('~\\')) {
    return paths.join(homeDir, input.slice(2));
  }
  return paths.normalize(input);
}

/** The real machine: its environment, its home folder and its files. */
export function systemEnvironment(): ConfigEnvironment {
  return {
    env: process.env,
    platform: process.platform,
    homeDir: os.homedir(),
    readFile(file) {
      try {
        return readFileSync(file, 'utf8');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw error;
      }
    },
  };
}
