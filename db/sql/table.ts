/**
 * Generic CRUD over one flat table.
 *
 * Entities whose shape is a plain record - accounts, transactions, employees and
 * most of the rest - need nothing beyond this. The few with child collections
 * (invoices, bills, purchase orders, BOMs, inventory) compose it with their own
 * queries in repositories.ts.
 */

import { getDb } from './connection';
import type { SqlStatement, SqlValue } from './driver';
import { buildUpdate, buildUpsert, fromRow, toRow, toSnakeCase, type TableShape } from './mapping';

export interface Identified {
  id: string;
}

export class SqlTable<T extends Identified> {
  constructor(
    readonly name: string,
    private readonly shape: TableShape,
    /** Default ordering, as a column list. Keeps list screens stable. */
    private readonly defaultOrder?: string
  ) {}

  private get orderClause(): string {
    return this.defaultOrder ? ` ORDER BY ${this.defaultOrder}` : '';
  }

  async getAll(): Promise<T[]> {
    const db = await getDb();
    const rows = await db.select(`SELECT * FROM ${this.name}${this.orderClause}`);
    return rows.map(row => fromRow<T>(row as Record<string, any>, this.shape));
  }

  async getById(id: string): Promise<T | undefined> {
    const db = await getDb();
    const rows = await db.select(`SELECT * FROM ${this.name} WHERE id = ?`, [id]);
    return rows.length ? fromRow<T>(rows[0] as Record<string, any>, this.shape) : undefined;
  }

  /** Rows matching one column, e.g. every transaction of a project. */
  async getBy(field: string, value: SqlValue): Promise<T[]> {
    const db = await getDb();
    const rows = await db.select(
      `SELECT * FROM ${this.name} WHERE ${toSnakeCase(field)} = ?${this.orderClause}`,
      [value]
    );
    return rows.map(row => fromRow<T>(row as Record<string, any>, this.shape));
  }

  async count(): Promise<number> {
    const db = await getDb();
    const rows = await db.select<{ total: number }>(`SELECT count(*) AS total FROM ${this.name}`);
    return rows[0]?.total ?? 0;
  }

  /** Insert or overwrite one entity. */
  async put(entity: T): Promise<void> {
    const db = await getDb();
    const { sql, params } = buildUpsert(this.name, toRow(entity, this.shape));
    await db.run(sql, params);
  }

  /**
   * Replace the whole table contents in one transaction.
   *
   * This is what the migrated contexts use when they persist their state array,
   * mirroring how they previously wrote a whole localStorage key - either every
   * row lands or none does.
   */
  async replaceAll(entities: T[]): Promise<void> {
    const db = await getDb();
    await db.transaction([
      { sql: `DELETE FROM ${this.name}` },
      ...entities.map(entity => buildUpsert(this.name, toRow(entity, this.shape)))
    ]);
  }

  /** Insert many rows without clearing the table. */
  async putMany(entities: T[]): Promise<void> {
    if (!entities.length) return;
    const db = await getDb();
    await db.transaction(entities.map(entity => buildUpsert(this.name, toRow(entity, this.shape))));
  }

  /** Update only the given fields. */
  async update(id: string, changes: Partial<T>): Promise<void> {
    const fields = Object.keys(changes).filter(field => this.shape.fields.includes(field));
    if (!fields.length) return;

    const row = toRow(changes as Record<string, any>, { ...this.shape, fields });
    const db = await getDb();
    const { sql, params } = buildUpdate(this.name, id, row);
    await db.run(sql, params);
  }

  async delete(id: string): Promise<void> {
    const db = await getDb();
    await db.run(`DELETE FROM ${this.name} WHERE id = ?`, [id]);
  }

  async clear(): Promise<void> {
    const db = await getDb();
    await db.run(`DELETE FROM ${this.name}`);
  }

  /** Statement form of put(), for callers composing a larger transaction. */
  upsertStatement(entity: T): SqlStatement {
    return buildUpsert(this.name, toRow(entity, this.shape));
  }
}
