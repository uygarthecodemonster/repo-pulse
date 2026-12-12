import type { ConfigSource, EffectiveConfig } from '@repo-pulse/shared';
import { parse, TomlError } from 'smol-toml';
import type { z } from 'zod';
import {
  configFilePath,
  expandHome,
  pathsFor,
  systemEnvironment,
  type ConfigEnvironment,
} from './paths.js';

export { systemEnvironment };
import { defaultConfig, fileSchema, portFromText, SETTINGS, type ConfigFile } from './schema.js';

/** A configuration the user has to fix. The message says which setting, and why. */
export class ConfigError extends Error {
  override name = 'ConfigError';
}

/**
 * Loads the configuration: defaults, then the file, then the environment.
 * A missing file is fine. A file that cannot be understood is an error that
 * names every setting that is wrong.
 */
export function loadConfig(environment: ConfigEnvironment = systemEnvironment()): EffectiveConfig {
  const file = configFilePath(environment);
  const text = readText(file, environment);
  const fromFile = text === null ? {} : flatten(validate(parseToml(text, file), file));

  const config = defaultConfig();
  const sources: Record<string, ConfigSource> = {};
  for (const [key, set] of Object.entries(SETTINGS)) {
    sources[key] = 'default';
    if (key in fromFile) {
      set(config, fromFile[key]);
      sources[key] = 'file';
    }
  }

  const portText = environment.env['REPO_PULSE_PORT'];
  if (portText !== undefined && portText !== '') {
    const parsed = portFromText.safeParse(portText);
    if (!parsed.success) {
      throw new ConfigError(
        `REPO_PULSE_PORT must be a port from 1024 to 65535, not "${portText}".`,
      );
    }
    config.port = parsed.data;
    sources['port'] = 'environment';
  }

  // Claude Code itself looks at this variable for its folder, so repo-pulse follows it.
  const claudeDir = environment.env['CLAUDE_CONFIG_DIR'];
  if (sources['claude.dir'] === 'default' && claudeDir !== undefined && claudeDir !== '') {
    config.claude.dir = claudeDir;
    sources['claude.dir'] = 'environment';
  }

  config.scan.roots = config.scan.roots.map((root) =>
    absolute(root, 'scan.roots', file, environment),
  );
  config.claude.dir = absolute(config.claude.dir, 'claude.dir', file, environment);
  if (config.preflight.path !== '') {
    config.preflight.path = absolute(config.preflight.path, 'preflight.path', file, environment);
  }
  return { config, sources, file: { path: file, found: text !== null } };
}

function readText(file: string, environment: ConfigEnvironment): string | null {
  try {
    return environment.readFile(file);
  } catch (error) {
    throw new ConfigError(`Could not read ${file}: ${(error as Error).message}`);
  }
}

function parseToml(text: string, file: string): unknown {
  try {
    return parse(text);
  } catch (error) {
    if (error instanceof TomlError) {
      throw new ConfigError(
        `${file} is not valid TOML (line ${error.line}, column ${error.column}): ${firstLine(error.message)}`,
      );
    }
    throw error;
  }
}

function validate(data: unknown, file: string): ConfigFile {
  const result = fileSchema.safeParse(data);
  if (result.success) return result.data;
  const problems = result.error.issues.flatMap(describe);
  throw new ConfigError(
    `${file} has ${problems.length === 1 ? 'a setting' : 'settings'} to fix:\n${problems.map((p) => `  ${p}`).join('\n')}`,
  );
}

function describe(issue: z.core.$ZodIssue): string[] {
  const key = issue.path.join('.');
  if (issue.code === 'unrecognized_keys') {
    return issue.keys.map((name) => `${[key, name].filter(Boolean).join('.')}: unknown setting`);
  }
  const message = issue.message.replace(/^Invalid input: /, '');
  return [`${key}: ${message.charAt(0).toLowerCase()}${message.slice(1)}`];
}

/** Turns the nested file into `section.setting` keys, which is how settings are named everywhere else. */
function flatten(file: ConfigFile): Record<string, unknown> {
  const flat: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(file)) {
    if (typeof value === 'object' && !Array.isArray(value)) {
      for (const [inner, innerValue] of Object.entries(value))
        flat[`${name}.${inner}`] = innerValue;
    } else {
      flat[name] = value;
    }
  }
  return flat;
}

function absolute(
  folder: string,
  setting: string,
  file: string,
  environment: ConfigEnvironment,
): string {
  const expanded = expandHome(folder, environment);
  if (!pathsFor(environment.platform).isAbsolute(expanded)) {
    throw new ConfigError(
      `${file}: ${setting}: "${folder}" must be an absolute path or start with ~`,
    );
  }
  return expanded;
}

function firstLine(text: string): string {
  return text.split('\n', 1)[0] ?? text;
}
