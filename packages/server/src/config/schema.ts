import { DEFAULT_PORT, type Config } from '@repo-pulse/shared';
import { z } from 'zod';

const port = z.number().int().min(1024).max(65535);
const seconds = (min: number) => z.number().int().min(min).max(86_400);
const ownerOrRepo = z.string().regex(/^[\w.-]+(\/[\w.-]+)?$/, 'expected "owner" or "owner/name"');
const repo = z.string().regex(/^[\w.-]+\/[\w.-]+$/, 'expected "owner/name"');
const timeOfDay = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'expected a time of day such as "08:00"');
const days = z.number().int().min(0).max(365);

/** The names of this machine. Conductor is read nowhere else, so its read token never leaves it. */
export const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(['127.0.0.1', 'localhost', '[::1]']);

/**
 * Conductor's address as an origin, such as `http://127.0.0.1:3000`, or null
 * when the text is not one: http or https, a host that is this machine, the
 * port written out, and nothing else. No user, no path, no query: the read
 * token is sent to this address, so it has to say plainly where that is.
 * The port stays written in what it returns, even the scheme's own, so the
 * result reads back as itself.
 */
export function loopbackOrigin(text: string): string | null {
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  // `URL` drops a port that is the scheme's default, so whether one was written is read from the text.
  const authority = /^\s*https?:\/\/([^/?#\\]*)/i.exec(text)?.[1] ?? '';
  const written = /:(\d+)$/.exec(authority)?.[1];
  const port = written === undefined ? 0 : Number(written);
  const plain =
    (url.protocol === 'http:' || url.protocol === 'https:') &&
    LOOPBACK_HOSTS.has(url.hostname) &&
    port >= 1 &&
    port <= 65535 &&
    (url.port === '' || Number(url.port) === port) &&
    url.username === '' &&
    url.password === '' &&
    url.pathname === '/' &&
    !/[?#]/.test(text);
  return plain ? `${url.protocol}//${url.hostname}:${port}` : null;
}

/** One `neglect.projects` entry: how many quiet days, for which project. */
export interface NeglectEntry {
  /** A GitHub repository as `owner/name` in lower case, or a local clone as `local:<folder>`. */
  project: string;
  days: number;
}

/**
 * Reads one `neglect.projects` entry, `owner/name=days` or
 * `local:<folder>=days`, or null when it is neither. It splits on the last
 * `=`, because a folder may hold one. A GitHub name is lower-cased, as
 * repositories are everywhere else; a folder is kept as it is written.
 */
export function neglectEntry(text: string): NeglectEntry | null {
  const at = text.lastIndexOf('=');
  if (at < 0) return null;
  const project = text.slice(0, at).trim();
  const count = text.slice(at + 1).trim();
  if (!/^\d{1,3}$/.test(count) || Number(count) > 365) return null;
  if (project.startsWith('local:')) {
    return project.length > 'local:'.length ? { project, days: Number(count) } : null;
  }
  return /^[\w.-]+\/[\w.-]+$/.test(project)
    ? { project: project.toLowerCase(), days: Number(count) }
    : null;
}

/** Conductor's address, as its origin. The text is not repeated in an error: it could hold a password. */
const conductorUrl = z
  .string()
  .refine((text) => text === '' || loopbackOrigin(text) !== null, {
    error:
      'expected Conductor\'s address on this machine with its port, such as "http://127.0.0.1:3000", or "" for off',
  })
  .transform((text) => loopbackOrigin(text) ?? '');

/** A `neglect.projects` entry, written the same way whatever spacing or case it came with. */
const neglectProject = z.string().transform((text, context) => {
  const entry = neglectEntry(text);
  if (entry === null) {
    context.addIssue({
      code: 'custom',
      message: `"${text}" should be "owner/name=days" or "local:<folder>=days", with days from 0 to 365`,
    });
    return z.NEVER;
  }
  return `${entry.project}=${entry.days}`;
});

/**
 * The shape of `config.toml`. Every setting is optional, and a setting that is
 * not listed here is an error, so a typing mistake is never silently ignored.
 * The lower bounds on the sync intervals keep a bad value from hammering GitHub.
 */
export const fileSchema = z.strictObject({
  port: port.optional(),
  scan: z
    .strictObject({
      roots: z.array(z.string().min(1)).optional(),
      max_depth: z.number().int().min(1).max(8).optional(),
    })
    .optional(),
  github: z
    .strictObject({
      include: z.array(ownerOrRepo).optional(),
      hide: z.array(repo).optional(),
      show_archived: z.boolean().optional(),
    })
    .optional(),
  sync: z
    .strictObject({
      local_seconds: seconds(5).optional(),
      needs_seconds: seconds(30).optional(),
      activity_seconds: seconds(60).optional(),
      stats_seconds: seconds(300).optional(),
    })
    .optional(),
  notifications: z
    .strictObject({
      desktop: z.boolean().optional(),
      review_requests: z.boolean().optional(),
      failing_ci: z.boolean().optional(),
      comments: z.boolean().optional(),
    })
    .optional(),
  claude: z
    .strictObject({
      enabled: z.boolean().optional(),
      dir: z.string().min(1).optional(),
      titles: z.boolean().optional(),
    })
    .optional(),
  preflight: z
    .strictObject({
      enabled: z.boolean().optional(),
      path: z.string().optional(),
    })
    .optional(),
  // There is no setting for the bot's token or for the chat, on purpose: a file is no place for them.
  telegram: z
    .strictObject({
      enabled: z.boolean().optional(),
      digest: z.boolean().optional(),
      digest_time: timeOfDay.optional(),
      alert_secrets: z.boolean().optional(),
      alert_failing_ci: z.boolean().optional(),
      alert_agents: z.boolean().optional(),
      weekly_review: z.boolean().optional(),
      weekly_time: timeOfDay.optional(),
      name_private: z.boolean().optional(),
    })
    .optional(),
  // No setting for Conductor's read token either: it comes from the environment or the credential store.
  conductor: z
    .strictObject({
      url: conductorUrl.optional(),
      home: z.string().min(1).max(4096).optional(),
    })
    .optional(),
  neglect: z
    .strictObject({
      quiet_days: days.optional(),
      projects: z.array(neglectProject).max(1000, 'expected at most 1000 projects').optional(),
    })
    .optional(),
});
export type ConfigFile = z.infer<typeof fileSchema>;

/** The port, when it comes from the environment as text. */
export const portFromText = z.coerce.number().pipe(port);

/** Folders that commonly hold a developer's clones. The ones that do not exist are skipped when scanning. */
export const DEFAULT_ROOTS = [
  '~/projects',
  '~/code',
  '~/src',
  '~/dev',
  '~/repos',
  '~/source/repos',
];

/** The configuration when nothing is set anywhere. */
export function defaultConfig(): Config {
  return {
    port: DEFAULT_PORT,
    scan: { roots: [...DEFAULT_ROOTS], maxDepth: 4 },
    github: { include: [], hide: [], showArchived: false },
    sync: { local: 30, needs: 60, activity: 300, stats: 3600 },
    notifications: { desktop: false, reviewRequests: true, failingCi: true, comments: true },
    claude: { enabled: true, dir: '~/.claude', titles: false },
    preflight: { enabled: true, path: '' },
    telegram: {
      enabled: false,
      digest: true,
      digestTime: '08:00',
      alertSecrets: false,
      alertFailingCi: false,
      alertAgents: false,
      weeklyReview: false,
      weeklyTime: '18:00',
      namePrivate: false,
    },
    conductor: { url: '', home: '~/.conductor' },
    neglect: { quietDays: 21, projects: [] },
  };
}

/** Every setting by its name in the file, with how to read and write it in the configuration. */
export const SETTINGS: Record<string, (config: Config, value?: unknown) => void> = {
  port: (c, v) => void (c.port = v as number),
  'scan.roots': (c, v) => void (c.scan.roots = v as string[]),
  'scan.max_depth': (c, v) => void (c.scan.maxDepth = v as number),
  'github.include': (c, v) => void (c.github.include = v as string[]),
  'github.hide': (c, v) => void (c.github.hide = v as string[]),
  'github.show_archived': (c, v) => void (c.github.showArchived = v as boolean),
  'sync.local_seconds': (c, v) => void (c.sync.local = v as number),
  'sync.needs_seconds': (c, v) => void (c.sync.needs = v as number),
  'sync.activity_seconds': (c, v) => void (c.sync.activity = v as number),
  'sync.stats_seconds': (c, v) => void (c.sync.stats = v as number),
  'notifications.desktop': (c, v) => void (c.notifications.desktop = v as boolean),
  'notifications.review_requests': (c, v) => void (c.notifications.reviewRequests = v as boolean),
  'notifications.failing_ci': (c, v) => void (c.notifications.failingCi = v as boolean),
  'notifications.comments': (c, v) => void (c.notifications.comments = v as boolean),
  'claude.enabled': (c, v) => void (c.claude.enabled = v as boolean),
  'claude.dir': (c, v) => void (c.claude.dir = v as string),
  'claude.titles': (c, v) => void (c.claude.titles = v as boolean),
  'preflight.enabled': (c, v) => void (c.preflight.enabled = v as boolean),
  'preflight.path': (c, v) => void (c.preflight.path = v as string),
  'telegram.enabled': (c, v) => void (c.telegram.enabled = v as boolean),
  'telegram.digest': (c, v) => void (c.telegram.digest = v as boolean),
  'telegram.digest_time': (c, v) => void (c.telegram.digestTime = v as string),
  'telegram.alert_secrets': (c, v) => void (c.telegram.alertSecrets = v as boolean),
  'telegram.alert_failing_ci': (c, v) => void (c.telegram.alertFailingCi = v as boolean),
  'telegram.alert_agents': (c, v) => void (c.telegram.alertAgents = v as boolean),
  'telegram.weekly_review': (c, v) => void (c.telegram.weeklyReview = v as boolean),
  'telegram.weekly_time': (c, v) => void (c.telegram.weeklyTime = v as string),
  'telegram.name_private': (c, v) => void (c.telegram.namePrivate = v as boolean),
  'conductor.url': (c, v) => void (c.conductor.url = v as string),
  'conductor.home': (c, v) => void (c.conductor.home = v as string),
  'neglect.quiet_days': (c, v) => void (c.neglect.quietDays = v as number),
  'neglect.projects': (c, v) => void (c.neglect.projects = v as string[]),
};
