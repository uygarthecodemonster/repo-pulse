import { describe, expect, it } from 'vitest';
import { NAME_MAX, text } from './text.js';

describe('text', () => {
  it('keeps a plain name as it is', () => {
    expect(text('Payments retry', NAME_MAX)).toBe('Payments retry');
  });

  it('puts a text on one line, and drops the white space at its ends', () => {
    expect(text('  first\nsecond\r\nthird\tfourth\u2028fifth\u2029sixth\u0085end  ', 200)).toBe(
      'first second third fourth fifth sixth end',
    );
  });

  it('drops control characters, the ones that turn text around and the ones of no width', () => {
    const hidden = [
      '\u0000',
      '\u0007',
      '\u001b[31m',
      '\u007f',
      '\u0090',
      '\u200b',
      '\u200c',
      '\u200d',
      '\u200e',
      '\u200f',
      '\u202a',
      '\u202e',
      '\u2060',
      '\u2066',
      '\u2069',
      '\ufeff',
      '\u061c',
      '\u00ad',
      '\u034f',
      '\u115f',
      '\u1160',
      '\u180e',
      '\u3164',
      '\uffa0',
      '\ufff9',
      '\ufffb',
      '\u{e0000}',
      '\u{e007f}',
    ];
    for (const character of hidden) {
      expect(text(`safe${character}name`, 80)).toBe(
        character === '\u001b[31m' ? 'safe[31mname' : 'safename',
      );
    }
    // A name that reads backwards on the page reads forwards once the mark is gone.
    expect(text('invoice\u202Efdp.exe', 80)).toBe('invoicefdp.exe');
    // A text hidden in tag characters is gone with them.
    const tagged = Array.from('ignore', (letter) =>
      String.fromCodePoint(0xe0000 + letter.charCodeAt(0)),
    ).join('');
    expect(text(`lead${tagged}`, 80)).toBe('lead');
  });

  it('writes the same letters the same way', () => {
    const composed = 'caf\u00e9';
    const decomposed = 'cafe\u0301';
    expect(text(decomposed, 80)).toBe(composed);
    // Also when a hidden character stood between the letter and its accent.
    expect(text('cafe\u200b\u0301', 80)).toBe(composed);
  });

  it('cuts a long text at its limit, in whole characters', () => {
    expect(text('a'.repeat(500), NAME_MAX)).toHaveLength(NAME_MAX);
    expect(text('word '.repeat(10), 12)).toBe('word word wo');
    // A cut that would split an emoji in two keeps it whole or leaves it out.
    const cut = text(`${'a'.repeat(9)}\u{1F600}b`, 10);
    expect(cut).toBe(`${'a'.repeat(9)}\u{1F600}`);
    expect(text('nine char  more', 10)).toBe('nine char');
  });

  it('gives nothing for a text of nothing but white space and hidden characters', () => {
    expect(text(' \u200b\n\u202e ', 80)).toBe('');
  });
});
