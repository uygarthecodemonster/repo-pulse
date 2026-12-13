import type { Config, EffectiveConfig, Setting, SettingValue } from '@repo-pulse/shared';
import { SETTINGS } from './schema.js';

/** How each setting is read from the configuration, by its name in the file. */
const READ: Record<string, (config: Config) => SettingValue> = {
  port: (c) => c.port,
  'scan.roots': (c) => c.scan.roots,
  'scan.max_depth': (c) => c.scan.maxDepth,
  'github.include': (c) => c.github.include,
  'github.hide': (c) => c.github.hide,
  'github.show_archived': (c) => c.github.showArchived,
  'sync.local_seconds': (c) => c.sync.local,
  'sync.needs_seconds': (c) => c.sync.needs,
  'sync.activity_seconds': (c) => c.sync.activity,
  'sync.stats_seconds': (c) => c.sync.stats,
  'notifications.desktop': (c) => c.notifications.desktop,
  'notifications.review_requests': (c) => c.notifications.reviewRequests,
  'notifications.failing_ci': (c) => c.notifications.failingCi,
  'notifications.comments': (c) => c.notifications.comments,
  'claude.enabled': (c) => c.claude.enabled,
  'claude.dir': (c) => c.claude.dir,
  'claude.titles': (c) => c.claude.titles,
  'preflight.enabled': (c) => c.preflight.enabled,
  'preflight.path': (c) => c.preflight.path,
  'telegram.enabled': (c) => c.telegram.enabled,
  'telegram.digest': (c) => c.telegram.digest,
  'telegram.digest_time': (c) => c.telegram.digestTime,
  'telegram.alert_secrets': (c) => c.telegram.alertSecrets,
  'telegram.alert_failing_ci': (c) => c.telegram.alertFailingCi,
  'telegram.alert_agents': (c) => c.telegram.alertAgents,
  'telegram.weekly_review': (c) => c.telegram.weeklyReview,
  'telegram.weekly_time': (c) => c.telegram.weeklyTime,
  'telegram.name_private': (c) => c.telegram.namePrivate,
  'conductor.url': (c) => c.conductor.url,
  'conductor.home': (c) => c.conductor.home,
  'neglect.quiet_days': (c) => c.neglect.quietDays,
  'neglect.projects': (c) => c.neglect.projects,
};

/**
 * Every setting with its value in effect and where that value came from,
 * in the order of the configuration file. A setting nobody set anywhere
 * comes from its default.
 */
export function listSettings(config: Config, sources: EffectiveConfig['sources'] = {}): Setting[] {
  return Object.keys(SETTINGS).flatMap((key) => {
    const read = READ[key];
    return read === undefined
      ? []
      : [{ key, value: read(config), source: sources[key] ?? 'default' }];
  });
}
