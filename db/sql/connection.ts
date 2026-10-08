/**
 * Opens the database and hands out the single shared connection.
 *
 * Which driver answers is decided at runtime: the same code runs in the
 * desktop shell and in the browser. Each driver is imported dynamically so the
 * branch not taken costs nothing, and a desktop build aliases the web driver
 * away entirely (SALDO_TARGET in vite.config.ts).
 *
 * On desktop the schema is applied by the Rust shell before the window loads
 * (src-tauri/src/db/schema.rs), so this module leaves it alone there. Only
 * the browser build applies it from here.
 */

import { splitSqlStatements, type SqlDriver } from './driver';
import {
  parseSchemaTables,
  SCHEMA_SQL,
  SCHEMA_VERSION,
  type ExpectedColumn,
  type ExpectedTable
} from './schema';

/**
 * The wasm driver's name inside the OPFS pool. The desktop file is named and
 * placed by the Rust shell.
 */
const DATABASE_FILE = 'saldo.db';

/** True inside the Tauri webview, where the Rust commands are reachable. */
export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

let connection: Promise<SqlDriver> | null = null;

/**
 * The shared connection. Concurrent callers during startup share one promise,
 * so the schema is never applied twice.
 */
export function getDb(): Promise<SqlDriver> {
  if (!connection) {
    connection = open().catch(error => {
      // Let the next caller retry instead of caching a rejected promise forever.
      connection = null;
      throw error;
    });
  }
  return connection;
}

async function open(): Promise<SqlDriver> {
  const driver = await openDriver();
  // Under Tauri the shell has already applied it. Doing it again from here
  // would duplicate the DDL, and once the licence guard is on, READ_ONLY
  // would refuse the CREATE statements and the database would not open.
  if (driver.kind !== 'tauri') await applySchema(driver);
  console.log(`[SQLite] Ready (${driver.kind} driver, schema v${SCHEMA_VERSION})`);
  return driver;
}

async function openDriver(): Promise<SqlDriver> {
  if (isTauriRuntime()) {
    const { TauriSqlDriver } = await import('./driver.tauri');
    return TauriSqlDriver.open();
  }

  const { WebSqlDriver } = await import('./driver.web');
  return WebSqlDriver.open(DATABASE_FILE);
}

/**
 * Creates missing tables and records the schema version.
 *
 * Runs in three phases, and the order matters: tables, then the repair pass,
 * then everything else. An index declared over a column names that column, so
 * building indexes before the repair is what turned a half-built table into a
 * bare "no such column" on startup.
 *
 * Every statement is CREATE ... IF NOT EXISTS, so this is safe on every start.
 * user_version is read first, so a later release can tell an empty database
 * from an old one.
 */
async function applySchema(driver: SqlDriver): Promise<void> {
  const [{ user_version: current }] = await driver.select<{ user_version: number }>(
    'PRAGMA user_version'
  );

  const statements = splitSqlStatements(SCHEMA_SQL);
  const isTable = (sql: string) => /^CREATE TABLE/i.test(sql);

  for (const statement of statements.filter(isTable)) {
    await driver.run(statement);
  }

  await verifySchema(driver);

  for (const statement of statements.filter(sql => !isTable(sql))) {
    await driver.run(statement);
  }

  if (current !== SCHEMA_VERSION) {
    // PRAGMA does not accept bound parameters, and the value is our own constant.
    await driver.run(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  }
}

/**
 * Brings each table into line with the DDL it was created from.
 *
 * CREATE TABLE IF NOT EXISTS is silent when a table already exists in the wrong
 * shape, so applying the schema is no proof the database matches it. A table
 * left half-built by an earlier failure keeps that shape and reports it much
 * later, from whatever query happens to touch the missing piece.
 *
 * Two repairs, in order of how much they disturb: add the missing columns where
 * SQLite allows it, and otherwise rebuild the table around whatever data it
 * already holds.
 */
async function verifySchema(driver: SqlDriver): Promise<void> {
  for (const table of parseSchemaTables()) {
    const info = await driver.select<{ name: string; type: string }>(
      `PRAGMA table_info(${table.name})`
    );

    if (!info.length) {
      // The CREATE in the phase before this one should have handled it, so
      // getting here means that statement failed.
      console.error(`[SQLite] Table ${table.name} is missing`);
      continue;
    }

    const actual = new Map(info.map(column => [column.name, (column.type || '').toUpperCase()]));
    const missing = table.columns.filter(column => !actual.has(column.name));

    // A column of the wrong type is what surfaces later as "datatype mismatch",
    // and no ALTER can change a column's type.
    const mistyped = table.columns.filter(column => {
      const declared = actual.get(column.name);
      return declared !== undefined && column.type !== '' && declared !== column.type;
    });

    if (!missing.length && !mistyped.length) continue;

    const unaddable = missing.filter(column => addableDefinition(column) === null);

    if (mistyped.length || unaddable.length) {
      const reason = mistyped.length
        ? `wrong type on ${mistyped.map(c => c.name).join(', ')}`
        : `cannot add ${unaddable.map(c => c.name).join(', ')} in place`;
      await rebuildTable(driver, table, [...actual.keys()], reason);
      continue;
    }

    for (const column of missing) {
      await driver.run(`ALTER TABLE ${table.name} ADD COLUMN ${addableDefinition(column)}`);
      console.warn(`[SQLite] Repaired ${table.name}: added ${column.name}`);
    }
  }
}

/**
 * Recreates a table with the right shape, carrying over what it already holds.
 *
 * The last resort, for damage ALTER TABLE cannot express: a missing primary key
 * column, or a column declared with the wrong type. Columns the old table and
 * the new one have in common are copied; anything else is left behind, because
 * there is nowhere for it to go.
 *
 * Foreign keys are switched off for the duration. Renaming a table normally
 * rewrites the references to it in other tables, which would quietly repoint
 * every child table at the temporary name.
 */
async function rebuildTable(
  driver: SqlDriver,
  table: ExpectedTable,
  actualColumns: string[],
  reason: string
): Promise<void> {
  const temporary = `${table.name}__superseded`;
  const shared = table.columns
    .map(column => column.name)
    .filter(name => actualColumns.includes(name));

  console.warn(`[SQLite] Rebuilding ${table.name} (${reason})`);

  await driver.run('PRAGMA foreign_keys = OFF');
  await driver.run('PRAGMA legacy_alter_table = ON');

  try {
    await driver.run(`DROP TABLE IF EXISTS ${temporary}`);
    await driver.run(`ALTER TABLE ${table.name} RENAME TO ${temporary}`);
    await driver.run(table.createSql);

    if (shared.length) {
      const columns = shared.join(', ');
      await driver.run(
        `INSERT INTO ${table.name} (${columns}) SELECT ${columns} FROM ${temporary}`
      );
    }

    await driver.run(`DROP TABLE ${temporary}`);
    console.warn(
      `[SQLite] Rebuilt ${table.name}, kept ${shared.length} of ${table.columns.length} columns`
    );
  } finally {
    await driver.run('PRAGMA legacy_alter_table = OFF');
    await driver.run('PRAGMA foreign_keys = ON');
  }
}

/**
 * Rewrites a column definition into one ALTER TABLE will accept, or reports that
 * it cannot be added at all.
 *
 * SQLite refuses to add a primary key or a unique column, and refuses NOT NULL
 * without a default because the existing rows would have nowhere to get a value.
 */
function addableDefinition(column: ExpectedColumn): string | null {
  const definition = column.definition.replace(/\s+/g, ' ').trim();

  if (/PRIMARY KEY|UNIQUE/i.test(definition)) return null;
  if (!/NOT NULL/i.test(definition) || /DEFAULT/i.test(definition)) return definition;

  const fallback = /\b(REAL|INTEGER|NUMERIC)\b/i.test(definition) ? '0' : "''";
  return `${definition} DEFAULT ${fallback}`;
}

/**
 * Installs an already-open driver as the shared connection.
 *
 * Used by the Node-based schema and repository checks, which open SQLite
 * directly instead of going through a worker or the Rust shell.
 */
export async function useDriver(driver: SqlDriver): Promise<void> {
  await applySchema(driver);
  connection = Promise.resolve(driver);
}

/** Drops the shared connection, used by tests and by the reset flow. */
export async function closeDb(): Promise<void> {
  if (!connection) return;
  const driver = await connection.catch(() => null);
  connection = null;
  await driver?.close();
}

/**
 * Empties every table.
 *
 * Used by the factory reset in Settings. It clears rows rather than deleting the
 * file so the schema, and the open connection the UI is still holding, stay
 * valid; migration_log goes too, so a later import starts from a blank slate.
 */
export async function resetDatabase(): Promise<void> {
  const driver = await getDb();

  const tables = await driver.select<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
  );

  await driver.transaction(tables.map(table => ({ sql: `DELETE FROM ${table.name}` })));
  console.warn(`[SQLite] Reset: cleared ${tables.length} tables`);
}
