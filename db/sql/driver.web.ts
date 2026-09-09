/**
 * Web driver: RPC client for the sqlite-wasm worker.
 */

import {
  OperationQueue,
  type SqlDriver,
  type SqlStatement,
  type SqlValue
} from './driver';

interface PendingCall {
  resolve: (value: any) => void;
  reject: (error: Error) => void;
}

export class WebSqlDriver implements SqlDriver {
  readonly kind = 'web' as const;

  private readonly worker: Worker;
  private readonly queue = new OperationQueue();
  private readonly pending = new Map<number, PendingCall>();
  private nextId = 1;

  private constructor(worker: Worker) {
    this.worker = worker;
    this.worker.onmessage = event => {
      const { id, ok, result, error } = event.data;
      const call = this.pending.get(id);
      if (!call) return;
      this.pending.delete(id);
      ok ? call.resolve(result) : call.reject(new Error(error));
    };
    this.worker.onerror = event => {
      // The worker died; nothing will ever answer the calls still in flight.
      const failure = new Error(`[SQLite worker] ${event.message}`);
      this.pending.forEach(call => call.reject(failure));
      this.pending.clear();
    };
  }

  static async open(filename: string): Promise<WebSqlDriver> {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), {
      type: 'module',
      name: 'gas-sqlite'
    });
    const driver = new WebSqlDriver(worker);
    await driver.call('open', { filename });
    return driver;
  }

  private call(method: string, payload: Record<string, unknown> = {}): Promise<any> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ id, method, ...payload });
    });
  }

  select<T>(sql: string, params: SqlValue[] = []): Promise<T[]> {
    return this.queue.run(() => this.call('select', { sql, params }));
  }

  run(sql: string, params: SqlValue[] = []): Promise<void> {
    return this.queue.run(() => this.call('run', { sql, params }));
  }

  transaction(statements: SqlStatement[]): Promise<void> {
    return this.queue.run(() => this.call('transaction', { statements }));
  }

  exec(sql: string): Promise<void> {
    return this.queue.run(() => this.call('exec', { sql }));
  }

  serialize(): Promise<Uint8Array> {
    return this.queue.run(() => this.call('serialize'));
  }

  async close(): Promise<void> {
    await this.queue.run(() => this.call('close'));
    this.worker.terminate();
  }
}
