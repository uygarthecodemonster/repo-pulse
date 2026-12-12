#!/usr/bin/env node
const args = process.argv.slice(2);

if (args[0] === 'statusline') {
  // Claude Code runs this after every answer, so it takes the short way: it never loads the server.
  const [{ runStatusline }, { systemEnvironment }, { readAll }, { systemTimeZone }] =
    await Promise.all([
      import('../rp/statusline.js'),
      import('../config/paths.js'),
      import('../claude/hook.js'),
      import('../data/calendar.js'),
    ]);
  process.exitCode = await runStatusline({
    out: (line) => {
      process.stdout.write(`${line}\n`);
    },
    environment: systemEnvironment(),
    now: () => new Date(),
    // Started by hand in a terminal, nothing is written to it: do not wait for it.
    input: () => (process.stdin.isTTY ? Promise.resolve(null) : readAll(process.stdin, 200)),
    cwd: process.cwd(),
    color: process.env['NO_COLOR'] === undefined && !args.includes('--no-color'),
    timeZone: systemTimeZone(),
  });
  // Standard input may still be open; nothing more is read from it.
  process.exit();
} else {
  const [{ systemIo }, { runCli }] = await Promise.all([
    import('../cli/io.js'),
    import('../cli/main.js'),
  ]);
  process.exitCode = await runCli(args, systemIo());
}
