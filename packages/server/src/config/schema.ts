import { DEFAULT_PORT, type Config } from '@repo-pulse/shared';
import { z } from 'zod';

const port = z.number().int().min(1024).max(65535);
const seconds = (min: number) => z.number().int().min(min).max(86_400);
const ownerOrRepo = z.string().regex(/^[\w.-]+(\/[\w.-]+)?$/, 'expected "owner" or "owner/name"');
const repo = z.string().regex(/^[\w.-]+\/[\w.-]+$/, 'expected "owner/name"');
const timeOfDay = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'expected a time of day such as "08:00"');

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
};
