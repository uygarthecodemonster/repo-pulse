import { plain } from './paint.js';

export interface Column<Row> {
  head: string;
  cell: (row: Row) => string;
  /** Numbers line up on the right. */
  right?: boolean;
  /** This column gives way first when the terminal is too narrow. */
  flexible?: boolean;
  /** Colour or a link, added after the text has been cut to fit. */
  paint?: (text: string, row: Row) => string;
}

export interface TableOptions {
  /** The width of the terminal, in characters. */
  width: number;
  /** Styles the header row. */
  head?: (text: string) => string;
}

const GAP = '  ';
const NARROWEST = 12;

/** Counted in characters, not in the units a string is stored in, so an accent or a symbol is one. */
const chars = (text: string) => Array.from(text);
const length = (text: string) => chars(text).length;

function cut(text: string, width: number): string {
  return length(text) <= width
    ? text
    : `${chars(text)
        .slice(0, Math.max(0, width - 1))
        .join('')}…`;
}

/**
 * Lays rows out as a table that fits the terminal: every column as wide as
 * its longest cell, and when that is too wide the flexible ones are cut
 * short with an ellipsis, the widest first.
 */
export function table<Row>(
  rows: readonly Row[],
  columns: readonly Column<Row>[],
  { width, head = (text) => text }: TableOptions,
): string[] {
  const cells = rows.map((row) => columns.map((column) => plain(column.cell(row))));
  const widths = columns.map((column, at) =>
    Math.max(length(column.head), ...cells.map((line) => length(line[at] ?? ''))),
  );

  const total = () =>
    widths.reduce((sum, value) => sum + value, 0) + GAP.length * (widths.length - 1);
  while (total() > width) {
    const widest = columns
      .map((column, at) => ({ at, flexible: column.flexible === true, width: widths[at] ?? 0 }))
      .filter((entry) => entry.flexible && entry.width > NARROWEST)
      .sort((a, b) => b.width - a.width)[0];
    if (widest === undefined) break;
    widths[widest.at] = widest.width - 1;
  }

  const line = (texts: readonly string[], paint: (text: string, at: number) => string) =>
    columns
      .map((column, at) => {
        const text = cut(texts[at] ?? '', widths[at] ?? 0);
        const space = ' '.repeat(Math.max(0, (widths[at] ?? 0) - length(text)));
        // The space around a cell is not part of it, so a link or a colour ends where the text ends.
        return column.right === true ? space + paint(text, at) : paint(text, at) + space;
      })
      .join(GAP)
      .trimEnd();

  return [
    line(
      columns.map((column) => column.head),
      (text) => head(text),
    ),
    ...cells.map((texts, index) =>
      line(texts, (text, at) => {
        const row = rows[index];
        const paint = columns[at]?.paint;
        return paint === undefined || row === undefined ? text : paint(text, row);
      }),
    ),
  ];
}
