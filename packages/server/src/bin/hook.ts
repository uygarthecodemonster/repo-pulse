#!/usr/bin/env node
/**
 * The program Claude Code runs as a hook. It tells the local repo-pulse
 * what happened and ends, within well under a second and with success,
 * whatever goes wrong: a session must never wait for it or fail by it.
 *
 * It loads next to nothing, because it runs after every command an agent runs.
 */
import { DEFAULT_PORT } from '@repo-pulse/shared';
import { portOf, readAll, runHook } from '../claude/hook.js';

// The last resort: whatever hangs, the process is gone by then.
setTimeout(() => process.exit(0), 800).unref();

await runHook({
  input: () => readAll(process.stdin, 250),
  port: portOf(process.argv.slice(2), DEFAULT_PORT),
});
process.exit(0);
