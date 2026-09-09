/**
 * Opens the database and hands out the single shared connection.
 *
 * Which driver answers is decided at runtime, not at build time: the same
 * bundle is loaded by the desktop shell and by the browser. Each driver is
 * imported dynamically so the branch that is not taken costs nothing - the
 * browser never downloads the Tauri plugin, and the desktop build never pulls
 * in the wasm payload.
 */

import { splitSqlStatements, type SqlDriver } from './driver';
import { parseSchemaTables, SCHEMA_SQL, SCHEMA_VERSION, type ExpectedColumn } from './schema';

/**
 * Relative on purpose. tauri-plugin-sql resolves it inside the app data
 * directory, and the wasm driver treats it as a name inside the OPFS pool.
 */
const DATABASE_FILE = 'gas.db';

/** True inside the Tauri webview, where the native plugin is reachable. */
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
  await applySchema(driver);
  console.log(`[SQLite] Ready (${driver.kind} driver, schema v${SCHEMA_VERSION})`);
  return driver;
}

async function openDriver(): Promise<SqlDriver> {
  if (isTauriRuntime()) {
    const { TauriSqlDriver } = await import('./driver.tauri');
    return TauriSqlDriver.open(DATABASE_FILE);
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
 * Checks the tables against the DDL and adds back anything missing.
 *
 * CREATE TABLE IF NOT EXISTS does nothing when a table is already there, whatever
 * shape it is in, so a database left half-built by an earlier failure would keep
 * that shape and report it much later as "no such column" from some unrelated
 * query. Repairing it here means the fix arrives with the release rather than
 * requiring the user to throw the database away.
 */
async function verifySchema(driver: SqlDriver): Promise<void> {
  for (const table of parseSchemaTables()) {
    const info = await driver.select<{ name: string }>(`PRAGMA table_info(${table.name})`);

    if (!info.length) {
      // The CREATE above should have handled this, so reaching here means the
      // statement itself failed and the caller needs to know.
      console.error(`[SQLite] Table ${table.name} is missing`);
      continue;
    }

    const existing = new Set(info.map(column => column.name));
    const missing = table.columns.filter(column => !existing.has(column.name));

    for (const column of missing) {
      const definition = addableDefinition(column);

      if (!definition) {
        console.error(
          `[SQLite] ${table.name}.${column.name} is missing and cannot be added in place`
        );
        continue;
      }

      await driver.run(`ALTER TABLE ${table.name} ADD COLUMN ${definition}`);
      console.warn(`[SQLite] Repaired ${table.name}: added ${column.name}`);
    }
  }
}

/**
 * Rewrites a column definition into one ALTER TABLE will accept.
 *
 * SQLite refuses to add a primary key, and refuses NOT NULL without a default
 * because the existing rows would have nowhere to get a value from.
 */
function addableDefinition(column: ExpectedColumn): string | null {
  const definition = column.definition.replace(/\s+/g, ' ').trim();

  if (/PRIMARY KEY|UNIQUE/i.test(definition)) return null;
  if (!/NOT NULL/i.test(definition) || /DEFAULT/i.test(definition)) return definition;

  const fallback = /(REAL|INTEGER|NUMERIC)/i.test(definition) ? '0' : "''";
  return `${definition} DEFAULT ${fallback}`;
}

/**
 * Installs an already-open driver as the shared connection.
 *
 * Used by the Node-based schema and repository checks, which open SQLite
 * directly instead of going through a worker or the Tauri plugin.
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
