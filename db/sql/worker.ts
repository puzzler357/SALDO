/**
 * SQLite worker for web builds.
 *
 * sqlite-wasm runs here rather than on the main thread for two reasons: reports
 * scan the whole journal and would otherwise freeze the UI, and the OPFS access
 * handles this VFS relies on are cleanest to own from a single thread.
 *
 * The SAHPool VFS is used instead of the default OPFS one because it needs no
 * COOP/COEP headers - the app is served as a plain static bundle and by a dev
 * server we do not control.
 */

import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import type { SqlStatement, SqlValue } from './driver';

type WorkerRequest =
  | { id: number; method: 'open'; filename: string }
  | { id: number; method: 'select'; sql: string; params: SqlValue[] }
  | { id: number; method: 'run'; sql: string; params: SqlValue[] }
  | { id: number; method: 'transaction'; statements: SqlStatement[] }
  | { id: number; method: 'exec'; sql: string }
  | { id: number; method: 'serialize' }
  | { id: number; method: 'close' };

let sqlite3: Awaited<ReturnType<typeof sqlite3InitModule>> | null = null;
let db: any = null;

function requireDb() {
  if (!db) {
    throw new Error('[SQLite worker] Database is not open');
  }
  return db;
}

async function open(filename: string) {
  if (db) return;

  sqlite3 = await sqlite3InitModule();

  const pool = await (sqlite3 as any).installOpfsSAHPoolVfs({
    name: 'gas-sqlite-pool',
    // Each slot is one database-sized file. The app needs the main database, its
    // journal and some headroom for VACUUM INTO when exporting a backup.
    initialCapacity: 8
  });

  db = new pool.OpfsSAHPoolDb(filename);

  // Enforced per connection, not stored in the file, so it has to be set on
  // every open or the child rows of an invoice could outlive their parent.
  db.exec('PRAGMA foreign_keys = ON');
}

function select(sql: string, params: SqlValue[]) {
  return requireDb().exec({
    sql,
    bind: params,
    rowMode: 'object',
    returnValue: 'resultRows'
  });
}

function run(sql: string, params: SqlValue[]) {
  requireDb().exec({ sql, bind: params });
}

function transaction(statements: SqlStatement[]) {
  const handle = requireDb();
  handle.exec('BEGIN');
  try {
    for (const statement of statements) {
      handle.exec({ sql: statement.sql, bind: statement.params ?? [] });
    }
    handle.exec('COMMIT');
  } catch (error) {
    handle.exec('ROLLBACK');
    throw error;
  }
}

function serialize(): Uint8Array {
  return (sqlite3 as any).capi.sqlite3_js_db_export(requireDb());
}

async function handle(request: WorkerRequest): Promise<unknown> {
  switch (request.method) {
    case 'open':
      return open(request.filename);
    case 'select':
      return select(request.sql, request.params);
    case 'run':
      return run(request.sql, request.params);
    case 'transaction':
      return transaction(request.statements);
    case 'exec':
      return requireDb().exec(request.sql);
    case 'serialize':
      return serialize();
    case 'close':
      requireDb().close();
      db = null;
      return undefined;
  }
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const { id } = event.data;
  try {
    const result = await handle(event.data);
    self.postMessage({ id, ok: true, result });
  } catch (error) {
    // Errors do not survive structured cloning intact, so send the parts that matter.
    self.postMessage({
      id,
      ok: false,
      error: error instanceof Error ? error.message : String(error)
    });
  }
};
