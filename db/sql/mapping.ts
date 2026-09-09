/**
 * Conversion between TypeScript entities and SQLite rows.
 *
 * Column names are the snake_case form of the field names, derived rather than
 * listed: every entity in types.ts follows that mapping exactly, so a table of
 * hand-written pairs would only be a place for typos to hide.
 *
 * Three conversions are not mechanical and are declared per table instead:
 * booleans (SQLite has no boolean type), JSON columns, and child collections.
 */

import type { SqlValue } from './driver';

export function toSnakeCase(field: string): string {
  return field.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`);
}

export function toCamelCase(column: string): string {
  return column.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
}

export interface TableShape {
  /** Entity fields stored as plain columns. */
  fields: readonly string[];
  /** Fields kept as 0/1 integers. */
  booleans?: readonly string[];
  /** Fields serialized as JSON text. */
  json?: readonly string[];
}

/**
 * Turns an entity into a column-keyed row.
 *
 * Only declared fields are read, so a stray property picked up from old
 * localStorage data cannot produce an unknown column at insert time.
 */
export function toRow(entity: Record<string, any>, shape: TableShape): Record<string, SqlValue> {
  const booleans = new Set(shape.booleans ?? []);
  const json = new Set(shape.json ?? []);
  const row: Record<string, SqlValue> = {};

  for (const field of shape.fields) {
    const value = entity[field];
    const column = toSnakeCase(field);

    if (json.has(field)) {
      row[column] = JSON.stringify(value ?? {});
    } else if (booleans.has(field)) {
      row[column] = value ? 1 : 0;
    } else if (value === undefined || value === null) {
      row[column] = null;
    } else if (typeof value === 'number') {
      // NaN and Infinity have no SQLite representation and would bind as NULL
      // in one driver and throw in the other; a broken amount is worth catching.
      row[column] = Number.isFinite(value) ? value : 0;
    } else if (typeof value === 'boolean') {
      row[column] = value ? 1 : 0;
    } else if (typeof value === 'object') {
      row[column] = JSON.stringify(value);
    } else {
      row[column] = String(value);
    }
  }

  return row;
}

/**
 * Turns a row back into an entity.
 *
 * NULL becomes undefined rather than null: every optional field in types.ts is
 * declared as `field?: T`, and a null would fail those types and render as
 * "null" in inputs bound to it.
 */
export function fromRow<T>(row: Record<string, any>, shape: TableShape): T {
  const booleans = new Set(shape.booleans ?? []);
  const json = new Set(shape.json ?? []);
  const entity: Record<string, any> = {};

  for (const field of shape.fields) {
    const value = row[toSnakeCase(field)];

    if (json.has(field)) {
      entity[field] = parseJson(value);
    } else if (booleans.has(field)) {
      entity[field] = value === 1 || value === true;
    } else if (value === null || value === undefined) {
      entity[field] = undefined;
    } else {
      entity[field] = value;
    }
  }

  return entity as T;
}

function parseJson(value: unknown): Record<string, unknown> {
  if (typeof value !== 'string' || !value) return {};
  try {
    return JSON.parse(value);
  } catch {
    // A corrupt JSON column should not take down the whole screen that reads it.
    console.warn('[SQLite] Ignoring malformed JSON column value');
    return {};
  }
}

/** `INSERT OR REPLACE` for one row, built from the shape. */
export function buildUpsert(table: string, row: Record<string, SqlValue>) {
  const columns = Object.keys(row);
  const placeholders = columns.map(() => '?').join(', ');
  return {
    sql: `INSERT OR REPLACE INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})`,
    params: columns.map(column => row[column])
  };
}

/** `UPDATE` of the given columns only, for partial edits. */
export function buildUpdate(
  table: string,
  id: string,
  changes: Record<string, SqlValue>
) {
  const columns = Object.keys(changes);
  const assignments = columns.map(column => `${column} = ?`).join(', ');
  return {
    sql: `UPDATE ${table} SET ${assignments} WHERE id = ?`,
    params: [...columns.map(column => changes[column]), id]
  };
}
