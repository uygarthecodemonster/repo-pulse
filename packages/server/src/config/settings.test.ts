import { describe, expect, it } from 'vitest';
import { defaultConfig, SETTINGS } from './schema.js';
import { listSettings } from './settings.js';

describe('listSettings', () => {
  it('lists every setting of the file, in the file’s order', () => {
    expect(listSettings(defaultConfig()).map((setting) => setting.key)).toEqual(
      Object.keys(SETTINGS),
    );
  });

  it('reads back exactly what each setting writes', () => {
    // Every setting is written with a value of its own, then read: a setting read from the wrong place shows.
    const samples: Record<string, unknown> = {
      port: 5151,
      'scan.roots': ['/home/rowan/code'],
      'scan.max_depth': 7,
      'github.include': ['fernhill-labs'],
      'github.hide': ['rowan-vale/dotfiles'],
      'github.show_archived': true,
      'sync.local_seconds': 11,
      'sync.needs_seconds': 22,
      'sync.activity_seconds': 33,
      'sync.stats_seconds': 44,
      'notifications.desktop': true,
      'notifications.review_requests': false,
      'notifications.failing_ci': false,
      'notifications.comments': false,
      'claude.enabled': false,
      'claude.dir': '/home/rowan/.claude-work',
      'claude.titles': true,
      'preflight.enabled': false,
      'preflight.path': '/opt/preflight/bin/preflight',
      'telegram.enabled': true,
      'telegram.digest': false,
      'telegram.digest_time': '07:15',
      'telegram.alert_secrets': true,
      'telegram.alert_failing_ci': true,
      'telegram.alert_agents': true,
      'telegram.weekly_review': true,
      'telegram.weekly_time': '19:45',
      'telegram.name_private': true,
      'conductor.url': 'http://127.0.0.1:3100',
      'conductor.home': '/home/rowan/.conductor-work',
      'neglect.quiet_days': 28,
      'neglect.projects': ['tidewater/harbor-api=14'],
    };
    expect(Object.keys(samples)).toEqual(Object.keys(SETTINGS));
    const config = defaultConfig();
    for (const [key, set] of Object.entries(SETTINGS)) set(config, samples[key]);
    expect(
      Object.fromEntries(listSettings(config).map((setting) => [setting.key, setting.value])),
    ).toEqual(samples);
  });

  it('says where each value came from, and takes the default for one nobody set', () => {
    const settings = listSettings(defaultConfig(), { port: 'environment', 'scan.roots': 'file' });
    const source = (key: string) => settings.find((setting) => setting.key === key)?.source;
    expect(source('port')).toBe('environment');
    expect(source('scan.roots')).toBe('file');
    expect(source('sync.local_seconds')).toBe('default');
  });
});
