import { parseArgs } from 'node:util';
import type { Io } from './io.js';
import { demo } from './demo.js';
import { install, uninstall } from './install.js';
import { open } from './open.js';
import { installHooks, uninstallHooks } from './claude-hooks.js';
import { shellInit } from './shell-init.js';
import { problemOf, start } from './start.js';
import { status } from './status.js';
import { readVersion } from './version.js';

export const USAGE = `repo-pulse: one dashboard for every repository you work on

Usage
  repo-pulse start             Run the server and the sync, until Ctrl+C
  repo-pulse install           Start repo-pulse whenever you log in, without admin rights, and start it now
                                 --hotkey <keys>   on Windows: the keys that open the dashboard, by default Ctrl+Alt+P
                                 --no-shortcut     on Windows: leave the Start Menu alone
  repo-pulse uninstall         Stop that, and remove what install set up
  repo-pulse status [--json]   Is it running, when did it last sync, how much of GitHub's limit is left
  repo-pulse open [view]       Open the dashboard in the browser, for example: repo-pulse open /repos
  repo-pulse demo              Run the dashboard with invented data, next to the real one
                                 --port <n>   the port to use, by default the one after the real one
                                 --no-open    do not open the browser
  repo-pulse shell-init <shell>
                               Print lines for a shell profile: the rp command, and one line when a
                               terminal opens and something needs you. Shells: powershell, bash, zsh
  repo-pulse claude install-hooks
                               Let Claude Code tell repo-pulse the moment a session starts, waits for
                               you or stops. Adds four hooks to Claude Code's settings, after a copy
  repo-pulse claude uninstall-hooks
                               Take those hooks out again
  repo-pulse statusline        Print one line about the repository of the current folder, for Claude
                               Code's status line: health, branch, CI and how much needs you
  repo-pulse mcp               Serve repo-pulse's read-only tools to an agent, over standard input and
                               output. Set up with: claude mcp add repo-pulse -- repo-pulse mcp
  repo-pulse telegram test     Send one line to your Telegram chat, to see that the digest will arrive.
                               Setting it up: docs/telegram.md
  repo-pulse help              Show this
  repo-pulse --version         Show the version`;

function portOf(text: string | undefined): number | undefined {
  if (text === undefined) return undefined;
  const port = Number(text);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new TypeError(`--port must be a port from 1024 to 65535, not "${text}".`);
  }
  return port;
}

/**
 * Runs one `repo-pulse` command and returns its exit code: 0 for done, 1 for
 * "could not" or "not running", 2 for a command or a configuration that has
 * to be fixed first.
 */
export async function runCli(argv: readonly string[], io: Io): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: [...argv],
      allowPositionals: true,
      options: {
        json: { type: 'boolean', default: false },
        port: { type: 'string' },
        'no-open': { type: 'boolean', default: false },
        hotkey: { type: 'string' },
        'no-shortcut': { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
        version: { type: 'boolean', short: 'v', default: false },
      },
    });
  } catch (error) {
    io.err(problemOf(error));
    io.err('Run "repo-pulse help" to see the commands.');
    return 2;
  }
  const { values, positionals } = parsed;
  const [command = 'help', ...rest] = positionals;

  if (values.version) {
    io.out(readVersion());
    return 0;
  }
  if (values.help || command === 'help') {
    io.out(USAGE);
    return 0;
  }

  try {
    switch (command) {
      case 'start':
        return await start(io);
      case 'status':
        return await status(io, { json: values.json });
      case 'open':
        return await open(io, rest[0]);
      case 'demo':
        return await demo(io, { port: portOf(values.port), open: !values['no-open'] });
      case 'install':
        return await install(io, { hotkey: values.hotkey, shortcut: !values['no-shortcut'] });
      case 'uninstall':
        return await uninstall(io);
      case 'shell-init':
        return shellInit(io, rest[0]);
      case 'statusline': {
        // The program itself takes a shorter way to this, without loading the rest of the commands.
        const [{ runStatusline }, { systemTimeZone }] = await Promise.all([
          import('../rp/statusline.js'),
          import('../data/calendar.js'),
        ]);
        return await runStatusline({
          out: io.out,
          environment: io.environment,
          now: io.now,
          input: () => Promise.resolve(null),
          cwd: process.cwd(),
          color: false,
          timeZone: systemTimeZone(),
        });
      }
      case 'mcp': {
        // Loaded only here: nothing else needs the protocol's library.
        const { mcp } = await import('../mcp/run.js');
        return await mcp(io);
      }
      case 'claude':
        if (rest[0] === 'install-hooks') return installHooks(io);
        if (rest[0] === 'uninstall-hooks') return uninstallHooks(io);
        io.err('Say which: repo-pulse claude install-hooks, or repo-pulse claude uninstall-hooks.');
        return 2;
      case 'telegram': {
        if (rest[0] !== 'test') {
          io.err('Say what: repo-pulse telegram test');
          return 2;
        }
        const { telegramTest } = await import('./telegram.js');
        return await telegramTest(io);
      }
      default:
        io.err(`"${command}" is not a repo-pulse command.`);
        io.err('Run "repo-pulse help" to see the commands.');
        return 2;
    }
  } catch (error) {
    io.err(problemOf(error));
    return error instanceof TypeError ? 2 : 1;
  }
}
