import { open } from 'node:fs/promises';
import { emptyTally, readLine, type Tally, type TallyOptions } from './tally.js';

/** How far a transcript has been read, and what was found up to there. */
export interface ReadState {
  /** The number of bytes read. Reading goes on from here. */
  offset: number;
  tally: Tally;
}

const CHUNK = 1024 * 1024;
const NEWLINE = 0x0a;

/**
 * Reads a transcript from where the last reading stopped, and returns
 * where this one stopped. Only whole lines are read: a line that Claude
 * Code is still writing is left for the next time.
 *
 * A file that became shorter was rewritten, so it is read from the start.
 * The file is opened for reading only.
 */
export async function readTranscript(
  file: string,
  from: ReadState | null,
  options: TallyOptions = {},
): Promise<ReadState> {
  const handle = await open(file, 'r');
  try {
    const { size } = await handle.stat();
    const fresh = from === null || from.offset > size;
    const tally = fresh ? emptyTally() : structuredClone(from.tally);
    let offset = fresh ? 0 : from.offset;

    const buffer = Buffer.allocUnsafe(CHUNK);
    let carry: Buffer[] = [];
    let position = offset;
    while (position < size) {
      const { bytesRead } = await handle.read(buffer, 0, CHUNK, position);
      if (bytesRead === 0) break;
      let start = 0;
      for (;;) {
        const end = buffer.indexOf(NEWLINE, start);
        if (end === -1 || end >= bytesRead) break;
        const piece = buffer.subarray(start, end);
        const line = carry.length === 0 ? piece : Buffer.concat([...carry, piece]);
        carry = [];
        readLine(tally, line.toString('utf8'), options);
        start = end + 1;
        offset = position + start;
      }
      if (start < bytesRead) carry.push(Buffer.from(buffer.subarray(start, bytesRead)));
      position += bytesRead;
    }
    return { offset, tally };
  } finally {
    await handle.close();
  }
}
