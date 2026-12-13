/** Everything a user can configure. Every value has a default, so no file is needed. */
export interface Config {
  /** The local port the dashboard is served on. */
  port: number;
  scan: {
    /** Folders searched for local clones. Folders that do not exist are skipped. */
    roots: string[];
    /** How many folders deep to look below each root. */
    maxDepth: number;
  };
  github: {
    /** Extra organisations (`name`) or repositories (`owner/name`) to include. */
    include: string[];
    /** Repositories (`owner/name`) to leave out. */
    hide: string[];
    showArchived: boolean;
  };
  /** How often each kind of data is refreshed, in seconds. */
  sync: {
    local: number;
    needs: number;
    activity: number;
    stats: number;
  };
  notifications: {
    /** Desktop notifications are off until the user turns them on. */
    desktop: boolean;
    reviewRequests: boolean;
    failingCi: boolean;
    comments: boolean;
  };
  /** What is read from Claude Code on this machine. */
  claude: {
    /** Whether agent sessions are read at all. */
    enabled: boolean;
    /** Claude Code's own folder, where it keeps its sessions. */
    dir: string;
    /** Session titles are text an agent or the user wrote, so they are shown only when turned on. */
    titles: boolean;
  };
  /** Checking uncommitted work with git-preflight. */
  preflight: {
    /** Whether preflight is run at all. */
    enabled: boolean;
    /** The program to run. Empty means `preflight`, wherever the PATH finds it. */
    path: string;
  };
  /**
   * Messages to the user's own Telegram bot. They only ever go out. The
   * bot's token and the chat are not settings: they come from the
   * environment or from the credential store of the operating system.
   */
  telegram: {
    /** Nothing is sent until the user turns this on. */
    enabled: boolean;
    /** Whether the morning digest is sent. */
    digest: boolean;
    /** When, as `HH:MM` on the clock of this machine. */
    digestTime: string;
    /** Send at once: a secret found in uncommitted work. */
    alertSecrets: boolean;
    /** Send at once: CI failing on a branch or a pull request of the user. */
    alertFailingCi: boolean;
    /** Send at once: an agent that waits for the user. */
    alertAgents: boolean;
    /** Whether the weekly review is sent on Sunday. */
    weeklyReview: boolean;
    /** When on Sunday, as `HH:MM`. */
    weeklyTime: string;
    /** Whether repositories that are not public are named. Off: they are counted, never named. */
    namePrivate: boolean;
  };
  /**
   * Reading Conductor's status on this machine. Its read token is not a
   * setting: it comes from the environment or from the credential store.
   */
  conductor: {
    /**
     * Conductor's address on this machine, origin only, such as
     * `http://127.0.0.1:3000`. Empty: the integration is off. Setting it is
     * also the choice of where the read token may go, so there is no default.
     */
    url: string;
    /** Conductor's home folder, where its worktrees and swarm manifests are. Never scanned for clones. */
    home: string;
  };
  /** When a project the user works on is raised as gone quiet. */
  neglect: {
    /** After how many quiet days a project is raised. 0 turns it off. */
    quietDays: number;
    /** Per project, `owner/name=days` or `local:<folder>=days`, over `quietDays`. 0 means never. */
    projects: string[];
  };
}

/** Where a setting's value came from. */
export type ConfigSource = 'default' | 'file' | 'environment';

/** The configuration in effect, with where each value came from, for the settings page. */
export interface EffectiveConfig {
  config: Config;
  /** Keyed by the setting's name in the file, such as `sync.local_seconds`. */
  sources: Record<string, ConfigSource>;
  file: {
    path: string;
    found: boolean;
  };
}
