/**
 * Repository for documents that own a list of lines.
 *
 * Invoices, bills and purchase orders all have the same shape: a header row plus
 * an ordered collection of items in a child table. Loading them naively is the
 * classic N+1 - one query for the headers and one per document for its lines -
 * so the whole collection is fetched in a second query and grouped in memory.
 *
 * Line order is not a property of a SQL table, so it is stored explicitly in a
 * position column; without it a re-read could reorder the lines of an invoice.
 */

import { getDb } from './connection';
import type { SqlStatement } from './driver';
import { buildUpsert, fromRow, toRow, type TableShape } from './mapping';
import type { Identified } from './table';
import { SqlTable } from './table';

export class DocumentTable<T extends Identified, C extends Identified> {
  private readonly header: SqlTable<T>;

  constructor(
    private readonly tableName: string,
    private readonly headerShape: TableShape,
    private readonly itemTable: string,
    /** Column in the child table pointing back at the header, e.g. invoice_id. */
    private readonly foreignKey: string,
    private readonly itemShape: TableShape,
    /** Field holding the lines on the entity, e.g. 'items'. */
    private readonly collection: string,
    defaultOrder?: string
  ) {
    this.header = new SqlTable<T>(tableName, headerShape, defaultOrder);
  }

  async getAll(): Promise<T[]> {
    const headers = await this.header.getAll();
    if (!headers.length) return [];

    const db = await getDb();
    const itemRows = await db.select(
      `SELECT * FROM ${this.itemTable} ORDER BY ${this.foreignKey}, position`
    );

    const byDocument = new Map<string, C[]>();
    for (const row of itemRows as Record<string, any>[]) {
      const key = row[this.foreignKey];
      const items = byDocument.get(key);
      const item = fromRow<C>(row, this.itemShape);
      items ? items.push(item) : byDocument.set(key, [item]);
    }

    return headers.map(header => ({
      ...header,
      [this.collection]: byDocument.get(header.id) ?? []
    })) as T[];
  }

  async getById(id: string): Promise<T | undefined> {
    const header = await this.header.getById(id);
    if (!header) return undefined;

    const db = await getDb();
    const rows = await db.select(
      `SELECT * FROM ${this.itemTable} WHERE ${this.foreignKey} = ? ORDER BY position`,
      [id]
    );

    return {
      ...header,
      [this.collection]: (rows as Record<string, any>[]).map(row => fromRow<C>(row, this.itemShape))
    } as T;
  }

  /**
   * Writes the header and replaces its lines atomically.
   *
   * Lines are deleted and re-inserted rather than diffed: an edited document can
   * drop, add and reorder lines at once, and a half-applied diff would leave the
   * document total disagreeing with the sum of its lines.
   */
  async put(document: T): Promise<void> {
    const db = await getDb();
    await db.transaction(this.putStatements(document));
  }

  async replaceAll(documents: T[]): Promise<void> {
    const db = await getDb();
    await db.transaction([
      // Child rows go with their parents through ON DELETE CASCADE.
      { sql: `DELETE FROM ${this.tableName}` },
      ...documents.flatMap(document => this.putStatements(document))
    ]);
  }

  async delete(id: string): Promise<void> {
    // Lines are removed by the cascade declared in the schema.
    await this.header.delete(id);
  }

  async count(): Promise<number> {
    return this.header.count();
  }

  private putStatements(document: T): SqlStatement[] {
    const items = ((document as Record<string, any>)[this.collection] ?? []) as C[];

    return [
      buildUpsert(this.tableName, toRow(document as Record<string, any>, this.headerShape)),
      { sql: `DELETE FROM ${this.itemTable} WHERE ${this.foreignKey} = ?`, params: [document.id] },
      ...items.map((item, index) =>
        buildUpsert(this.itemTable, {
          ...toRow(item as Record<string, any>, this.itemShape),
          [this.foreignKey]: document.id,
          position: index
        })
      )
    ];
  }
}
