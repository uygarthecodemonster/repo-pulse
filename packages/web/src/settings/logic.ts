import type {
  ConfigSource,
  Setting,
  SettingValue,
  TelegramState,
  TokenFrom,
} from '@repo-pulse/shared';
import type { GlyphKind } from '../ui/glyph';

/** What each setting does, by its name in the configuration file. */
const ABOUT: Record<string, string> = {
  port: 'The local port the dashboard is served on',
  'scan.roots': 'Folders searched for clones',
  'scan.max_depth': 'How many folders deep to look below each of them',
  'github.include': 'Extra organisations and repositories to include',
  'github.hide': 'Repositories to leave out',
  'github.show_archived': 'Show archived repositories',
  'sync.local_seconds': 'How often the clones on this machine are read',
  'sync.needs_seconds': 'How often pull requests, issues and CI are read',
  'sync.activity_seconds': 'How often the activity feed is read',
  'sync.stats_seconds': 'How often the year of commits is read',
  'notifications.desktop': 'Desktop notifications',
  'notifications.review_requests': 'Notify about a new review request',
  'notifications.failing_ci': 'Notify when CI fails on a branch of yours',
  'notifications.comments': 'Notify about a new comment on a pull request of yours',
  'claude.enabled': 'Read agent sessions from Claude Code on this machine',
  'claude.dir': 'The folder where Claude Code keeps its sessions',
  'claude.titles': 'Show the titles of sessions',
  'preflight.enabled': 'Check uncommitted work with git-preflight',
  'preflight.path': 'The preflight program to run, when it is not on the PATH',
  'telegram.enabled': 'Send messages to your own Telegram bot',
  'telegram.digest': 'Send a digest every morning',
  'telegram.digest_time': 'When the morning digest is sent',
  'telegram.alert_secrets': 'Send at once when a secret is found in uncommitted work',
  'telegram.alert_failing_ci': 'Send at once when CI fails on a branch of yours',
  'telegram.alert_agents': 'Send at once when an agent waits for you',
  'telegram.weekly_review': 'Send the weekly review on Sunday',
  'telegram.weekly_time': 'When on Sunday the weekly review is sent',
  'telegram.name_private': 'Name private repositories in messages',
  'conductor.url': "Conductor's address on this machine, where its status is read",
  'conductor.home': "Conductor's folder, never scanned for clones",
  'neglect.quiet_days': 'When a project you work on is raised as gone quiet',
  'neglect.projects': 'Projects with a time of their own, in days',
};

const SECTION: Record<string, string> = {
  port: 'Server',
  scan: 'Clones on this machine',
  github: 'GitHub',
  sync: 'Sync',
  notifications: 'Notifications',
  claude: 'Claude Code',
  preflight: 'preflight',
  telegram: 'Telegram',
  conductor: 'Conductor',
  neglect: 'Neglect',
};

export interface SettingSection {
  name: string;
  settings: (Setting & { about: string })[];
}

/** The settings in the sections of the configuration file, in the file's order. */
export function sectionsOf(settings: readonly Setting[]): SettingSection[] {
  const sections: SettingSection[] = [];
  for (const setting of settings) {
    const name = SECTION[setting.key.split('.')[0] ?? ''] ?? 'Other';
    let section = sections.find((entry) => entry.name === name);
    if (section === undefined) {
      section = { name, settings: [] };
      sections.push(section);
    }
    section.settings.push({ ...setting, about: ABOUT[setting.key] ?? '' });
  }
  return sections;
}

/** How often, from a number of seconds: "Every 30 seconds", "Every 5 minutes", "Every hour". */
export function every(seconds: number): string {
  const [count, unit] =
    seconds % 3600 === 0
      ? [seconds / 3600, 'hour']
      : seconds % 60 === 0
        ? [seconds / 60, 'minute']
        : [seconds, 'second'];
  return count === 1 ? `Every ${unit}` : `Every ${count} ${unit}s`;
}

/** After how many days, where 0 means never: "After 21 days", "After 1 day", "Off". */
export function after(days: number): string {
  if (days === 0) return 'Off';
  return days === 1 ? 'After 1 day' : `After ${days} days`;
}

/** A setting's value in words. A list is returned as a list, to be set one entry per line. */
export function valueWords(key: string, value: SettingValue): string | string[] {
  if (Array.isArray(value)) return value.length === 0 ? 'None' : value;
  if (typeof value === 'boolean') return value ? 'On' : 'Off';
  if (typeof value === 'number' && key.endsWith('_seconds')) return every(value);
  if (typeof value === 'number' && key.endsWith('_days')) return after(value);
  if (key === 'conductor.url' && value === '') return 'Off';
  return String(value);
}

export const SOURCE_WORDS: Record<ConfigSource, string> = {
  default: 'Default',
  file: 'Configuration file',
  environment: 'Environment',
};

/** Where the GitHub token was found, in words. The token itself is never on the page. */
export const TOKEN_WORDS: Record<TokenFrom, { glyph: GlyphKind; text: string; detail: string }> = {
  gh: {
    glyph: 'ok',
    text: 'From the GitHub CLI',
    detail: 'Read with "gh auth token" each time repo-pulse starts. It is kept in memory only.',
  },
  environment: {
    glyph: 'ok',
    text: 'From the GITHUB_TOKEN variable',
    detail: 'Read from the environment each time repo-pulse starts. It is kept in memory only.',
  },
  none: {
    glyph: 'warn',
    text: 'Not found',
    detail:
      'Sign in with "gh auth login", or set GITHUB_TOKEN. Until then only the clones on this machine are read.',
  },
  demo: {
    glyph: 'none',
    text: 'Not used',
    detail:
      'This is the demo: every repository on these pages is invented, and nothing is read from GitHub.',
  },
};

/** The command that tries the chat and says exactly what is wrong. */
export const TELEGRAM_TEST = 'repo-pulse telegram test';

/** How Telegram stands, in words. `tryIt` offers the command that says more. */
export const TELEGRAM_WORDS: Record<
  TelegramState,
  { glyph: GlyphKind; text: string; detail: string; tryIt: boolean }
> = {
  off: {
    glyph: 'none',
    text: 'Off',
    detail:
      'Nothing is sent. For a digest on your phone every morning, see docs/telegram.md and set enabled = true under [telegram].',
    tryIt: false,
  },
  waiting: {
    glyph: 'wait',
    text: 'Starting',
    detail: 'Looking for the bot token and the chat.',
    tryIt: false,
  },
  ready: {
    glyph: 'ok',
    text: 'On',
    detail: 'It only sends: the bot reads nothing that is written to it.',
    tryIt: false,
  },
  'no-credentials': {
    glyph: 'warn',
    text: 'Token or chat not found',
    detail:
      'Set REPO_PULSE_TELEGRAM_TOKEN and REPO_PULSE_TELEGRAM_CHAT, or put both into the credential store of this system. They are looked for again every 10 minutes.',
    tryIt: true,
  },
  rejected: {
    glyph: 'warn',
    text: 'Not accepted by Telegram',
    detail:
      'The bot token or the number of the chat is wrong, or you have not written to the bot yet. Nothing is sent until that is put right.',
    tryIt: true,
  },
  unreachable: {
    glyph: 'warn',
    text: 'Telegram was not reached',
    detail: 'The last message did not get through. It is tried again every minute.',
    tryIt: false,
  },
};
