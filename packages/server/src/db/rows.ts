/** A row as SQLite returns it. */
export type Row = Record<string, unknown>;

/** A text column, or null when it is NULL or holds something else. */
export function text(row: Row, column: string): string | null {
  const value = row[column];
  return typeof value === 'string' ? value : null;
}

/** A number column, or null when it is NULL or holds something else. */
export function number(row: Row, column: string): number | null {
  const value = row[column];
  return typeof value === 'number' ? value : null;
}

/** A column that holds 0 or 1. */
export function flag(row: Row, column: string): boolean {
  return row[column] === 1;
}

/** Runs a function inside one transaction: all of it is stored, or none of it. */
export function inTransaction<T>(db: { exec: (sql: string) => void }, work: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
