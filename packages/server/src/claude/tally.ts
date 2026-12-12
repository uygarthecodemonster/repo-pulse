/**
 * What repo-pulse keeps about one Claude Code session: numbers, names of
 * tools, times and places. Nothing a person or an agent wrote is in it.
 *
 * It is plain data, so that reading can stop at the end of a file and go on
 * from there when the file has grown.
 */
export interface Tally {
  /** Lines that were entries of a kind this reader understands. */
  recognised: number;
  /** Lines that were not JSON objects. */
  unreadable: number;
  startedAt: string | null;
  lastAt: string | null;
  /** The folder the session last worked in. */
  cwd: string | null;
  branch: string | null;
  /** The version of Claude Code that wrote the latest entry. */
  version: string | null;
  /** Prompts typed by a person. */
  turns: number;
  /** How often each tool was called, by the tool's name. */
  tools: Record<string, number>;
  tokens: Tokens;
  /** The usage of the answer still being written. It is counted when the next answer starts. */
  pending: { id: string; tokens: Tokens } | null;
  /** The stretches of time in which the session was active, oldest first. */
  spans: Span[];
  /** When the session ran `git commit`. Only the times: the commands are not kept. */
  commits: string[];
  /** What the latest entry of the conversation was. This is what the session's state is read from. */
  last: LastEntry | null;
  /** Kept only when the user turned session titles on. */
  title: string | null;
  /** True when the title is one the user chose, which a generated one does not replace. */
  titleIsCustom?: boolean;
}

export interface Tokens {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export interface Span {
  from: string;
  to: string;
  cwd: string | null;
}

/**
 * - `prompt`: a person asked for something, so the agent is at work
 * - `tool-result`: a tool answered, so the agent is at work
 * - `tool-use`: the agent called a tool, which is running or waits for permission
 * - `answer`: the agent is writing
 * - `end-turn`: the agent finished what it was asked
 * - `error`: the request to the model failed
 */
export type LastEntry = 'prompt' | 'tool-result' | 'tool-use' | 'answer' | 'end-turn' | 'error';

export interface TallyOptions {
  /** Whether to keep the session's title. Off unless the user turned it on. */
  titles?: boolean;
  /** Two entries further apart than this are in different spans. */
  idleGapMs?: number;
}

/** A session is taken to have paused when nothing was written for this long. */
export const IDLE_GAP_MS = 5 * 60_000;

const TITLE_LENGTH = 80;

export function emptyTally(): Tally {
  return {
    recognised: 0,
    unreadable: 0,
    startedAt: null,
    lastAt: null,
    cwd: null,
    branch: null,
    version: null,
    turns: 0,
    tools: {},
    tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    pending: null,
    spans: [],
    commits: [],
    last: null,
    title: null,
  };
}

type Json = Record<string, unknown>;

function object(value: unknown): Json | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Json)
    : null;
}

function string(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}

function count(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/** A time as written in a transcript, or null when it is not one. */
function time(value: unknown): string | null {
  const text = string(value);
  if (text === null) return null;
  const ms = Date.parse(text);
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

function blocks(message: Json | null): Json[] {
  const content = message?.['content'];
  if (!Array.isArray(content)) return [];
  return content.flatMap((block) => {
    const found = object(block);
    return found === null ? [] : [found];
  });
}

/**
 * Whether a shell command makes a commit. `git commit` can follow other
 * commands on the same line, and git can be given options before it. It
 * has to stand where a command starts, so `echo git commit` is not one.
 */
export function isGitCommit(command: unknown): boolean {
  return (
    typeof command === 'string' &&
    /(^|[;&|(\n])\s*(\w+=\S*\s+)*git(\s+-\S+(\s+\S+)?)*\s+commit(?![\w-])/.test(command)
  );
}

const SHELL_TOOLS = new Set(['Bash', 'PowerShell']);

function addTokens(into: Tokens, add: Tokens): void {
  into.input += add.input;
  into.output += add.output;
  into.cacheRead += add.cacheRead;
  into.cacheWrite += add.cacheWrite;
}

function tokensOf(usage: Json): Tokens {
  return {
    input: count(usage['input_tokens']),
    output: count(usage['output_tokens']),
    cacheRead: count(usage['cache_read_input_tokens']),
    cacheWrite: count(usage['cache_creation_input_tokens']),
  };
}

/** The tokens used so far, with the answer that is still being written. */
export function totalTokens(tally: Tally): Tokens {
  const total = { ...tally.tokens };
  if (tally.pending !== null) addTokens(total, tally.pending.tokens);
  return total;
}

/** How long the session was active, in milliseconds. */
export function activeMs(tally: Tally): number {
  return tally.spans.reduce((sum, span) => sum + (Date.parse(span.to) - Date.parse(span.from)), 0);
}

function touch(tally: Tally, at: string, cwd: string | null, idleGapMs: number): void {
  if (tally.startedAt === null || at < tally.startedAt) tally.startedAt = at;
  if (tally.lastAt === null || at > tally.lastAt) tally.lastAt = at;
  const span = tally.spans.at(-1);
  const gap = span === undefined ? Infinity : Date.parse(at) - Date.parse(span.to);
  // An entry out of order, such as one copied in from an earlier session, moves nothing.
  if (gap < 0) return;
  if (span !== undefined && gap <= idleGapMs && span.cwd === cwd) {
    span.to = at;
  } else {
    tally.spans.push({ from: at, to: at, cwd });
  }
}

function readUser(tally: Tally, entry: Json): void {
  const message = object(entry['message']);
  const content = message?.['content'];
  const parts = blocks(message);
  const typed =
    typeof content === 'string'
      ? content.trim() !== ''
      : parts.some((block) => block['type'] !== 'tool_result');
  if (entry['isMeta'] === true || entry['isCompactSummary'] === true) return;
  if (typed) {
    tally.turns++;
    tally.last = 'prompt';
  } else if (parts.length > 0) {
    tally.last = 'tool-result';
  }
}

function readAssistant(tally: Tally, entry: Json, at: string | null): void {
  const message = object(entry['message']);
  const main = entry['isSidechain'] !== true;
  let called = false;
  for (const block of blocks(message)) {
    if (block['type'] !== 'tool_use') continue;
    called = true;
    const name = string(block['name']) ?? 'unknown';
    tally.tools[name] = (tally.tools[name] ?? 0) + 1;
    // The command is looked at here and nowhere else, and it is not kept.
    if (at !== null && SHELL_TOOLS.has(name) && isGitCommit(object(block['input'])?.['command'])) {
      tally.commits.push(at);
    }
  }

  const usage = object(message?.['usage']);
  if (usage !== null) {
    // One answer is written as several entries that repeat its usage, so it is counted once.
    const id = string(message?.['id']) ?? '';
    if (tally.pending !== null && tally.pending.id !== id) {
      addTokens(tally.tokens, tally.pending.tokens);
      tally.pending = null;
    }
    const tokens = tokensOf(usage);
    if (id === '') addTokens(tally.tokens, tokens);
    else tally.pending = { id, tokens };
  }

  if (!main) return;
  if (entry['isApiErrorMessage'] === true) tally.last = 'error';
  else if (called) tally.last = 'tool-use';
  else if (message?.['stop_reason'] === 'end_turn') tally.last = 'end-turn';
  else tally.last = 'answer';
}

function readTitle(tally: Tally, entry: Json, type: string): void {
  const text =
    type === 'custom-title'
      ? string(entry['customTitle'])
      : type === 'ai-title'
        ? string(entry['aiTitle'])
        : string(entry['summary']);
  if (text === null) return;
  // A title the user chose is not replaced by a generated one.
  if (type !== 'custom-title' && tally.titleIsCustom === true) return;
  const clean = Array.from(text.replace(/\p{Cc}+/gu, ' ').trim());
  tally.title =
    clean.length > TITLE_LENGTH ? `${clean.slice(0, TITLE_LENGTH - 1).join('')}…` : clean.join('');
  tally.titleIsCustom = type === 'custom-title';
}

/**
 * Reads one line of a transcript into the tally. A line that is not an
 * entry this reader knows changes nothing: the format is Claude Code's own
 * and changes between versions, so everything unknown is skipped.
 */
export function readLine(tally: Tally, line: string, options: TallyOptions = {}): void {
  if (line.trim() === '') return;
  let entry: Json | null;
  try {
    entry = object(JSON.parse(line));
  } catch {
    entry = null;
  }
  if (entry === null) {
    tally.unreadable++;
    return;
  }
  const type = string(entry['type']);
  if (type === null) return;

  if (type === 'custom-title' || type === 'ai-title' || type === 'summary') {
    if (options.titles === true) readTitle(tally, entry, type);
    return;
  }
  if (type !== 'user' && type !== 'assistant' && type !== 'system') return;

  const at = time(entry['timestamp']);
  const cwd = string(entry['cwd']);
  if (at !== null) touch(tally, at, cwd ?? tally.cwd, options.idleGapMs ?? IDLE_GAP_MS);
  if (cwd !== null) tally.cwd = cwd;
  tally.branch = string(entry['gitBranch']) ?? tally.branch;
  tally.version = string(entry['version']) ?? tally.version;
  if (type === 'system') return;

  tally.recognised++;
  if (type === 'assistant') readAssistant(tally, entry, at);
  else if (entry['isSidechain'] !== true) readUser(tally, entry);
}
