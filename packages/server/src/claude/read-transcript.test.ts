import { writeFileSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import { answer, at, ClaudeDir, prompt } from './claude.test-support.js';
import { readTranscript } from './read-transcript.js';

const claude = new ClaudeDir();
afterAll(() => {
  claude.remove();
});

describe('readTranscript', () => {
  it('reads a whole file, and then only what was added to it', async () => {
    const file = claude.write([prompt({ at: at(0) }), answer({ at: at(1), id: 'a' })], 'grow');
    const first = await readTranscript(file, null);
    expect(first.tally).toMatchObject({ turns: 1, recognised: 2, last: 'end-turn' });

    const same = await readTranscript(file, first);
    expect(same).toEqual(first);

    claude.append(`${prompt({ at: at(2) })}\n`, 'grow');
    const second = await readTranscript(file, first);
    expect(second.tally).toMatchObject({ turns: 2, recognised: 3, last: 'prompt', lastAt: at(2) });
    expect(second.offset).toBeGreaterThan(first.offset);
    // The earlier result is not changed by reading on from it.
    expect(first.tally.turns).toBe(1);
  });

  it('leaves a line that is still being written for the next time', async () => {
    const line = prompt({ at: at(0) });
    const file = claude.write([answer({ at: at(0) })], 'partial');
    claude.append(line.slice(0, 40), 'partial');
    const first = await readTranscript(file, null);
    expect(first.tally).toMatchObject({ turns: 0, recognised: 1, unreadable: 0 });

    claude.append(`${line.slice(40)}\n`, 'partial');
    const second = await readTranscript(file, first);
    expect(second.tally).toMatchObject({ turns: 1, recognised: 2, unreadable: 0 });
  });

  it('reads lines longer than one piece of the file, and lines that end in CRLF', async () => {
    const long = prompt({ at: at(0) }, 'x'.repeat(2_500_000));
    const file = claude.file('long');
    writeFileSync(file, `${long}\r\n${answer({ at: at(1) })}\r\n${prompt({ at: at(2) })}\n`);
    const read = await readTranscript(file, null);
    expect(read.tally).toMatchObject({ turns: 2, recognised: 3, unreadable: 0, last: 'prompt' });
  });

  it('starts over when the file became shorter', async () => {
    const file = claude.write(
      [prompt({ at: at(0) }), prompt({ at: at(1) }), prompt({ at: at(2) })],
      'shrink',
    );
    const first = await readTranscript(file, null);
    expect(first.tally.turns).toBe(3);
    claude.write([prompt({ at: at(5) })], 'shrink');
    const second = await readTranscript(file, first);
    expect(second.tally).toMatchObject({ turns: 1, startedAt: at(5) });
  });

  it('reads an empty file as nothing, and fails on a file that is not there', async () => {
    const file = claude.write([], 'empty');
    expect((await readTranscript(file, null)).tally.recognised).toBe(0);
    await expect(readTranscript(claude.file('missing'), null)).rejects.toThrow();
  });

  it('passes the options on', async () => {
    const file = claude.write(
      [JSON.stringify({ type: 'custom-title', customTitle: 'Search' })],
      'titled',
    );
    expect((await readTranscript(file, null)).tally.title).toBeNull();
    expect((await readTranscript(file, null, { titles: true })).tally.title).toBe('Search');
  });
});
