/**
 * Storage driver contract shared by both SQLite backends.
 *
 * Desktop builds talk to SQLite natively through tauri-plugin-sql, web builds
 * talk to sqlite-wasm running in a worker over OPFS. Every query in the app is
 * written once against this interface using '?' placeholders, so the same SQL
 * runs unchanged on both.
 */

export type SqlValue = string | number | null;

export interface SqlStatement {
  sql: string;
  params?: SqlValue[];
}

export interface SqlDriver {
  /** Which backend actually answered - useful in diagnostics and the UI. */
  readonly kind: 'tauri' | 'web';

  /** Rows of a SELECT, as plain objects keyed by column name. */
  select<T = Record<string, unknown>>(sql: string, params?: SqlValue[]): Promise<T[]>;

  /** A single statement that returns no rows. */
  run(sql: string, params?: SqlValue[]): Promise<void>;

  /**
   * Run several statements as one atomic unit.
   * Used for anything that must not half-apply - posting a journal entry writes
   * the transaction and both account balances, and a partial write there would
   * leave the books unbalanced.
   */
  transaction(statements: SqlStatement[]): Promise<void>;

  /** Raw bytes of the database, for backups and export. */
  serialize(): Promise<Uint8Array>;

  close(): Promise<void>;
}

/**
 * Serializes access to a driver.
 *
 * Both backends are asynchronous, so two overlapping callers could otherwise
 * interleave their statements - fatal for a batch that opened a transaction,
 * because a foreign statement would land inside it. Every driver routes its
 * public methods through this queue.
 */
export class OperationQueue {
  private tail: Promise<unknown> = Promise.resolve();

  run<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.tail.then(operation, operation);
    // Keep the chain alive after a rejection, otherwise one failed statement
    // would poison every later call.
    this.tail = result.catch(() => undefined);
    return result;
  }
}

/**
 * Rewrites '?' placeholders into the numbered form ($1, $2, ...).
 *
 * sqlx, which backs tauri-plugin-sql, documents the numbered form; sqlite-wasm
 * binds positional '?'. Keeping the app on '?' and converting here means one
 * dialect in the source. Quoted literals are skipped so a '?' inside a string
 * is left alone.
 */
export function toNumberedPlaceholders(sql: string): string {
  let out = '';
  let index = 0;
  let quote: string | null = null;

  for (let i = 0; i < sql.length; i++) {
    const char = sql[i];

    if (quote) {
      out += char;
      // '' and "" are escaped quotes inside a literal, not the end of it.
      if (char === quote) {
        if (sql[i + 1] === quote) {
          out += sql[++i];
        } else {
          quote = null;
        }
      }
      continue;
    }

    if (char === "'" || char === '"') {
      quote = char;
      out += char;
      continue;
    }

    out += char === '?' ? `$${++index}` : char;
  }

  return out;
}

/**
 * Splits a DDL script into executable statements.
 *
 * Comments are stripped first. A semicolon inside a comment is not a statement
 * boundary, and treating it as one silently truncated the schema: everything
 * after the first such comment failed to apply, and the missing tables only
 * surfaced later as "no such column" from an unrelated query.
 */
export function splitSqlStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = '';
  let quote: string | null = null;

  for (let i = 0; i < sql.length; i++) {
    const char = sql[i];

    if (quote) {
      current += char;
      if (char === quote) {
        if (sql[i + 1] === quote) {
          current += sql[++i];
        } else {
          quote = null;
        }
      }
      continue;
    }

    if (char === "'" || char === '"') {
      quote = char;
      current += char;
      continue;
    }

    // Line comment: skip to the end of the line.
    if (char === '-' && sql[i + 1] === '-') {
      const newline = sql.indexOf(String.fromCharCode(10), i);
      if (newline === -1) break;
      i = newline;
      current += String.fromCharCode(10);
      continue;
    }

    // Block comment: skip to its terminator.
    if (char === '/' && sql[i + 1] === '*') {
      const end = sql.indexOf('*/', i + 2);
      if (end === -1) break;
      i = end + 1;
      continue;
    }

    if (char === ';') {
      statements.push(current);
      current = '';
      continue;
    }

    current += char;
  }

  statements.push(current);
  return statements.map(statement => statement.trim()).filter(Boolean);
}
