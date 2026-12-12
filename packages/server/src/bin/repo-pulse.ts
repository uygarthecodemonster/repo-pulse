#!/usr/bin/env node
import { systemIo } from '../cli/io.js';
import { runCli } from '../cli/main.js';

process.exitCode = await runCli(process.argv.slice(2), systemIo());
