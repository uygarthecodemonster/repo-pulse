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

  // Coppicer keeps its home where this variable says, so repo-pulse looks there too.
  const coppicerHome = environment.env['COPPICER_HOME'];
  if (sources['coppicer.home'] === 'default' && coppicerHome !== undefined && coppicerHome !== '') {
    config.coppicer.home = coppicerHome;
    sources['coppicer.home'] = 'environment';
  }

  config.scan.roots = config.scan.roots.map((root) =>
    absolute(root, 'scan.roots', file, environment),
  );
  config.claude.dir = absolute(config.claude.dir, 'claude.dir', file, environment);
  config.coppicer.home = absolute(
    config.coppicer.home,
    'coppicer.home',
    file,
    environment,
    sources['coppicer.home'] === 'environment' ? 'COPPICER_HOME' : undefined,
  );
  if (config.preflight.path !== '') {
    config.preflight.path = absolute(config.preflight.path, 'preflight.path', file, environment);
  }
  config.neglect.projects = neglectProjects(config.neglect.projects, file, environment);
  checkCoppicerHome(config.coppicer.home, config.scan.roots, file, environment);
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

/**
 * Sections that have a new name, by their old one. A file that still uses
 * the old name is refused like any other unknown section, since reading it
 * quietly would keep the old name alive, but its line says what to call it
 * now. Nothing written under it is repeated: it is not read at all.
 */
const RENAMED_SECTIONS: ReadonlyMap<string, string> = new Map([['conductor', 'coppicer']]);

function describe(issue: z.core.$ZodIssue): string[] {
  const key = issue.path.join('.');
  if (issue.code === 'unrecognized_keys') {
    return issue.keys.map((name) => {
      const renamed = key === '' ? RENAMED_SECTIONS.get(name) : undefined;
      return renamed === undefined
        ? `${[key, name].filter(Boolean).join('.')}: unknown setting`
        : `${name}: the section is now called [${renamed}], with the same settings`;
    });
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

/** The folder as a full path. `variable` names the environment variable it came from, if it did. */
function absolute(
  folder: string,
  setting: string,
  file: string,
  environment: ConfigEnvironment,
  variable?: string,
): string {
  const expanded = expandHome(folder, environment);
  if (!pathsFor(environment.platform).isAbsolute(expanded)) {
    throw new ConfigError(
      variable === undefined
        ? `${file}: ${setting}: "${folder}" must be an absolute path or start with ~`
        : `${variable} must be an absolute path or start with ~, not "${folder}".`,
    );
  }
  return expanded;
}

/**
 * The `neglect.projects` entries with each `local:` folder written the way the
 * scanner writes a clone's path, so an entry and its clone are the same text:
 * `~` expanded, the system's own separators, no separator at the end. One
 * project listed twice is an error, since only one of its days could count.
 */
function neglectProjects(
  entries: readonly string[],
  file: string,
  environment: ConfigEnvironment,
): string[] {
  const seen = new Set<string>();
  return entries.map((text) => {
    // The schema has already written every entry as `project=days`.
    const at = text.lastIndexOf('=');
    let project = text.slice(0, at);
    const days = text.slice(at + 1);
    if (project.startsWith('local:')) {
      const folder = absolute(
        project.slice('local:'.length),
        'neglect.projects',
        file,
        environment,
      );
      project = `local:${pathsFor(environment.platform).resolve(folder)}`;
    }
    if (seen.has(project)) {
      throw new ConfigError(`${file}: neglect.projects: "${project}" is listed more than once`);
    }
    seen.add(project);
    return `${project}=${days}`;
  });
}

/**
 * The scanner never looks inside Coppicer's home, so a scan root there would
 * quietly find nothing, and the clones under it would drop off the page.
 * That is a mistake in where one of the two points, so it is said at once.
 */
function checkCoppicerHome(
  home: string,
  roots: readonly string[],
  file: string,
  environment: ConfigEnvironment,
): void {
  const paths = pathsFor(environment.platform);
  for (const root of roots) {
    const relative = paths.relative(home, root);
    const inside =
      relative === '' || (relative.split(paths.sep)[0] !== '..' && !paths.isAbsolute(relative));
    if (inside) {
      throw new ConfigError(
        `${file}: scan.roots: "${root}" is inside Conductor's home "${home}", which is never scanned. Set coppicer.home, or COPPICER_HOME, to Conductor's own folder.`,
      );
    }
  }
}

function firstLine(text: string): string {
  return text.split('\n', 1)[0] ?? text;
}
