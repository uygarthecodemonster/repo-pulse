import { describe, expect, it } from 'vitest';
import { paintFor, plain } from './paint.js';
import { table, type Column } from './table.js';

interface Row {
  name: string;
  count: number;
  note: string;
}

const ROWS: Row[] = [
  { name: 'harbor-web', count: 2, note: 'Migrate the checkout form to server actions' },
  { name: 'quillmark', count: 12, note: 'Cache templates' },
];

const COLUMNS: Column<Row>[] = [
  { head: 'Repository', cell: (row) => row.name },
  { head: 'N', cell: (row) => String(row.count), right: true },
  { head: 'What', cell: (row) => row.note, flexible: true },
];

describe('table', () => {
  it('makes every column as wide as its longest cell, with numbers on the right', () => {
    expect(table(ROWS, COLUMNS, { width: 100 })).toEqual([
      'Repository   N  What',
      'harbor-web   2  Migrate the checkout form to server actions',
      'quillmark   12  Cache templates',
    ]);
  });

  it('cuts the flexible column short when the terminal is narrow', () => {
    const lines = table(ROWS, COLUMNS, { width: 40 });
    expect(lines[1]).toBe('harbor-web   2  Migrate the checkout fo…');
    expect(Math.max(...lines.map((line) => line.length))).toBe(40);
    // The other row is short enough to stay whole.
    expect(lines[2]).toBe('quillmark   12  Cache templates');
  });

  it('stops cutting at a width that can still be read, and never cuts a fixed column', () => {
    const lines = table(ROWS, COLUMNS, { width: 10 });
    expect(lines[1]).toBe('harbor-web   2  Migrate the…');
  });

  it('paints a cell after it is cut, and leaves the space around it alone', () => {
    const marked: Column<Row>[] = [
      { head: 'Repository', cell: (row) => row.name, paint: (text) => `<${text}>` },
      { head: 'N', cell: (row) => String(row.count), right: true, paint: (text) => `<${text}>` },
    ];
    expect(table(ROWS, marked, { width: 100, head: (text) => text.toUpperCase() })).toEqual([
      'REPOSITORY   N',
      '<harbor-web>   <2>',
      '<quillmark>   <12>',
    ]);
  });

  it('counts an accent or a symbol as one character', () => {
    const lines = table([{ name: 'café ✓', count: 1, note: '' }], COLUMNS, { width: 100 });
    expect(lines[1]).toBe('café ✓      1');
  });

  it('takes out anything that could steer the terminal', () => {
    const lines = table([{ name: 'evil\u001b[2Jname\u0007', count: 1, note: '' }], COLUMNS, {
      width: 100,
    });
    expect(lines[1]).toBe('evil [2Jname   1');
  });

  it('is only a header when there are no rows', () => {
    expect(table([], COLUMNS, { width: 100 })).toEqual(['Repository  N  What']);
  });
});

describe('paint', () => {
  it('returns the text as it is when there is no colour', () => {
    const paint = paintFor(false);
    expect(paint.bold('a')).toBe('a');
    expect(paint.red('a')).toBe('a');
    expect(paint.link('Open run', 'https://github.com/x')).toBe('Open run');
  });

  it('wraps the text in the terminal codes when there is', () => {
    const paint = paintFor(true);
    expect(paint.bold('a')).toBe('\u001b[1ma\u001b[22m');
    expect(paint.dim('a')).toBe('\u001b[2ma\u001b[22m');
    expect(paint.red('a')).toBe('\u001b[31ma\u001b[39m');
    expect(paint.yellow('a')).toBe('\u001b[33ma\u001b[39m');
    expect(paint.green('a')).toBe('\u001b[32ma\u001b[39m');
    expect(paint.red('')).toBe('');
  });

  it('makes a link only of a web address', () => {
    const paint = paintFor(true);
    expect(paint.link('Open run', 'https://github.com/tidewater/harbor-api/actions/runs/1')).toBe(
      '\u001b]8;;https://github.com/tidewater/harbor-api/actions/runs/1\u001b\\Open run\u001b]8;;\u001b\\',
    );
    expect(paint.link('Open in editor', 'vscode://file/home/rowan/code')).toBe('Open in editor');
    expect(paint.link('Copy', 'git push -u origin feat/x')).toBe('Copy');
    expect(paint.link('Open', 'https://example.com/\u001b]8;;x')).toBe('Open');
  });

  it('replaces control characters with spaces', () => {
    expect(plain('a\tb\u001bc\u009bd')).toBe('a b c d');
  });
});
