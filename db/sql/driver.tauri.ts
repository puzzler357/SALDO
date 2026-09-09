/**
 * Desktop driver: native SQLite through tauri-plugin-sql.
 *
 * The database is a real file in the app data directory, so it can be copied,
 * backed up and inspected with any SQLite tool - the reason the desktop build
 * does not simply reuse the wasm driver.
 */

import Database from '@tauri-apps/plugin-sql';
import {
  OperationQueue,
  toNumberedPlaceholders,
  type SqlDriver,
  type SqlStatement,
  type SqlValue
} from './driver';

export class TauriSqlDriver implements SqlDriver {
  readonly kind = 'tauri' as const;

  private readonly queue = new OperationQueue();

  private constructor(
    private readonly db: Database,
    private readonly path: string
  ) {}

  static async open(filename: string): Promise<TauriSqlDriver> {
    // A 'sqlite:' path without a leading slash resolves inside the app data
    // directory, which is what we want: per-user, survives updates.
    const path = `sqlite:${filename}`;
    const db = await Database.load(path);
    const driver = new TauriSqlDriver(db, path);
    await driver.db.execute('PRAGMA foreign_keys = ON');
    return driver;
  }

  select<T>(sql: string, params: SqlValue[] = []): Promise<T[]> {
    return this.queue.run(() => this.db.select<T[]>(toNumberedPlaceholders(sql), params));
  }

  run(sql: string, params: SqlValue[] = []): Promise<void> {
    return this.queue.run(async () => {
      await this.db.execute(toNumberedPlaceholders(sql), params);
    });
  }

  transaction(statements: SqlStatement[]): Promise<void> {
    // The plugin exposes no interactive transaction, so the boundaries are sent
    // as statements. The queue guarantees nothing else slips in between them.
    return this.queue.run(async () => {
      await this.db.execute('BEGIN');
      try {
        for (const statement of statements) {
          await this.db.execute(
            toNumberedPlaceholders(statement.sql),
            statement.params ?? []
          );
        }
        await this.db.execute('COMMIT');
      } catch (error) {
        await this.db.execute('ROLLBACK');
        throw error;
      }
    });
  }

  async serialize(): Promise<Uint8Array> {
    // Reading the file through the fs plugin would need extra permissions, and
    // on desktop the file itself is the backup - callers copy it instead.
    throw new Error(
      '[SQLite] serialize() is web-only; on desktop copy the database file directly'
    );
  }

  async close(): Promise<void> {
    await this.queue.run(() => this.db.close(this.path));
  }
}
