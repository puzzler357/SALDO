/**
 * SQLite schema.
 *
 * Two conventions run through it:
 *
 * - Columns are snake_case, TypeScript stays camelCase; the repositories map
 *   between them. Mixing quoted camelCase identifiers into SQL is a constant
 *   source of typos.
 * - Nested arrays that localStorage kept inline (invoice lines, BOM components,
 *   per-warehouse stock) become child tables. Being able to sum and join them is
 *   the whole point of moving off a key-value store.
 *
 * Foreign keys are declared only where this schema owns both sides - a line
 * belongs to its document. Links like transactions.debit_account_id are left
 * unconstrained on purpose: the data arriving from localStorage was never
 * validated, and a hard constraint would abort the import on the first dangling
 * reference instead of bringing the books over.
 */

import SCHEMA_SQL from './schema.sql?raw';

/**
 * The DDL lives in schema.sql so there is exactly one copy of it: the desktop
 * shell compiles the same file into the Rust binary with include_str!, and two
 * copies would drift apart silently on the first schema change. The version is
 * read from a marker comment in that file for the same reason.
 */
export { SCHEMA_SQL };

export const SCHEMA_VERSION = readSchemaVersion(SCHEMA_SQL);

function readSchemaVersion(sql: string): number {
  const match = /^--\s*schema_version:\s*(\d+)\s*$/m.exec(sql);
  if (!match) throw new Error('[SQLite] schema.sql has no "-- schema_version: N" marker');
  return Number(match[1]);
}

export interface ExpectedColumn {
  name: string;
  /** The column definition exactly as it appears in the DDL. */
  definition: string;
  /** Declared type, upper-cased, for comparison against PRAGMA table_info. */
  type: string;
}

export interface ExpectedTable {
  name: string;
  columns: ExpectedColumn[];
  /** The CREATE statement itself, used when a table has to be rebuilt. */
  createSql: string;
}

/**
 * Reads the table shapes back out of the DDL above.
 *
 * CREATE TABLE IF NOT EXISTS is silent when a table already exists with the
 * wrong shape, so applying the schema is not by itself proof that the database
 * matches it. Deriving the expectation from the same text that creates the
 * tables keeps the check from drifting away from what it checks.
 */
export function parseSchemaTables(sql: string = SCHEMA_SQL): ExpectedTable[] {
  const tables: ExpectedTable[] = [];
  const tablePattern = /CREATE TABLE IF NOT EXISTS (\w+)\s*\(([\s\S]*?)\n\);/g;

  for (const match of sql.matchAll(tablePattern)) {
    const [statement, name, body] = match;
    tables.push({
      name,
      columns: parseColumns(body),
      // Without the trailing semicolon: statements are executed one at a time.
      createSql: statement.replace(/;\s*$/, '')
    });
  }

  return tables;
}

function parseColumns(body: string): ExpectedColumn[] {
  const columns: ExpectedColumn[] = [];
  let current = '';
  let depth = 0;

  const flush = () => {
    const definition = current.trim();
    current = '';
    if (!definition) return;

    // Table-level clauses are not columns.
    if (/^(PRIMARY KEY|FOREIGN KEY|UNIQUE|CHECK|CONSTRAINT)\b/i.test(definition)) return;

    const [name, type = ''] = definition.split(/\s+/);
    if (name) columns.push({ name, definition, type: type.toUpperCase() });
  };

  // A `--` comment inside the table body is skipped whole. Without this a
  // comment between two columns was split on its own commas, and the fragments
  // became phantom columns: the repair then tried
  // `ALTER TABLE t ADD COLUMN -- note`, which SQLite rejects as incomplete.
  for (let i = 0; i < body.length; i++) {
    const char = body[i];

    if (char === '-' && body[i + 1] === '-') {
      const newline = body.indexOf('\n', i);
      if (newline === -1) break;
      i = newline;
      continue;
    }

    if (char === '(') depth++;
    if (char === ')') depth--;
    // Commas inside a nested paren list belong to that list, not to the column list.
    if (char === ',' && depth === 0) {
      flush();
      continue;
    }
    current += char;
  }
  flush();

  return columns;
}
