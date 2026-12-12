import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * Builds transcripts the way Claude Code writes them, from invented data.
 * Every prompt, answer and command in them is made up for the tests, and
 * each is a text the reader must never let through.
 */
export const SECRET_PROMPT = 'PROMPT-TEXT-THAT-MUST-NOT-BE-KEPT';
export const SECRET_ANSWER = 'ANSWER-TEXT-THAT-MUST-NOT-BE-KEPT';
export const SECRET_COMMAND = 'git commit -m "MESSAGE-THAT-MUST-NOT-BE-KEPT"';
export const SECRET_OUTPUT = 'TOOL-OUTPUT-THAT-MUST-NOT-BE-KEPT';

export const SESSION = '11111111-2222-4333-8444-555555555555';

export interface EntryOptions {
  at?: string;
  cwd?: string;
  branch?: string;
  session?: string;
  sidechain?: boolean;
  extra?: Record<string, unknown>;
}

function base(type: string, options: EntryOptions): Record<string, unknown> {
  return {
    type,
    uuid: 'entry',
    parentUuid: null,
    isSidechain: options.sidechain ?? false,
    sessionId: options.session ?? SESSION,
    timestamp: options.at ?? '2026-03-09T10:00:00.000Z',
    cwd: options.cwd ?? '/work/harbor-web',
    gitBranch: options.branch ?? 'main',
    version: '9.9.9',
    userType: 'external',
    ...options.extra,
  };
}

/** A prompt typed by a person. */
export function prompt(options: EntryOptions = {}, text = SECRET_PROMPT): string {
  return JSON.stringify({ ...base('user', options), message: { role: 'user', content: text } });
}

/** What a tool answered. */
export function toolResult(options: EntryOptions = {}): string {
  return JSON.stringify({
    ...base('user', options),
    message: {
      role: 'user',
      content: [{ type: 'tool_result', tool_use_id: 'tool-1', content: SECRET_OUTPUT }],
    },
    toolUseResult: { stdout: SECRET_OUTPUT },
  });
}

export interface AnswerOptions extends EntryOptions {
  /** The id of the answer. Entries with the same id are one answer. */
  id?: string;
  tools?: { name: string; command?: string }[];
  stop?: string | null;
  usage?: Record<string, unknown> | null;
}

/** An entry of the agent's answer: text, and the tools it calls. */
export function answer(options: AnswerOptions = {}): string {
  const tools = options.tools ?? [];
  return JSON.stringify({
    ...base('assistant', options),
    message: {
      id: options.id ?? 'msg-1',
      role: 'assistant',
      model: 'model-x',
      content: [
        { type: 'thinking', thinking: SECRET_ANSWER },
        { type: 'text', text: SECRET_ANSWER },
        ...tools.map((tool) => ({
          type: 'tool_use',
          id: 'tool-1',
          name: tool.name,
          input: { command: tool.command ?? 'ls', file_path: '/work/SECRET-PATH' },
        })),
      ],
      stop_reason:
        options.stop === undefined ? (tools.length > 0 ? 'tool_use' : 'end_turn') : options.stop,
      usage:
        options.usage === undefined
          ? {
              input_tokens: 10,
              output_tokens: 20,
              cache_read_input_tokens: 300,
              cache_creation_input_tokens: 40,
              service_tier: 'standard',
            }
          : options.usage,
    },
  });
}

/** A folder that stands for `~/.claude`, with transcripts in it. */
export class ClaudeDir {
  readonly root = mkdtempSync(path.join(os.tmpdir(), 'repo-pulse-claude-'));

  /** The transcript of a session, in the folder Claude Code would keep it in. */
  file(session = SESSION, project = '-work-harbor-web'): string {
    const dir = path.join(this.root, 'projects', project);
    mkdirSync(dir, { recursive: true });
    return path.join(dir, `${session}.jsonl`);
  }

  write(lines: readonly string[], session = SESSION, project?: string): string {
    const file = this.file(session, project);
    writeFileSync(file, lines.map((line) => `${line}\n`).join(''));
    return file;
  }

  append(text: string, session = SESSION, project?: string): void {
    appendFileSync(this.file(session, project), text);
  }

  remove(): void {
    rmSync(this.root, { recursive: true, force: true, maxRetries: 3 });
  }
}

/** Minutes after ten o'clock on the day the fixtures happen. */
export function at(minutes: number, seconds = 0): string {
  return new Date(Date.UTC(2026, 2, 9, 10, minutes, seconds)).toISOString();
}
