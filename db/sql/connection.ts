/**
 * Opens the database and hands out the single shared connection.
 *
 * Which driver answers is decided at runtime, not at build time: the same
 * bundle is loaded by the desktop shell and by the browser. Each driver is
 * imported dynamically so the branch that is not taken costs nothing - the
 * browser never downloads the Tauri plugin, and the desktop build never pulls
 * in the wasm payload.
 */

import type { SqlDriver } from './driver';
import { SCHEMA_SQL, SCHEMA_VERSION } from './schema';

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
 * Every statement is CREATE ... IF NOT EXISTS, so this is safe to run on every
 * start. user_version is what later releases will branch on when a column has
 * to change; it is deliberately read before the DDL runs so a future upgrade
 * can tell an empty database from an old one.
 */
async function applySchema(driver: SqlDriver): Promise<void> {
  const [{ user_version: current }] = await driver.select<{ user_version: number }>(
    'PRAGMA user_version'
  );

  await driver.exec(SCHEMA_SQL);

  if (current !== SCHEMA_VERSION) {
    // PRAGMA does not accept bound parameters, and the value is our own constant.
    await driver.run(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  }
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
