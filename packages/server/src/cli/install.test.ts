import { afterEach, describe, expect, it } from 'vitest';
import { LABEL, plist, plistFile } from './autostart/macos.js';
import { unit, unitFile } from './autostart/linux.js';
import { saidBy, xml } from './autostart/autostart.js';
import {
  appWindow,
  hotkeyWords,
  parseHotkey,
  shortcutFile,
  shortcutScript,
} from './autostart/shortcut.js';
import { taskXml } from './autostart/windows.js';
import { fakeIo, freePort, until, type FakeIo, type FakeIoOptions } from './cli.test-support.js';
import { autostartFor } from './install.js';
import { runCli } from './main.js';

const made: FakeIo[] = [];
afterEach(async () => {
  await Promise.all(made.splice(0).map((io) => io.remove()));
});

/** A machine of one system, on a port nothing listens on. Windows and Linux paths differ, so each gets its own. */
async function machine(
  platform: NodeJS.Platform,
  options: FakeIoOptions = {},
): Promise<FakeIo & { port: number }> {
  const port = await freePort();
  const account =
    platform === 'win32'
      ? {
          USERDOMAIN: 'WORKSHOP',
          USERNAME: 'sam',
          LOCALAPPDATA: 'C:\\Users\\sam\\AppData\\Local',
          APPDATA: 'C:\\Users\\sam\\AppData\\Roaming',
          ProgramFiles: 'C:\\Program Files',
          'ProgramFiles(x86)': 'C:\\Program Files (x86)',
        }
      : { PATH: '/usr/local/bin:/usr/bin:/opt/homebrew/bin' };
  const io = fakeIo({
    ...options,
    platform,
    env: { REPO_PULSE_PORT: String(port), ...account, ...options.env },
  });
  // The paths of the system under test, whatever system the test runs on.
  io.environment.homeDir = platform === 'win32' ? 'C:\\Users\\sam' : '/home/sam';
  io.environment.env = Object.fromEntries(
    Object.entries(io.environment.env).filter(
      ([key]) => key !== 'REPO_PULSE_CONFIG' && key !== 'REPO_PULSE_DATA_DIR',
    ),
  );
  io.programs =
    platform === 'win32'
      ? {
          node: 'C:\\Program Files\\nodejs\\node.exe',
          repoPulse: "C:\\Users\\sam\\it's here\\dist\\bin\\repo-pulse.js",
          rp: "C:\\Users\\sam\\it's here\\dist\\bin\\rp.js",
          hook: '',
        }
      : {
          node: '/usr/local/bin/node',
          repoPulse: '/home/sam/repo pulse/dist/bin/repo-pulse.js',
          rp: '/home/sam/repo pulse/dist/bin/rp.js',
          hook: '',
        };
  made.push(io);
  return Object.assign(io, { port });
}

const text = (content: string | Uint8Array | undefined) =>
  typeof content === 'string' ? content : Buffer.from(content ?? []).toString('utf16le');

describe('repo-pulse install on Windows', () => {
  it('registers a task for the user who runs it, starts it, and leaves no file behind', async () => {
    let task = '';
    const io = await machine('win32', {
      onRun: (line, machine) => {
        if (line.includes('/Create')) task = text([...machine.written.values()][0]);
      },
    });
    expect(await runCli(['install'], io)).toBe(0);

    const file = 'C:\\Users\\sam\\AppData\\Local\\repo-pulse\\autostart-task.xml';
    expect(io.ran.slice(0, 2)).toEqual([
      `schtasks.exe /Create /TN repo-pulse /XML ${file} /F`,
      'schtasks.exe /Run /TN repo-pulse',
    ]);
    // What Task Scheduler read: UTF-16 with its mark, and this user's task.
    expect(task.charCodeAt(0)).toBe(0xfeff);
    expect(task.slice(1)).toBe(taskXml('WORKSHOP\\sam', io.programs, 'C:\\Windows'));
    expect(io.written.size).toBe(0);
    expect(io.lines).toEqual([
      'repo-pulse now starts when you log in (Task Scheduler, task "repo-pulse").',
      'Started it.',
      'Ctrl+Alt+P now opens the dashboard (Start Menu shortcut "repo-pulse").',
      `The dashboard is at http://127.0.0.1:${io.port}`,
      'To undo this: repo-pulse uninstall',
    ]);
  });

  it('describes a task that runs hidden, as the user, with ordinary rights, at login', () => {
    const task = taskXml(
      'WORKSHOP\\sam & co',
      {
        node: 'C:\\Program Files\\nodejs\\node.exe',
        repoPulse: "C:\\it's\\repo-pulse.js",
        rp: '',
        hook: '',
      },
      'D:\\Windows',
    );
    expect(task).toContain('<?xml version="1.0" encoding="UTF-16"?>');
    expect(task).toContain('<LogonTrigger>');
    expect(task.match(/<UserId>WORKSHOP\\sam &amp; co<\/UserId>/g)).toHaveLength(2);
    expect(task).toContain('<RunLevel>LeastPrivilege</RunLevel>');
    expect(task).toContain('<LogonType>InteractiveToken</LogonType>');
    expect(task).toContain('<ExecutionTimeLimit>PT0S</ExecutionTimeLimit>');
    expect(task).toContain(
      '<Command>D:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe</Command>',
    );
    expect(task).toContain(
      '<Arguments>-NoProfile -NonInteractive -WindowStyle Hidden -Command &quot;&amp; &apos;C:\\Program Files\\nodejs\\node.exe&apos; &apos;C:\\it&apos;&apos;s\\repo-pulse.js&apos; start&quot;</Arguments>',
    );
    expect(task).not.toMatch(/HighestAvailable|Password|GITHUB_TOKEN/);
  });

  it('leaves one that runs already as it is', async () => {
    const io = await machine('win32');
    const done = runCli(['start'], io);
    await until(() => io.lines.length > 0, 'the server to start');
    io.lines.length = 0;

    expect(await runCli(['install', '--no-shortcut'], io)).toBe(0);
    expect(io.ran).toHaveLength(1);
    expect(io.ran[0]).toContain('/Create');
    expect(io.lines).toEqual([
      'repo-pulse now starts when you log in (Task Scheduler, task "repo-pulse").',
      'It is running already, so it was left as it is.',
      `The dashboard is at http://127.0.0.1:${io.port}`,
      'To undo this: repo-pulse uninstall',
    ]);
    io.stop();
    await done;
  });

  it('says what Task Scheduler said when it refuses, and still removes the file', async () => {
    const io = await machine('win32', {
      programs: { '/Create': { code: 1, stderr: 'ERROR: Access is denied.\r\n' } },
    });
    expect(await runCli(['install'], io)).toBe(1);
    expect(io.errors).toEqual(['Task Scheduler did not take the task: ERROR: Access is denied.']);
    expect(io.written.size).toBe(0);
    expect(io.lines).toEqual([]);
  });

  it('is installed even when it cannot be started at once', async () => {
    const io = await machine('win32', { programs: { '/Run': { code: 1, stdout: 'ERROR: busy' } } });
    expect(await runCli(['install'], io)).toBe(0);
    expect(io.lines[1]).toBe(
      'It could not be started just now (ERROR: busy). It will start at your next login, or start it with: repo-pulse start',
    );
  });

  it('does not guess the account', async () => {
    const io = await machine('win32');
    delete (io.environment.env as Record<string, string | undefined>)['USERNAME'];
    expect(await runCli(['install'], io)).toBe(1);
    expect(io.errors[0]).toContain('USERDOMAIN and USERNAME are not set');
    expect(io.ran).toEqual([]);
  });
});

describe('the Start Menu shortcut', () => {
  const lnk =
    'C:\\Users\\sam\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\repo-pulse.lnk';
  const edge = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
  const powershell = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';

  it('opens the dashboard in a window of its own where Edge is, with the default hotkey', async () => {
    const io = await machine('win32');
    io.written.set(edge, '');
    expect(await runCli(['install'], io)).toBe(0);
    expect(io.ran.at(-1)).toBe(
      `${powershell} -NoProfile -NonInteractive -Command ` +
        shortcutScript({
          file: lnk,
          target: edge,
          args: `--app=http://127.0.0.1:${io.port}`,
          hotkey: 'CTRL+ALT+P',
        }),
    );
    expect(io.lines).toContain(
      'Ctrl+Alt+P now opens the dashboard in a window of its own (Start Menu shortcut "repo-pulse").',
    );
  });

  it('writes a script that holds no double quote, whatever the paths hold', () => {
    const script = shortcutScript({
      file: "C:\\Users\\Sam O'Neil\\repo-pulse.lnk",
      target: 'C:\\Program Files\\x.exe',
      args: '--app=http://127.0.0.1:4242',
      hotkey: 'CTRL+ALT+P',
    });
    expect(script).toBe(
      "$s = (New-Object -ComObject WScript.Shell).CreateShortcut('C:\\Users\\Sam O''Neil\\repo-pulse.lnk'); " +
        "$s.TargetPath = 'C:\\Program Files\\x.exe'; " +
        "$s.Arguments = '--app=http://127.0.0.1:4242'; " +
        "$s.Hotkey = 'CTRL+ALT+P'; " +
        "$s.Description = 'repo-pulse: what needs you across your repositories'; " +
        '$s.Save()',
    );
    expect(script).not.toContain('"');
  });

  it('prefers Edge, then Chrome, then whatever opens web addresses', async () => {
    const io = await machine('win32');
    const url = 'http://127.0.0.1:4242';
    expect(appWindow(io, url)).toEqual({
      target: 'C:\\Windows\\explorer.exe',
      args: url,
      own: false,
    });
    const chrome = 'C:\\Users\\sam\\AppData\\Local\\Google\\Chrome\\Application\\chrome.exe';
    io.written.set(chrome, '');
    expect(appWindow(io, url)).toEqual({ target: chrome, args: `--app=${url}`, own: true });
    io.written.set(edge, '');
    expect(appWindow(io, url).target).toBe(edge);
  });

  it('takes another hotkey, and refuses what is not one before changing anything', async () => {
    const io = await machine('win32');
    expect(await runCli(['install', '--hotkey', 'alt+shift+f9'], io)).toBe(0);
    expect(io.ran.at(-1)).toContain("$s.Hotkey = 'ALT+SHIFT+F9'");
    expect(io.lines).toContain(
      'Alt+Shift+F9 now opens the dashboard (Start Menu shortcut "repo-pulse").',
    );

    const refused = await machine('win32');
    expect(await runCli(['install', '--hotkey', 'P'], refused)).toBe(2);
    expect(refused.errors).toEqual([
      '"P" is not a hotkey repo-pulse can set. Use Ctrl or Alt with a letter, a digit or a function key, such as Ctrl+Alt+P.',
    ]);
    expect(refused.ran).toEqual([]);
  });

  it('reads a hotkey as Windows writes it, or not at all', () => {
    expect(parseHotkey('Ctrl+Alt+P')).toBe('CTRL+ALT+P');
    expect(parseHotkey(' alt + ctrl + 7 ')).toBe('CTRL+ALT+7');
    expect(parseHotkey('Ctrl+Shift+F12')).toBe('CTRL+SHIFT+F12');
    for (const bad of [
      'P',
      'Shift+P',
      'Ctrl+Alt',
      'Ctrl+Alt+F13',
      'Ctrl+Win+P',
      'Ctrl+Ctrl+P',
      'Ctrl+Alt+PP',
      '',
    ]) {
      expect(parseHotkey(bad)).toBeNull();
    }
    expect(hotkeyWords('CTRL+SHIFT+F12')).toBe('Ctrl+Shift+F12');
  });

  it('is left out when asked, and is not fatal when it cannot be made', async () => {
    const without = await machine('win32');
    expect(await runCli(['install', '--no-shortcut'], without)).toBe(0);
    expect(without.ran.some((line) => line.includes('powershell'))).toBe(false);

    const failing = await machine('win32', {
      programs: { 'WScript.Shell': { code: 1, stderr: 'Access is denied.' } },
    });
    expect(await runCli(['install'], failing)).toBe(0);
    expect(failing.errors).toEqual(['No Start Menu shortcut was made: Access is denied.']);

    const bare = await machine('win32');
    delete (bare.environment.env as Record<string, string | undefined>)['APPDATA'];
    expect(await runCli(['install'], bare)).toBe(0);
    expect(bare.errors).toEqual(['No Start Menu shortcut was made: APPDATA is not set.']);
    expect(shortcutFile({})).toBeNull();
  });

  it('is not made on other systems', async () => {
    const io = await machine('linux');
    expect(await runCli(['install'], io)).toBe(0);
    expect(io.ran.some((line) => line.includes('powershell'))).toBe(false);
  });

  it('is removed by uninstall', async () => {
    const io = await machine('win32');
    io.written.set(lnk, '');
    expect(await runCli(['uninstall'], io)).toBe(0);
    expect(io.written.has(lnk)).toBe(false);
    expect(io.lines.at(-1)).toBe('Removed the Start Menu shortcut "repo-pulse".');
  });
});

describe('repo-pulse uninstall on Windows', () => {
  it('stops the task and removes it', async () => {
    const io = await machine('win32');
    expect(await runCli(['uninstall'], io)).toBe(0);
    expect(io.ran).toEqual([
      'schtasks.exe /Query /TN repo-pulse',
      'schtasks.exe /End /TN repo-pulse',
      'schtasks.exe /Delete /TN repo-pulse /F',
    ]);
    expect(io.lines).toEqual([
      'repo-pulse no longer starts when you log in (removed the task "repo-pulse").',
    ]);
  });

  it('has nothing to do when nothing was installed', async () => {
    const io = await machine('win32', { programs: { '/Query': { code: 1 } } });
    expect(await runCli(['uninstall'], io)).toBe(0);
    expect(io.ran).toHaveLength(1);
    expect(io.lines).toEqual(['repo-pulse was not set to start when you log in.']);
  });

  it('says so when the task cannot be removed', async () => {
    const io = await machine('win32', { programs: { '/Delete': { code: 1 } } });
    expect(await runCli(['uninstall'], io)).toBe(1);
    expect(io.errors).toEqual(['Task Scheduler did not remove the task: it ended with code 1']);
  });
});

describe('repo-pulse install on macOS', () => {
  const file = '/home/sam/Library/LaunchAgents/local.repo-pulse.plist';

  it('writes a launch agent of the user, and loads it', async () => {
    const io = await machine('darwin', { programs: { 'id -u': { stdout: '501\n' } } });
    expect(await runCli(['install'], io)).toBe(0);
    expect(plistFile('/home/sam')).toBe(file);
    expect(io.written.get(file)).toBe(
      plist(io.programs, '/usr/local/bin:/usr/bin:/opt/homebrew/bin'),
    );
    expect(io.ran).toEqual([
      'id -u',
      'launchctl bootout gui/501/local.repo-pulse',
      `launchctl bootstrap gui/501 ${file}`,
    ]);
    expect(io.lines.slice(0, 2)).toEqual([
      'repo-pulse now starts when you log in (launchd, agent "local.repo-pulse").',
      'Started it.',
    ]);
  });

  it('describes an agent that starts at login, comes back after a crash and can find gh', () => {
    const agent = plist(
      { node: '/usr/local/bin/node', repoPulse: '/Users/sam/R&D/repo-pulse.js', rp: '', hook: '' },
      '/opt/homebrew/bin:/usr/bin',
    );
    expect(agent).toContain(`<string>${LABEL}</string>`);
    expect(agent).toContain(
      '<array>\n    <string>/usr/local/bin/node</string>\n    <string>/Users/sam/R&amp;D/repo-pulse.js</string>\n    <string>start</string>\n  </array>',
    );
    expect(agent).toContain('<key>RunAtLoad</key>\n  <true/>');
    expect(agent).toContain('<key>SuccessfulExit</key>\n    <false/>');
    expect(agent).toContain('<key>PATH</key>\n    <string>/opt/homebrew/bin:/usr/bin</string>');
    expect(agent).not.toMatch(/token/i);
    expect(plist({ node: 'n', repoPulse: 'r', rp: '', hook: '' }, undefined)).not.toContain(
      'EnvironmentVariables',
    );
  });

  it('is installed even when launchd cannot load it at once', async () => {
    const io = await machine('darwin', {
      programs: {
        'id -u': { stdout: '501' },
        bootstrap: { code: 5, stderr: 'Input/output error' },
      },
    });
    expect(await runCli(['install'], io)).toBe(0);
    expect(io.lines[1]).toContain('It could not be started just now (Input/output error).');
    expect(io.written.has(file)).toBe(true);
  });

  it('does not guess the user', async () => {
    const io = await machine('darwin', { programs: { 'id -u': { code: 1 } } });
    expect(await runCli(['install'], io)).toBe(1);
    expect(io.errors).toEqual(['Could not tell which user this is.']);
    expect(io.written.size).toBe(0);
  });

  it('uninstalls by stopping the agent and removing its file', async () => {
    const io = await machine('darwin', { programs: { 'id -u': { stdout: '501' } } });
    expect(await runCli(['uninstall'], io)).toBe(0);
    expect(io.lines).toEqual(['repo-pulse was not set to start when you log in.']);
    expect(io.ran).toEqual([]);

    io.written.set(file, 'x');
    expect(await runCli(['uninstall'], io)).toBe(0);
    expect(io.ran).toEqual(['id -u', 'launchctl bootout gui/501/local.repo-pulse']);
    expect(io.written.size).toBe(0);
    expect(io.lines.at(-1)).toBe(
      'repo-pulse no longer starts when you log in (removed the agent "local.repo-pulse").',
    );
  });
});

describe('repo-pulse install on Linux', () => {
  const file = '/home/sam/.config/systemd/user/repo-pulse.service';

  it('writes a user service, and enables and starts it', async () => {
    const io = await machine('linux');
    expect(await runCli(['install'], io)).toBe(0);
    expect(io.written.get(file)).toBe(
      unit(io.programs, '/usr/local/bin:/usr/bin:/opt/homebrew/bin'),
    );
    expect(io.ran).toEqual([
      'systemctl --user daemon-reload',
      'systemctl --user enable --now repo-pulse.service',
    ]);
    expect(io.lines.slice(0, 2)).toEqual([
      'repo-pulse now starts when you log in (systemd user service "repo-pulse.service").',
      'Started it.',
    ]);
  });

  it('describes a service that starts with the session and comes back after a crash', () => {
    expect(
      unit(
        {
          node: '/usr/bin/node',
          repoPulse: '/home/sam/100% "mine" $HOME/repo-pulse.js',
          rp: '',
          hook: '',
        },
        '/usr/bin:/home/sam/.local/bin',
      ),
    ).toBe(
      [
        '[Unit]',
        'Description=repo-pulse, the local dashboard for your repositories',
        'After=network-online.target',
        '',
        '[Service]',
        'ExecStart="/usr/bin/node" "/home/sam/100%% \\"mine\\" $$HOME/repo-pulse.js" start',
        'Restart=on-failure',
        'RestartSec=10',
        'Environment="PATH=/usr/bin:/home/sam/.local/bin"',
        '',
        '[Install]',
        'WantedBy=default.target',
        '',
      ].join('\n'),
    );
    expect(unit({ node: 'n', repoPulse: 'r', rp: '', hook: '' }, '')).not.toContain('Environment=');
  });

  it('follows XDG_CONFIG_HOME, and treats an empty one as not set', () => {
    expect(unitFile({ env: { XDG_CONFIG_HOME: '/cfg' }, homeDir: '/home/sam' })).toBe(
      '/cfg/systemd/user/repo-pulse.service',
    );
    expect(unitFile({ env: { XDG_CONFIG_HOME: '' }, homeDir: '/home/sam' })).toBe(file);
  });

  it('leaves nothing behind when systemd refuses', async () => {
    const io = await machine('linux', {
      programs: { 'enable --now': { code: 1, stderr: 'Failed to connect to bus\n' } },
    });
    expect(await runCli(['install'], io)).toBe(1);
    expect(io.errors).toEqual(['systemd did not take the service: Failed to connect to bus']);
    expect(io.written.size).toBe(0);

    const noBus = await machine('linux', { programs: { 'daemon-reload': { code: 1 } } });
    expect(await runCli(['install'], noBus)).toBe(1);
    expect(noBus.ran).toEqual(['systemctl --user daemon-reload']);
  });

  it('uninstalls by disabling the service and removing its file', async () => {
    const io = await machine('linux');
    expect(await runCli(['uninstall'], io)).toBe(0);
    expect(io.lines).toEqual(['repo-pulse was not set to start when you log in.']);

    io.written.set(file, 'x');
    expect(await runCli(['uninstall'], io)).toBe(0);
    expect(io.ran).toEqual([
      'systemctl --user disable --now repo-pulse.service',
      'systemctl --user daemon-reload',
    ]);
    expect(io.written.size).toBe(0);
  });
});

describe('repo-pulse install elsewhere', () => {
  it('says that it does not know how, and changes nothing', async () => {
    const io = await machine('freebsd');
    expect(autostartFor('freebsd')).toBeNull();
    expect(await runCli(['install'], io)).toBe(1);
    expect(await runCli(['uninstall'], io)).toBe(1);
    expect(io.errors).toEqual([
      'repo-pulse does not know how to start at login on this system. Start it yourself with: repo-pulse start',
      'repo-pulse does not know how to start at login on this system. Start it yourself with: repo-pulse start',
    ]);
    expect(io.ran).toEqual([]);
    expect(io.written.size).toBe(0);
  });

  it('refuses a configuration that has to be fixed first', async () => {
    const io = await machine('linux', { env: { REPO_PULSE_PORT: 'eighty' } });
    expect(await runCli(['install'], io)).toBe(2);
    expect(io.ran).toEqual([]);
  });
});

describe('the helpers', () => {
  it('quotes what a program said in one line', () => {
    expect(saidBy({ code: 1, stdout: 'out', stderr: ' first\r\nsecond ' })).toBe('first');
    expect(saidBy({ code: 1, stdout: 'only out\n', stderr: '' })).toBe('only out');
    expect(saidBy({ code: 7, stdout: '', stderr: '' })).toBe('it ended with code 7');
  });

  it('escapes text for XML', () => {
    expect(xml(`a & b < c > d "e" 'f'`)).toBe(
      'a &amp; b &lt; c &gt; d &quot;e&quot; &apos;f&apos;',
    );
  });
});
