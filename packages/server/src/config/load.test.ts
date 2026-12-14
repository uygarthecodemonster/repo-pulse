import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig, systemEnvironment } from './load.js';
import { loopbackOrigin } from './schema.js';
import { configFilePath, expandHome, type ConfigEnvironment } from './paths.js';

function linux(file: string | null = null, env: Record<string, string> = {}): ConfigEnvironment {
  return { env, platform: 'linux', homeDir: '/home/sam', readFile: () => file };
}

function windows(file: string | null = null, env: Record<string, string> = {}): ConfigEnvironment {
  return {
    env: { APPDATA: 'C:\\Users\\sam\\AppData\\Roaming', ...env },
    platform: 'win32',
    homeDir: 'C:\\Users\\sam',
    readFile: () => file,
  };
}

describe('configFilePath', () => {
  it('uses ~/.config on Linux and macOS', () => {
    expect(configFilePath(linux())).toBe('/home/sam/.config/repo-pulse/config.toml');
    expect(configFilePath({ ...linux(), platform: 'darwin' })).toBe(
      '/home/sam/.config/repo-pulse/config.toml',
    );
  });

  it('honours XDG_CONFIG_HOME', () => {
    expect(configFilePath(linux(null, { XDG_CONFIG_HOME: '/etc/xdg' }))).toBe(
      '/etc/xdg/repo-pulse/config.toml',
    );
  });

  it('uses %APPDATA% on Windows', () => {
    expect(configFilePath(windows())).toBe(
      'C:\\Users\\sam\\AppData\\Roaming\\repo-pulse\\config.toml',
    );
  });

  it('falls back to the roaming folder when %APPDATA% is not set', () => {
    expect(configFilePath({ ...windows(), env: {} })).toBe(
      'C:\\Users\\sam\\AppData\\Roaming\\repo-pulse\\config.toml',
    );
  });

  it('lets REPO_PULSE_CONFIG override the location', () => {
    expect(configFilePath(linux(null, { REPO_PULSE_CONFIG: '/tmp/rp.toml' }))).toBe('/tmp/rp.toml');
  });
});

describe('expandHome', () => {
  it('expands ~ on its own and as a prefix', () => {
    expect(expandHome('~', linux())).toBe('/home/sam');
    expect(expandHome('~/code', linux())).toBe('/home/sam/code');
    expect(expandHome('~\\code', windows())).toBe('C:\\Users\\sam\\code');
    expect(expandHome('~/source/repos', windows())).toBe('C:\\Users\\sam\\source\\repos');
  });

  it('leaves other paths alone, apart from normalising them', () => {
    expect(expandHome('/srv/git/', linux())).toBe('/srv/git/');
    expect(expandHome('D:/work', windows())).toBe('D:\\work');
    expect(expandHome('~other/code', linux())).toBe('~other/code');
  });
});

describe('the Telegram token', () => {
  it('is no setting: a file that holds one is refused, and the refusal does not repeat it', () => {
    const load = () =>
      loadConfig(linux('[telegram]\nenabled = true\ntoken = "123456:made-up-value"\nchat = "42"'));
    expect(load).toThrow('telegram.token: unknown setting');
    expect(load).toThrow('telegram.chat: unknown setting');
    let message = '';
    try {
      load();
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).not.toContain('made-up-value');
  });
});

describe('the Coppicer token', () => {
  it('is no setting either, and the refusal does not repeat it', () => {
    const load = () =>
      loadConfig(linux('[coppicer]\nurl = "http://127.0.0.1:3000"\ntoken = "made-up-read-token"'));
    expect(load).toThrow('coppicer.token: unknown setting');
    let message = '';
    try {
      load();
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).not.toContain('made-up-read-token');
  });
});

describe('the [conductor] section, as the settings were called before Coppicer', () => {
  const refusal = (text: string) => {
    try {
      loadConfig(linux(text));
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError);
      return (error as Error).message;
    }
    throw new Error('the file was read');
  };

  it('is refused with one line that says what it is called now', () => {
    const message = refusal(
      '[conductor]\nurl = "http://127.0.0.1:3000"\nhome = "~/made-up-home"\ntoken = "made-up-read-token"',
    );
    expect(message).toBe(
      '/home/sam/.config/repo-pulse/config.toml has a setting to fix:\n' +
        '  conductor: the section is now called [coppicer], with the same settings',
    );
  });

  it('is named among the other mistakes, and never repeats what it holds', () => {
    // An address with a made-up password in it, put together so no check takes it for a real one.
    const address = ['http://someone', 'made-up-password@127.0.0.1:3000'].join(':');
    const message = refusal(`port = 1\n[conductor]\nurl = "${address}"`);
    expect(message.split('\n').slice(1)).toEqual([
      '  port: too small: expected number to be >=1024',
      '  conductor: the section is now called [coppicer], with the same settings',
    ]);
    expect(message).not.toContain('made-up-password');
  });

  it('is told apart from a setting of that name inside another section', () => {
    expect(refusal('[telegram]\nconductor = true')).toContain(
      'telegram.conductor: unknown setting',
    );
  });
});

describe("Coppicer's address", () => {
  const url = (text: string) =>
    loadConfig(linux(`[coppicer]\nurl = "${text}"`)).config.coppicer.url;

  it('is kept as its origin, on this machine and with its port', () => {
    expect(url('http://127.0.0.1:3000')).toBe('http://127.0.0.1:3000');
    expect(url('http://127.0.0.1:3000/')).toBe('http://127.0.0.1:3000');
    expect(url('http://LOCALHOST:4100')).toBe('http://localhost:4100');
    expect(url('https://[::1]:8443')).toBe('https://[::1]:8443');
    // Written out, the scheme's own port is a port the user chose, and it stays written.
    expect(url('http://127.0.0.1:80')).toBe('http://127.0.0.1:80');
    expect(url('https://localhost:443/')).toBe('https://localhost:443');
    expect(url('')).toBe('');
  });

  it('is refused anywhere else, or with more than an origin, and the refusal does not repeat it', () => {
    for (const bad of [
      'http://127.0.0.1',
      'http://localhost',
      'http://[::1]',
      'http://127.0.0.1:0',
      'http://127.0.0.1:65536',
      'http://192.168.1.20:3000',
      'http://coppicer.example:3000',
      'http://127.0.0.1.example:3000',
      'ftp://127.0.0.1:3000',
      'http://someone:made-up-password@127.0.0.1:3000',
      'http://127.0.0.1:3000/api',
      'http://127.0.0.1:3000/?a=1',
      'http://127.0.0.1:3000/#top',
      'http:127.0.0.1:3000',
      '127.0.0.1:3000',
      'not an address',
    ]) {
      let message = '';
      try {
        url(bad);
      } catch (error) {
        expect(error).toBeInstanceOf(ConfigError);
        message = (error as Error).message;
      }
      expect(message, bad).toContain(
        "coppicer.url: expected Conductor's address on this machine with its port",
      );
      expect(message).not.toContain('made-up-password');
    }
  });

  it('reads an origin from the text alone', () => {
    expect(loopbackOrigin('http://localhost:3000')).toBe('http://localhost:3000');
    expect(loopbackOrigin('http://localhost:3000?')).toBeNull();
    expect(loopbackOrigin('')).toBeNull();
  });

  it('reads what it returns back as itself', () => {
    for (const text of [
      'http://127.0.0.1:3000/',
      'http://LOCALHOST:4100',
      'https://[::1]:8443',
      'http://127.0.0.1:80',
      'https://localhost:443',
      'http://127.0.0.1:080',
    ]) {
      const origin = loopbackOrigin(text);
      expect(origin, text).not.toBeNull();
      expect(loopbackOrigin(origin ?? ''), text).toBe(origin);
    }
  });
});

describe("Coppicer's home", () => {
  it('follows COPPICER_HOME, unless the file says where', () => {
    const moved = loadConfig(linux(null, { COPPICER_HOME: '/srv/coppicer' }));
    expect(moved.config.coppicer.home).toBe('/srv/coppicer');
    expect(moved.sources['coppicer.home']).toBe('environment');

    const set = loadConfig(
      linux('[coppicer]\nhome = "~/crew"', { COPPICER_HOME: '/srv/coppicer' }),
    );
    expect(set.config.coppicer.home).toBe('/home/sam/crew');
    expect(set.sources['coppicer.home']).toBe('file');

    expect(loadConfig(linux(null, { COPPICER_HOME: '' })).config.coppicer.home).toBe(
      '/home/sam/.coppicer',
    );
    expect(loadConfig(windows()).config.coppicer.home).toBe('C:\\Users\\sam\\.coppicer');
    expect(() => loadConfig(linux('[coppicer]\nhome = "coppicer"'))).toThrow(
      'coppicer.home: "coppicer" must be an absolute path or start with ~',
    );
  });

  it('no longer reads CONDUCTOR_HOME, the name Coppicer had as Conductor', () => {
    const old = loadConfig(linux(null, { CONDUCTOR_HOME: '/srv/conductor' }));
    expect(old.config.coppicer.home).toBe('/home/sam/.coppicer');
    expect(old.sources['coppicer.home']).toBe('default');
    expect(() => loadConfig(linux(null, { CONDUCTOR_HOME: 'conductor' }))).not.toThrow();
  });

  it('blames COPPICER_HOME, not the file, for a folder it cannot use', () => {
    expect(() => loadConfig(linux(null, { COPPICER_HOME: 'coppicer' }))).toThrow(
      'COPPICER_HOME must be an absolute path or start with ~, not "coppicer".',
    );
  });

  it('may not hold a scan root, since nothing in it is scanned', () => {
    for (const env of [
      linux(null, { COPPICER_HOME: '/home/sam/projects' }),
      linux(null, { COPPICER_HOME: '~' }),
      linux('[scan]\nroots = ["~/.coppicer/worktrees"]'),
      windows('[scan]\nroots = ["c:/users/SAM/.coppicer"]'),
    ]) {
      expect(() => loadConfig(env)).toThrow("is inside Conductor's home");
    }
    // Coppicer's home inside a scan root is how it usually is.
    expect(loadConfig(linux('[scan]\nroots = ["~"]')).config.scan.roots).toEqual(['/home/sam']);
    expect(() => loadConfig(windows('[scan]\nroots = ["D:\\\\.coppicer"]'))).not.toThrow();
  });
});

describe('neglect', () => {
  const projects = (...entries: string[]) =>
    loadConfig(linux(`[neglect]\nprojects = ${JSON.stringify(entries)}`)).config.neglect.projects;

  it('reads each project with its own days, split on the last "="', () => {
    expect(
      projects(
        'Rowan-Vale/Atlas-CLI=14',
        ' fernhill-labs/tinycron = 0 ',
        'local:/home/rowan/Sketches=365',
      ),
    ).toEqual([
      'rowan-vale/atlas-cli=14',
      'fernhill-labs/tinycron=0',
      'local:/home/rowan/Sketches=365',
    ]);
    const onWindows = (...entries: string[]) =>
      loadConfig(windows(`[neglect]\nprojects = ${JSON.stringify(entries)}`)).config.neglect
        .projects;
    expect(onWindows('local:C:\\a=b\\c=10')).toEqual(['local:C:\\a=b\\c=10']);
  });

  it('writes a local folder the way the scanner writes a clone', () => {
    expect(projects('local:~/sketches=0', 'local:/srv/git/notes/=3')).toEqual([
      'local:/home/sam/sketches=0',
      'local:/srv/git/notes=3',
    ]);
    const onWindows = (...entries: string[]) =>
      loadConfig(windows(`[neglect]\nprojects = ${JSON.stringify(entries)}`)).config.neglect
        .projects;
    expect(onWindows('local:C:/work/atlas-cli/=3', 'local:~/sketches=0')).toEqual([
      'local:C:\\work\\atlas-cli=3',
      'local:C:\\Users\\sam\\sketches=0',
    ]);
    expect(() => projects('local:sketches=0')).toThrow(
      'neglect.projects: "sketches" must be an absolute path or start with ~',
    );
  });

  it('takes each project once', () => {
    expect(() => projects('Tidewater/Harbor-API=14', 'tidewater/harbor-api=7')).toThrow(
      'neglect.projects: "tidewater/harbor-api" is listed more than once',
    );
    expect(() => projects('local:~/sketches=0', 'local:/home/sam/sketches/=5')).toThrow(
      'neglect.projects: "local:/home/sam/sketches" is listed more than once',
    );
  });

  it('takes at most 1000 projects', () => {
    const many = Array.from({ length: 1001 }, (_, i) => `tidewater/repo-${i}=7`);
    expect(() => projects(...many)).toThrow('neglect.projects: expected at most 1000 projects');
  });

  it('names an entry it cannot read', () => {
    for (const bad of [
      'rowan-vale/atlas-cli',
      'rowan-vale/atlas-cli=',
      'rowan-vale/atlas-cli=366',
      'rowan-vale/atlas-cli=-1',
      'rowan-vale/atlas-cli=1.5',
      'rowan-vale/atlas-cli=soon',
      'atlas-cli=14',
      'local:=14',
      '=14',
    ]) {
      expect(() => projects('tidewater/harbor-api=7', bad), bad).toThrow(
        `neglect.projects.1: ${JSON.stringify(bad)} should be "owner/name=days" or "local:<folder>=days", with days from 0 to 365`,
      );
    }
  });

  it('takes a number of days from 0 to 365', () => {
    expect(loadConfig(linux('[neglect]\nquiet_days = 0')).config.neglect.quietDays).toBe(0);
    expect(() => loadConfig(linux('[neglect]\nquiet_days = 400'))).toThrow(
      'neglect.quiet_days: too big',
    );
  });
});

describe('loadConfig', () => {
  it('works with no file at all', () => {
    const { config, sources, file } = loadConfig(linux());
    expect(file).toEqual({ path: '/home/sam/.config/repo-pulse/config.toml', found: false });
    expect(config.port).toBe(4242);
    expect(config.scan.roots).toContain('/home/sam/projects');
    expect(config.sync).toEqual({ local: 30, needs: 60, activity: 300, stats: 3600 });
    expect(config.notifications.desktop).toBe(false);
    expect(config.claude).toEqual({ enabled: true, dir: '/home/sam/.claude', titles: false });
    // No path: preflight is looked for on the PATH.
    expect(config.preflight).toEqual({ enabled: true, path: '' });
    // Nothing is sent anywhere, and nothing private would be named, until the user says so.
    expect(config.telegram).toEqual({
      enabled: false,
      digest: true,
      digestTime: '08:00',
      alertSecrets: false,
      alertFailingCi: false,
      alertAgents: false,
      weeklyReview: false,
      weeklyTime: '18:00',
      namePrivate: false,
    });
    // Coppicer is not read until its address is set: that is also where its read token may go.
    expect(config.coppicer).toEqual({ url: '', home: '/home/sam/.coppicer' });
    expect(config.neglect).toEqual({ quietDays: 21, projects: [] });
    expect(new Set(Object.values(sources))).toEqual(new Set(['default']));
  });

  it('treats an empty file like no settings', () => {
    const { config, file } = loadConfig(linux(''));
    expect(file.found).toBe(true);
    expect(config.port).toBe(4242);
  });

  it('applies the file over the defaults and records where each value came from', () => {
    const { config, sources } = loadConfig(
      linux(`
        port = 5000

        [scan]
        roots = ["~/work", "/srv/git"]
        max_depth = 2

        [github]
        include = ["fernhill-labs", "tidewater/harbor-api"]
        hide = ["rowan-vale/old-notes"]
        show_archived = true

        [sync]
        local_seconds = 10
        needs_seconds = 45
        activity_seconds = 120
        stats_seconds = 7200

        [notifications]
        desktop = true
        review_requests = false
        failing_ci = false
        comments = false

        [claude]
        enabled = false
        dir = "~/agents/claude"
        titles = true

        [preflight]
        enabled = false
        path = "~/tools/preflight"

        [telegram]
        enabled = true
        digest = false
        digest_time = "07:30"
        alert_secrets = true
        alert_failing_ci = true
        alert_agents = true
        weekly_review = true
        weekly_time = "20:00"
        name_private = true

        [coppicer]
        url = "http://127.0.0.1:3000"
        home = "~/agents/coppicer"

        [neglect]
        quiet_days = 30
        projects = ["Tidewater/Harbor-API=14", "local:/srv/git/sketches=0"]
      `),
    );
    expect(config).toEqual({
      port: 5000,
      scan: { roots: ['/home/sam/work', '/srv/git'], maxDepth: 2 },
      github: {
        include: ['fernhill-labs', 'tidewater/harbor-api'],
        hide: ['rowan-vale/old-notes'],
        showArchived: true,
      },
      sync: { local: 10, needs: 45, activity: 120, stats: 7200 },
      notifications: { desktop: true, reviewRequests: false, failingCi: false, comments: false },
      claude: { enabled: false, dir: '/home/sam/agents/claude', titles: true },
      preflight: { enabled: false, path: '/home/sam/tools/preflight' },
      telegram: {
        enabled: true,
        digest: false,
        digestTime: '07:30',
        alertSecrets: true,
        alertFailingCi: true,
        alertAgents: true,
        weeklyReview: true,
        weeklyTime: '20:00',
        namePrivate: true,
      },
      coppicer: { url: 'http://127.0.0.1:3000', home: '/home/sam/agents/coppicer' },
      neglect: {
        quietDays: 30,
        projects: ['tidewater/harbor-api=14', 'local:/srv/git/sketches=0'],
      },
    });
    expect(new Set(Object.values(sources))).toEqual(new Set(['file']));
  });

  it('keeps the default for what the file leaves out', () => {
    const { config, sources } = loadConfig(linux('[sync]\nlocal_seconds = 15\n'));
    expect(config.sync).toEqual({ local: 15, needs: 60, activity: 300, stats: 3600 });
    expect(sources['sync.local_seconds']).toBe('file');
    expect(sources['sync.needs_seconds']).toBe('default');
  });

  it('lets REPO_PULSE_PORT override the file', () => {
    const { config, sources } = loadConfig(linux('port = 5000', { REPO_PULSE_PORT: '5001' }));
    expect(config.port).toBe(5001);
    expect(sources['port']).toBe('environment');
  });

  it('ignores an empty REPO_PULSE_PORT', () => {
    expect(loadConfig(linux(null, { REPO_PULSE_PORT: '' })).config.port).toBe(4242);
  });

  it('expands Windows roots with Windows paths', () => {
    const { config } = loadConfig(windows('[scan]\nroots = ["~/code", "D:\\\\work"]'));
    expect(config.scan.roots).toEqual(['C:\\Users\\sam\\code', 'D:\\work']);
  });

  it('names every setting that is wrong, and the file', () => {
    const load = () =>
      loadConfig(
        linux('port = "high"\nfavourite = 1\n[sync]\nlocal_seconds = 1\ncolour = "red"\n'),
      );
    expect(load).toThrow(ConfigError);
    expect(load).toThrow('/home/sam/.config/repo-pulse/config.toml has settings to fix:');
    expect(load).toThrow('port: expected number, received string');
    expect(load).toThrow('sync.local_seconds: too small: expected number to be >=5');
    expect(load).toThrow('sync.colour: unknown setting');
    expect(load).toThrow('favourite: unknown setting');
  });

  it('says "a setting" when only one is wrong', () => {
    expect(() => loadConfig(linux('[github]\nhide = ["no-owner"]'))).toThrow(
      'has a setting to fix:\n  github.hide.0: expected "owner/name"',
    );
  });

  it('reports where TOML stops making sense', () => {
    const load = () => loadConfig(linux('port = 4242\nscan = [\n'));
    expect(load).toThrow(ConfigError);
    expect(load).toThrow(/config\.toml is not valid TOML \(line \d+, column \d+\)/);
  });

  it('rejects a port in the environment that is not a usable port', () => {
    for (const bad of ['80', 'abc', '70000', '4242.5']) {
      expect(() => loadConfig(linux(null, { REPO_PULSE_PORT: bad }))).toThrow(
        `REPO_PULSE_PORT must be a port from 1024 to 65535, not "${bad}".`,
      );
    }
  });

  it('looks for Claude Code where Claude Code itself looks, unless the file says where', () => {
    const moved = loadConfig(linux(null, { CLAUDE_CONFIG_DIR: '/srv/claude' }));
    expect(moved.config.claude.dir).toBe('/srv/claude');
    expect(moved.sources['claude.dir']).toBe('environment');

    const set = loadConfig(
      linux('[claude]\ndir = "/opt/claude"', { CLAUDE_CONFIG_DIR: '/srv/claude' }),
    );
    expect(set.config.claude.dir).toBe('/opt/claude');
    expect(set.sources['claude.dir']).toBe('file');

    expect(loadConfig(linux(null, { CLAUDE_CONFIG_DIR: '' })).config.claude.dir).toBe(
      '/home/sam/.claude',
    );
    expect(() => loadConfig(linux('[telegram]\ndigest_time = "8am"'))).toThrow(
      'telegram.digest_time: expected a time of day such as "08:00"',
    );
    expect(() => loadConfig(linux('[telegram]\nweekly_time = "24:00"'))).toThrow(
      'telegram.weekly_time: expected a time of day such as "08:00"',
    );
    expect(() => loadConfig(linux('[preflight]\npath = "bin/preflight"'))).toThrow(
      'preflight.path: "bin/preflight" must be an absolute path or start with ~',
    );
    expect(() => loadConfig(linux('[claude]\ndir = "claude"'))).toThrow(
      'claude.dir: "claude" must be an absolute path or start with ~',
    );
  });

  it('rejects a scan root that is neither absolute nor under ~', () => {
    expect(() => loadConfig(linux('[scan]\nroots = ["code"]'))).toThrow(
      'scan.roots: "code" must be an absolute path or start with ~',
    );
  });

  it('turns a file that cannot be read into a clear error', () => {
    const environment: ConfigEnvironment = {
      ...linux(),
      readFile: () => {
        throw new Error('EACCES: permission denied');
      },
    };
    expect(() => loadConfig(environment)).toThrow(
      'Could not read /home/sam/.config/repo-pulse/config.toml: EACCES: permission denied',
    );
  });
});

describe('systemEnvironment', () => {
  it('reads real files and reports a missing one as null', () => {
    const environment = systemEnvironment();
    expect(environment.readFile(import.meta.filename)).toContain('systemEnvironment');
    expect(environment.readFile(`${import.meta.filename}.missing`)).toBeNull();
    expect(() => environment.readFile(import.meta.dirname)).toThrow();
  });

  it('loads on this machine when pointed at a file that is not there', () => {
    const environment = systemEnvironment();
    const loaded = loadConfig({
      ...environment,
      env: { REPO_PULSE_CONFIG: `${import.meta.filename}.missing` },
    });
    expect(loaded.file.found).toBe(false);
    expect(loaded.config.port).toBe(4242);
  });
});
