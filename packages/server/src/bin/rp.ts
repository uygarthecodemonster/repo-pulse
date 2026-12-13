#!/usr/bin/env node
import { systemEnvironment } from '../config/paths.js';
import { systemTimeZone } from '../data/calendar.js';
import { runRp } from '../rp/run.js';

process.exitCode = await runRp(process.argv.slice(2), {
  out: (line) => {
    process.stdout.write(`${line}\n`);
  },
  err: (line) => {
    process.stderr.write(`${line}\n`);
  },
  environment: systemEnvironment(),
  now: () => new Date(),
  timeZone: systemTimeZone(),
  // A pipe has no width.
  width: process.stdout.isTTY ? process.stdout.columns : 100,
  color: process.stdout.isTTY && process.env['NO_COLOR'] === undefined,
  // Loaded only when asked for: the server's side of the command line is far more than a summary needs.
  open: async (view) => {
    const [{ systemIo }, { open }] = await Promise.all([
      import('../cli/io.js'),
      import('../cli/open.js'),
    ]);
    return open(systemIo(), view);
  },
});
