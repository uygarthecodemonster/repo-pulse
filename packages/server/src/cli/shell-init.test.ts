import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { fakeIo, type FakeIo } from './cli.test-support.js';
import { runCli } from './main.js';
import { shellSnippet } from './shell-init.js';

const made: FakeIo[] = [];
afterEach(async () => {
  await Promise.all(made.splice(0).map((io) => io.remove()));
});
function machine(): FakeIo {
  const io = fakeIo();
  made.push(io);
  return io;
}

const WINDOWS = {
  node: 'C:\\Program Files\\nodejs\\node.exe',
  repoPulse: "C:\\Users\\Sam O'Neil\\repo-pulse\\dist\\bin\\repo-pulse.js",
  rp: "C:\\Users\\Sam O'Neil\\repo-pulse\\dist\\bin\\rp.js",
  hook: '',
};
const POSIX = {
  node: '/usr/local/bin/node',
  repoPulse: "/home/sam/it's here/dist/bin/repo-pulse.js",
  rp: "/home/sam/it's here/dist/bin/rp.js",
  hook: '',
};

describe('the shell snippet', () => {
  it('gives PowerShell the two commands and the line for a new terminal', () => {
    expect(shellSnippet('powershell', WINDOWS)).toEqual([
      '# repo-pulse: the rp command, and one line when a terminal opens and something needs you.',
      '# To keep it, add these lines to your profile (see $PROFILE). repo-pulse never edits it.',
      '# PowerShell has an alias rp of its own, for Remove-ItemProperty. The next line removes it from',
      '# your sessions, so that rp means repo-pulse. Remove-ItemProperty itself stays.',
      'Remove-Item Alias:rp -Force -ErrorAction SilentlyContinue',
      "function rp { & 'C:\\Program Files\\nodejs\\node.exe' 'C:\\Users\\Sam O''Neil\\repo-pulse\\dist\\bin\\rp.js' @args }",
      "function repo-pulse { & 'C:\\Program Files\\nodejs\\node.exe' 'C:\\Users\\Sam O''Neil\\repo-pulse\\dist\\bin\\repo-pulse.js' @args }",
      'rp --if-needed',
    ]);
  });

  it('gives bash and zsh the same, each naming its own profile', () => {
    const bash = shellSnippet('bash', POSIX);
    expect(bash).toEqual([
      '# repo-pulse: the rp command, and one line when a terminal opens and something needs you.',
      '# To keep it, add these lines to ~/.bashrc. repo-pulse never edits it.',
      `rp() { '/usr/local/bin/node' '/home/sam/it'\\''s here/dist/bin/rp.js' "$@"; }`,
      `repo-pulse() { '/usr/local/bin/node' '/home/sam/it'\\''s here/dist/bin/repo-pulse.js' "$@"; }`,
      'rp --if-needed',
    ]);
    const zsh = shellSnippet('zsh', POSIX);
    expect(zsh[1]).toBe('# To keep it, add these lines to ~/.zshrc. repo-pulse never edits it.');
    expect(zsh.slice(2)).toEqual(bash.slice(2));
  });
});

describe('repo-pulse shell-init', () => {
  it('prints the snippet for this installation and writes nothing', async () => {
    const io = machine();
    expect(await runCli(['shell-init', 'bash'], io)).toBe(0);
    expect(io.lines).toEqual(shellSnippet('bash', io.programs));
    expect(readdirSync(io.dir)).toEqual([]);
    expect(io.ran).toEqual([]);
    expect(io.launched).toEqual([]);
  });

  it('asks which shell when none or an unknown one is named', async () => {
    const io = machine();
    expect(await runCli(['shell-init'], io)).toBe(2);
    expect(await runCli(['shell-init', 'fish'], io)).toBe(2);
    expect(io.errors).toEqual([
      'Which shell? One of: powershell, bash, zsh. For example: repo-pulse shell-init powershell',
      '"fish" is not a shell repo-pulse knows. One of: powershell, bash, zsh.',
    ]);
    expect(io.lines).toEqual([]);
  });
});

describe('the snippet in a real shell', () => {
  /** A stand-in for rp that prints what it was called with, in a folder whose name needs quoting. */
  function standIn(io: FakeIo) {
    const bin = path.join(io.dir, "it's here", 'bin');
    mkdirSync(bin, { recursive: true });
    const rp = path.join(bin, 'rp.js');
    writeFileSync(rp, 'console.log(JSON.stringify(process.argv.slice(2)));\n');
    return { node: process.execPath, rp, repoPulse: rp, hook: rp };
  }

  it('works in bash, with a quote and a space in the path', (context) => {
    const io = machine();
    const snippet = shellSnippet('bash', standIn(io)).join('\n');
    let printed: string;
    try {
      printed = execFileSync(
        'bash',
        ['-c', `${snippet}\nrp needs "two words"\nrepo-pulse status`],
        {
          encoding: 'utf8',
        },
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        context.skip();
        return;
      }
      throw error;
    }
    expect(printed.trim().split(/\r?\n/)).toEqual([
      '["--if-needed"]',
      '["needs","two words"]',
      '["status"]',
    ]);
  });

  it.runIf(process.platform === 'win32')(
    'works in PowerShell, where rp is otherwise an alias of its own',
    () => {
      const io = machine();
      const snippet = shellSnippet('powershell', standIn(io)).join('\n');
      const printed = execFileSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          `${snippet}\nrp needs 'two words'\nrepo-pulse status`,
        ],
        { encoding: 'utf8' },
      );
      expect(printed.trim().split(/\r?\n/)).toEqual([
        '["--if-needed"]',
        '["needs","two words"]',
        '["status"]',
      ]);
    },
  );
});
