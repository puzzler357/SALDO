/**
 * Desktop driver: the Rust shell's own db_* commands.
 *
 * The database is a real file in the app data directory, so it can be copied,
 * backed up and inspected with any SQLite tool - the reason the desktop build
 * does not simply reuse the wasm driver.
 *
 * The connection lives in Rust (src-tauri/src/db/), which opens the file,
 * applies the schema and decides which statements may write. This side only
 * forwards statements: whatever it chose not to send, a modified bundle could
 * send anyway, so the decision cannot live here.
 */

import { invoke } from '@tauri-apps/api/core';
import { OperationQueue, type SqlDriver, type SqlStatement, type SqlValue } from './driver';

export class TauriSqlDriver implements SqlDriver {
  readonly kind = 'tauri' as const;

  private readonly queue = new OperationQueue();

  private constructor() {}

  /**
   * Nothing to open: Rust opened the database before the window loaded. The
   * first query is what surfaces a failure to open, with the reason.
   */
  static async open(): Promise<TauriSqlDriver> {
    const driver = new TauriSqlDriver();
    await driver.select('SELECT 1');
    return driver;
  }

  select<T>(sql: string, params: SqlValue[] = []): Promise<T[]> {
    return this.queue.run(() => invoke<T[]>('db_select', { sql, params }));
  }

  run(sql: string, params: SqlValue[] = []): Promise<void> {
    return this.queue.run(() => invoke<void>('db_execute', { sql, params }));
  }

  transaction(statements: SqlStatement[]): Promise<void> {
    // One call, one transaction in Rust: nothing else can land between the
    // statements, and a failure rolls back all of them.
    return this.queue.run(() =>
      invoke<void>('db_transaction', {
        statements: statements.map(({ sql, params }) => ({ sql, params: params ?? [] }))
      })
    );
  }

  async serialize(): Promise<Uint8Array> {
    // A consistent copy made with VACUUM INTO: in WAL mode the file on disk
    // alone may miss the latest commits.
    const bytes = await this.queue.run(() => invoke<ArrayBuffer>('db_serialize'));
    return new Uint8Array(bytes);
  }

  async close(): Promise<void> {
    // The connection belongs to the shell and lives as long as the app does.
  }
}
