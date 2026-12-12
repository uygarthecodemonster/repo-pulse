import { describe, expect, it } from 'vitest';
import {
  answer,
  at,
  prompt,
  SECRET_ANSWER,
  SECRET_COMMAND,
  SECRET_OUTPUT,
  SECRET_PROMPT,
  toolResult,
} from './claude.test-support.js';
import {
  activeMs,
  emptyTally,
  isGitCommit,
  readLine,
  totalTokens,
  type Tally,
  type TallyOptions,
} from './tally.js';

function tallyOf(lines: readonly string[], options?: TallyOptions): Tally {
  const tally = emptyTally();
  for (const line of lines) readLine(tally, line, options);
  return tally;
}

describe('reading a transcript', () => {
  it('keeps where and when a session ran, and how much it did', () => {
    const tally = tallyOf([
      prompt({ at: at(0) }),
      answer({ at: at(1), id: 'a', tools: [{ name: 'Read' }, { name: 'Bash' }] }),
      toolResult({ at: at(1, 30) }),
      answer({ at: at(2), id: 'b', tools: [{ name: 'Bash' }] }),
      toolResult({ at: at(2, 30) }),
      answer({ at: at(3), id: 'c', branch: 'feature/search' }),
      prompt({ at: at(4) }),
    ]);
    expect(tally).toMatchObject({
      recognised: 7,
      unreadable: 0,
      startedAt: at(0),
      lastAt: at(4),
      cwd: '/work/harbor-web',
      branch: 'main',
      version: '9.9.9',
      turns: 2,
      tools: { Read: 1, Bash: 2 },
      commits: [],
      last: 'prompt',
      title: null,
    });
    expect(tally.spans).toEqual([{ from: at(0), to: at(4), cwd: '/work/harbor-web' }]);
    expect(activeMs(tally)).toBe(4 * 60_000);
  });

  it('keeps nothing that a person or an agent wrote', () => {
    const tally = tallyOf(
      [
        prompt({ at: at(0) }),
        answer({ at: at(1), tools: [{ name: 'Bash', command: SECRET_COMMAND }] }),
        toolResult({ at: at(2) }),
        JSON.stringify({ type: 'last-prompt', lastPrompt: SECRET_PROMPT }),
        JSON.stringify({ type: 'custom-title', customTitle: SECRET_PROMPT }),
        JSON.stringify({ type: 'queue-operation', content: SECRET_PROMPT, timestamp: at(3) }),
        JSON.stringify({
          type: 'attachment',
          attachment: { text: SECRET_OUTPUT },
          timestamp: at(3),
        }),
      ],
      { titles: false },
    );
    const kept = JSON.stringify(tally);
    for (const secret of [
      SECRET_PROMPT,
      SECRET_ANSWER,
      SECRET_OUTPUT,
      'MESSAGE-THAT',
      'SECRET-PATH',
    ]) {
      expect(kept).not.toContain(secret);
    }
    expect(tally.commits).toEqual([at(1)]);
    expect(tally.title).toBeNull();
  });

  it('counts the usage of an answer once, however many entries it is written as', () => {
    const usage = { input_tokens: 5, output_tokens: 7, cache_read_input_tokens: 100 };
    const tally = tallyOf([
      answer({ id: 'a', usage, stop: null }),
      answer({ id: 'a', usage: { ...usage, output_tokens: 9 }, tools: [{ name: 'Read' }] }),
      answer({ id: 'b', usage }),
      // An entry without an id, and one without usage, as other versions may write them.
      answer({
        id: '',
        usage: { input_tokens: 1, output_tokens: 'many', cache_creation_input_tokens: -4 },
      }),
      answer({ id: 'c', usage: null }),
    ]);
    expect(totalTokens(tally)).toEqual({ input: 11, output: 16, cacheRead: 200, cacheWrite: 0 });
    expect(tally.pending).toBeNull();

    const writing = tallyOf([answer({ id: 'a', usage }), answer({ id: 'b', usage, stop: null })]);
    expect(writing.tokens.output).toBe(7);
    expect(writing.pending?.id).toBe('b');
    expect(totalTokens(writing).output).toBe(14);
  });

  it('splits the time into spans where the session paused or moved to another folder', () => {
    const tally = tallyOf([
      prompt({ at: at(0) }),
      answer({ at: at(3) }),
      prompt({ at: at(30) }),
      answer({ at: at(31), cwd: '/work/tide-api' }),
      answer({ at: at(33), cwd: '/work/tide-api' }),
      // Copied in from an earlier session: older than what is already read.
      prompt({ at: at(1) }),
    ]);
    expect(tally.spans).toEqual([
      { from: at(0), to: at(3), cwd: '/work/harbor-web' },
      { from: at(30), to: at(30), cwd: '/work/harbor-web' },
      { from: at(31), to: at(33), cwd: '/work/tide-api' },
    ]);
    expect(activeMs(tally)).toBe(5 * 60_000);
    expect(tally.cwd).toBe('/work/harbor-web');
    expect(
      tallyOf([prompt({ at: at(0) }), answer({ at: at(3) })], { idleGapMs: 60_000 }).spans,
    ).toHaveLength(2);
  });

  it('reads what the latest entry of the conversation was', () => {
    const last = (lines: string[]) => tallyOf(lines).last;
    expect(last([])).toBeNull();
    expect(last([prompt()])).toBe('prompt');
    expect(last([answer({ tools: [{ name: 'Edit' }] })])).toBe('tool-use');
    expect(last([toolResult()])).toBe('tool-result');
    expect(last([answer({ stop: null })])).toBe('answer');
    expect(last([answer()])).toBe('end-turn');
    expect(last([answer({ extra: { isApiErrorMessage: true } })])).toBe('error');
    // What a helper agent does inside the session does not say where the session stands.
    expect(last([answer(), answer({ sidechain: true, tools: [{ name: 'Grep' }] })])).toBe(
      'end-turn',
    );
    expect(last([answer(), prompt({ sidechain: true })])).toBe('end-turn');
    // Text the program itself put in is not a prompt.
    expect(
      tallyOf([prompt({ extra: { isMeta: true } }), prompt({ extra: { isCompactSummary: true } })]),
    ).toMatchObject({ turns: 0, last: null });
    expect(tallyOf([prompt({}, '   ')]).turns).toBe(0);
  });

  it('counts the tools of helper agents, and a tool without a name', () => {
    const tally = tallyOf([
      answer({ sidechain: true, tools: [{ name: 'Grep' }] }),
      JSON.stringify({
        type: 'assistant',
        message: { content: [{ type: 'tool_use' }, 'text', null] },
      }),
    ]);
    expect(tally.tools).toEqual({ Grep: 1, unknown: 1 });
  });

  it('keeps a title only when titles are turned on, short and on one line', () => {
    const lines = [
      JSON.stringify({ type: 'ai-title', aiTitle: 'Fix the\nsearch box' }),
      JSON.stringify({ type: 'custom-title', customTitle: 'Search' }),
      JSON.stringify({ type: 'ai-title', aiTitle: 'Something generated later' }),
      JSON.stringify({ type: 'summary', summary: 'An older kind of title' }),
      JSON.stringify({ type: 'custom-title', customTitle: 7 }),
    ];
    expect(tallyOf(lines).title).toBeNull();
    expect(tallyOf(lines, { titles: true }).title).toBe('Search');
    expect(tallyOf(lines.slice(0, 1), { titles: true }).title).toBe('Fix the search box');
    expect(tallyOf(lines.slice(3, 4), { titles: true }).title).toBe('An older kind of title');
    const long = tallyOf([JSON.stringify({ type: 'ai-title', aiTitle: 'x'.repeat(200) })], {
      titles: true,
    });
    expect(long.title).toBe(`${'x'.repeat(79)}…`);
  });

  it('skips what it does not know, and counts what is not JSON', () => {
    const tally = tallyOf([
      '',
      'not json at all',
      '[1, 2, 3]',
      '"text"',
      JSON.stringify({ no: 'type' }),
      JSON.stringify({ type: 'something-new', timestamp: at(0), cwd: '/elsewhere' }),
      JSON.stringify({ type: 'user', timestamp: 'yesterday', message: 'not an object' }),
      JSON.stringify({
        type: 'assistant',
        timestamp: 12,
        message: { content: 'text', usage: 'none' },
      }),
      JSON.stringify({
        type: 'system',
        timestamp: at(5),
        cwd: '/work/harbor-web',
        gitBranch: 'main',
      }),
    ]);
    expect(tally).toMatchObject({
      recognised: 2,
      unreadable: 3,
      turns: 0,
      tools: {},
      startedAt: at(5),
      lastAt: at(5),
      cwd: '/work/harbor-web',
      last: 'answer',
    });
  });

  it('knows a commit from the command, wherever it stands on the line', () => {
    for (const command of [
      'git commit -m "x"',
      'git add -A . && git commit -q -m "x"',
      'cd repo; git -C sub commit --amend',
      'git -c user.name=x commit',
      '(git commit)',
      'git commit',
      'GIT_EDITOR=true git commit --amend',
      'git status\ngit commit -m x',
    ]) {
      expect(isGitCommit(command), command).toBe(true);
    }
    for (const command of [
      'git status',
      'git log --grep commit',
      'echo git commit',
      'git commit-tree abc',
      'legit commit',
      'git show commit',
      undefined,
      7,
    ]) {
      expect(isGitCommit(command), String(command)).toBe(false);
    }
  });

  it('notes a commit made from PowerShell too, and not one from another tool', () => {
    const tally = tallyOf([
      answer({ at: at(1), tools: [{ name: 'PowerShell', command: 'git commit -m x' }] }),
      answer({ at: at(2), tools: [{ name: 'Write', command: 'git commit -m x' }] }),
      answer({ at: 'no time', tools: [{ name: 'Bash', command: 'git commit -m x' }] }),
    ]);
    expect(tally.commits).toEqual([at(1)]);
  });
});
