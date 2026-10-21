/**
 * One repository per entity - the only place the rest of the app touches SQL.
 *
 * Shapes list the fields that live in columns. Anything absent from a shape is
 * either a child collection handled below, or a derived value that has no
 * business being stored.
 */

import type {
  Account, Asset, AuditLogEntry, Bill, BillItem, BillOfMaterials, Contact,
  Employee, InventoryItem, Invoice, InvoiceItem, PayrollRecord, Project,
  PurchaseOrder, RecurringTemplate, SystemSettings, Transaction, Warehouse,
  WorkOrder
} from '../../types';
import { getDb } from './connection';
import { DocumentTable } from './documents';
import { fromRow, toRow, type TableShape } from './mapping';
import { SqlTable } from './table';

// ================== SIMPLE TABLES ==================

export const AccountsRepo = new SqlTable<Account>(
  'accounts',
  { fields: ['id', 'code', 'name', 'type', 'balance', 'currency', 'description'] },
  'code'
);

export const TransactionsRepo = new SqlTable<Transaction>(
  'transactions',
  {
    fields: [
      'id', 'date', 'description', 'amount', 'debitAccountId', 'creditAccountId',
      'debitAccountName', 'creditAccountName', 'reference', 'projectId', 'contactId',
      'employeeId', 'currency', 'exchangeRate', 'status', 'isReconciled',
      'documentId', 'reversalOf'
    ],
    booleans: ['isReconciled']
  },
  'date DESC, id DESC'
);

export const RecurringRepo = new SqlTable<RecurringTemplate>(
  'recurring_templates',
  {
    fields: [
      'id', 'description', 'amount', 'debitAccountId', 'creditAccountId',
      'frequency', 'nextRunDate', 'active', 'anchorDay'
    ],
    booleans: ['active']
  },
  'next_run_date'
);

export const AuditRepo = new SqlTable<AuditLogEntry>(
  'audit_log',
  { fields: ['id', 'timestamp', 'action', 'user', 'details', 'entityId', 'deviceId'] },
  'timestamp DESC'
);

export const ContactsRepo = new SqlTable<Contact>(
  'contacts',
  {
    fields: [
      'id', 'name', 'type', 'phone', 'email', 'taxId', 'address', 'legalAddress',
      'physicalAddress', 'bankName', 'bankAddress', 'bankCode', 'swift',
      'accountNumber', 'currencyAccountNumber', 'correspondentAccount', 'notes'
    ]
  },
  'name'
);

export const WarehousesRepo = new SqlTable<Warehouse>(
  'warehouses',
  { fields: ['id', 'name', 'isDefault'], booleans: ['isDefault'] },
  'name'
);

export const AssetsRepo = new SqlTable<Asset>(
  'assets',
  {
    fields: [
      'id', 'name', 'serialNumber', 'purchaseDate', 'cost', 'usefulLifeMonths',
      'accumulatedDepreciation', 'isFullyDepreciated', 'lastDepreciationPeriod'
    ],
    booleans: ['isFullyDepreciated']
  },
  'purchase_date DESC'
);

export const EmployeesRepo = new SqlTable<Employee>(
  'employees',
  {
    fields: [
      'id', 'firstName', 'lastName', 'middleName', 'position', 'department',
      'salary', 'status', 'joinedDate', 'employeeNumber', 'fullName', 'payType',
      'pieceRate', 'bonusRate', 'incomeTaxRate', 'socialRate'
    ]
  },
  'last_name, first_name'
);

export const PayrollRepo = new SqlTable<PayrollRecord>(
  'payroll_records',
  {
    fields: [
      'id', 'employeeId', 'period', 'date', 'baseSalary', 'bonuses', 'overtime',
      'allowances', 'grossSalary', 'incomeTax', 'socialFunds', 'otherDeductions',
      'totalDeductions', 'netSalary', 'status', 'paidDate'
    ]
  },
  'period DESC, date DESC'
);

export const ProjectsRepo = new SqlTable<Project>(
  'projects',
  { fields: ['id', 'code', 'name', 'status', 'budget', 'description', 'startDate', 'endDate'] },
  'name'
);

export const WorkOrdersRepo = new SqlTable<WorkOrder>(
  'work_orders',
  {
    fields: [
      'id', 'number', 'bomId', 'bomName', 'quantity', 'status', 'startDate',
      'dueDate', 'producedDate', 'notes'
    ]
  },
  'due_date'
);

// ================== DOCUMENTS WITH LINES ==================

const INVOICE_ITEM_SHAPE: TableShape = {
  fields: ['id', 'inventoryItemId', 'description', 'quantity', 'unitPrice', 'total']
};

const BILL_ITEM_SHAPE: TableShape = {
  fields: [
    'id', 'type', 'inventoryItemId', 'expenseAccountId', 'description',
    'quantity', 'unitPrice', 'total'
  ]
};

export const InvoicesRepo = new DocumentTable<Invoice, InvoiceItem>(
  'invoices',
  {
    fields: [
      'id', 'number', 'date', 'dueDate', 'customerName', 'contactId', 'projectId',
      'warehouseId', 'subtotal', 'taxAmount', 'taxRate', 'total', 'status', 'notes'
    ]
  },
  'invoice_items',
  'invoice_id',
  INVOICE_ITEM_SHAPE,
  'items',
  'date DESC'
);

export const BillsRepo = new DocumentTable<Bill, BillItem>(
  'bills',
  {
    fields: [
      'id', 'number', 'date', 'dueDate', 'supplierName', 'contactId', 'warehouseId',
      'subtotal', 'taxAmount', 'taxRate', 'total', 'status', 'notes'
    ]
  },
  'bill_items',
  'bill_id',
  BILL_ITEM_SHAPE,
  'items',
  'date DESC'
);

export const PurchaseOrdersRepo = new DocumentTable<PurchaseOrder, BillItem>(
  'purchase_orders',
  {
    fields: [
      'id', 'number', 'date', 'expectedDate', 'supplierName', 'contactId',
      'warehouseId', 'subtotal', 'taxAmount', 'taxRate', 'total', 'status', 'notes'
    ]
  },
  'purchase_order_items',
  'purchase_order_id',
  BILL_ITEM_SHAPE,
  'items',
  'date DESC'
);

// ================== INVENTORY ==================

const INVENTORY_SHAPE: TableShape = {
  fields: ['id', 'sku', 'name', 'unit', 'quantity', 'averageCost', 'salesPrice', 'category']
};

/**
 * Inventory items carry stockByLocation, a warehouse-id to quantity map that
 * used to be stored inline. It lives in inventory_stock now, so a query can ask
 * what a single warehouse holds without loading every item first.
 */
export const InventoryRepo = {
  async getAll(): Promise<InventoryItem[]> {
    const db = await getDb();
    const [itemRows, stockRows] = await Promise.all([
      db.select('SELECT * FROM inventory_items ORDER BY name'),
      db.select<{ item_id: string; warehouse_id: string; quantity: number }>(
        'SELECT * FROM inventory_stock'
      )
    ]);

    const stockByItem = new Map<string, Record<string, number>>();
    for (const row of stockRows) {
      const existing = stockByItem.get(row.item_id) ?? {};
      existing[row.warehouse_id] = row.quantity;
      stockByItem.set(row.item_id, existing);
    }

    return (itemRows as Record<string, any>[]).map(row => {
      const item = fromRow<InventoryItem>(row, INVENTORY_SHAPE);
      const stock = stockByItem.get(item.id);
      return stock ? { ...item, stockByLocation: stock } : item;
    });
  },

  async getById(id: string): Promise<InventoryItem | undefined> {
    const items = await this.getAll();
    return items.find(item => item.id === id);
  },

  async put(item: InventoryItem): Promise<void> {
    const db = await getDb();
    await db.transaction(statementsForItem(item));
  },

  async replaceAll(items: InventoryItem[]): Promise<void> {
    const db = await getDb();
    await db.transaction([
      { sql: 'DELETE FROM inventory_items' },
      ...items.flatMap(statementsForItem)
    ]);
  },

  async delete(id: string): Promise<void> {
    const db = await getDb();
    await db.run('DELETE FROM inventory_items WHERE id = ?', [id]);
  },

  /** Stock of one warehouse, keyed by item id. */
  async stockAt(warehouseId: string): Promise<Record<string, number>> {
    const db = await getDb();
    const rows = await db.select<{ item_id: string; quantity: number }>(
      'SELECT item_id, quantity FROM inventory_stock WHERE warehouse_id = ?',
      [warehouseId]
    );
    return Object.fromEntries(rows.map(row => [row.item_id, row.quantity]));
  }
};

function statementsForItem(item: InventoryItem) {
  const row = toRow(item as unknown as Record<string, any>, INVENTORY_SHAPE);
  const columns = Object.keys(row);

  return [
    {
      sql: `INSERT OR REPLACE INTO inventory_items (${columns.join(', ')}) VALUES (${columns
        .map(() => '?')
        .join(', ')})`,
      params: columns.map(column => row[column])
    },
    { sql: 'DELETE FROM inventory_stock WHERE item_id = ?', params: [item.id] },
    ...Object.entries(item.stockByLocation ?? {}).map(([warehouseId, quantity]) => ({
      sql: 'INSERT OR REPLACE INTO inventory_stock (item_id, warehouse_id, quantity) VALUES (?, ?, ?)',
      params: [item.id, warehouseId, Number(quantity) || 0]
    }))
  ];
}

// ================== BILLS OF MATERIALS ==================

const BOM_SHAPE: TableShape = { fields: ['id', 'name', 'finishedGoodId'] };

/**
 * BOM components have no identity of their own - a component is the pairing of a
 * BOM and an inventory item - so the child table uses that pair as its key
 * instead of inventing surrogate ids.
 */
export const BomsRepo = {
  async getAll(): Promise<BillOfMaterials[]> {
    const db = await getDb();
    const [bomRows, componentRows] = await Promise.all([
      db.select('SELECT * FROM boms ORDER BY name'),
      db.select<{ bom_id: string; inventory_item_id: string; quantity: number }>(
        'SELECT * FROM bom_components'
      )
    ]);

    const byBom = new Map<string, { inventoryItemId: string; quantity: number }[]>();
    for (const row of componentRows) {
      const components = byBom.get(row.bom_id) ?? [];
      components.push({ inventoryItemId: row.inventory_item_id, quantity: row.quantity });
      byBom.set(row.bom_id, components);
    }

    return (bomRows as Record<string, any>[]).map(row => ({
      ...fromRow<BillOfMaterials>(row, BOM_SHAPE),
      components: byBom.get(row.id) ?? []
    }));
  },

  async put(bom: BillOfMaterials): Promise<void> {
    const db = await getDb();
    await db.transaction(statementsForBom(bom));
  },

  async replaceAll(boms: BillOfMaterials[]): Promise<void> {
    const db = await getDb();
    await db.transaction([{ sql: 'DELETE FROM boms' }, ...boms.flatMap(statementsForBom)]);
  },

  async delete(id: string): Promise<void> {
    const db = await getDb();
    await db.run('DELETE FROM boms WHERE id = ?', [id]);
  }
};

function statementsForBom(bom: BillOfMaterials) {
  return [
    {
      sql: 'INSERT OR REPLACE INTO boms (id, name, finished_good_id) VALUES (?, ?, ?)',
      params: [bom.id, bom.name, bom.finishedGoodId]
    },
    { sql: 'DELETE FROM bom_components WHERE bom_id = ?', params: [bom.id] },
    ...(bom.components ?? []).map(component => ({
      sql: 'INSERT OR REPLACE INTO bom_components (bom_id, inventory_item_id, quantity) VALUES (?, ?, ?)',
      params: [bom.id, component.inventoryItemId, Number(component.quantity) || 0]
    }))
  ];
}

// ================== SETTINGS ==================

const SETTINGS_ID = 'singleton';

const SETTINGS_SHAPE: TableShape = {
  fields: [
    'companyName', 'taxId', 'phone', 'email', 'legalAddress', 'physicalAddress',
    'bankName', 'bankAddress', 'bankCode', 'swift', 'accountNumber',
    'currencyAccountNumber', 'correspondentAccount', 'defaultTaxRate',
    'accountMapping', 'exchangeRates', 'lockDate'
  ],
  json: ['accountMapping', 'exchangeRates']
};

/** Settings are a single row; there is exactly one company per database. */
export const SettingsRepo = {
  async get(): Promise<SystemSettings | undefined> {
    const db = await getDb();
    const rows = await db.select('SELECT * FROM settings WHERE id = ?', [SETTINGS_ID]);
    return rows.length
      ? fromRow<SystemSettings>(rows[0] as Record<string, any>, SETTINGS_SHAPE)
      : undefined;
  },

  async save(settings: SystemSettings): Promise<void> {
    const row = { id: SETTINGS_ID, ...toRow(settings as Record<string, any>, SETTINGS_SHAPE) };
    const columns = Object.keys(row);
    const db = await getDb();
    await db.run(
      `INSERT OR REPLACE INTO settings (${columns.join(', ')}) VALUES (${columns
        .map(() => '?')
        .join(', ')})`,
      columns.map(column => (row as Record<string, any>)[column])
    );
  }
};

// ================== IDEMPOTENCY GUARDS ==================

/**
 * Marks entities that an irreversible operation has already been applied to.
 *
 * The inventory posting uses it: a bill whose stock has been added must never be
 * added again, and before the move that list lived in a localStorage key that
 * any "clear site data" would have wiped.
 */
export const FlagsRepo = {
  async list(scope: string): Promise<string[]> {
    const db = await getDb();
    const rows = await db.select<{ entity_id: string }>(
      'SELECT entity_id FROM processed_flags WHERE scope = ?',
      [scope]
    );
    return rows.map(row => row.entity_id);
  },

  async has(scope: string, entityId: string): Promise<boolean> {
    const db = await getDb();
    const rows = await db.select<{ total: number }>(
      'SELECT count(*) AS total FROM processed_flags WHERE scope = ? AND entity_id = ?',
      [scope, entityId]
    );
    return (rows[0]?.total ?? 0) > 0;
  },

  async add(scope: string, entityIds: string[]): Promise<void> {
    if (!entityIds.length) return;
    const db = await getDb();
    const now = new Date().toISOString();
    await db.transaction(
      entityIds.map(entityId => ({
        sql: 'INSERT OR REPLACE INTO processed_flags (scope, entity_id, flagged_at) VALUES (?, ?, ?)',
        params: [scope, entityId, now]
      }))
    );
  },

  async remove(scope: string, entityId: string): Promise<void> {
    const db = await getDb();
    await db.run('DELETE FROM processed_flags WHERE scope = ? AND entity_id = ?', [scope, entityId]);
  }
};

// ================== PLANNING BUDGETS ==================

/** Budgets are a flat account-id to amount map, so the table mirrors that. */
export const BudgetsRepo = {
  async get(): Promise<Record<string, number>> {
    const db = await getDb();
    const rows = await db.select<{ account_id: string; amount: number }>(
      'SELECT account_id, amount FROM budgets'
    );
    return Object.fromEntries(rows.map(row => [row.account_id, row.amount]));
  },

  async save(budgets: Record<string, number>): Promise<void> {
    const db = await getDb();
    await db.transaction([
      { sql: 'DELETE FROM budgets' },
      ...Object.entries(budgets).map(([accountId, amount]) => ({
        sql: 'INSERT OR REPLACE INTO budgets (account_id, amount) VALUES (?, ?)',
        params: [accountId, Number(amount) || 0]
      }))
    ]);
  }
};

// ================== PAYROLL RUNS ==================

export interface StoredPayrollRun {
  id: string;
  date: string;
  period: string;
  refPrefix?: string;
  rows: unknown[];
}

/**
 * Payroll runs, with their rows kept as JSON.
 *
 * The row shape belongs to the payroll screen, not to the domain model; storing
 * it opaquely means the screen can change its columns without a migration.
 */
export const PayrollRunsRepo = {
  async getAll(): Promise<StoredPayrollRun[]> {
    const db = await getDb();
    const rows = await db.select<{
      id: string; date: string; period: string; ref_prefix: string | null; rows_json: string;
    }>('SELECT * FROM payroll_runs ORDER BY date DESC');

    return rows.map(row => ({
      id: row.id,
      date: row.date,
      period: row.period,
      refPrefix: row.ref_prefix ?? undefined,
      rows: parseRows(row.rows_json)
    }));
  },

  async replaceAll(runs: StoredPayrollRun[]): Promise<void> {
    const db = await getDb();
    await db.transaction([
      { sql: 'DELETE FROM payroll_runs' },
      ...runs.map(run => ({
        sql: 'INSERT OR REPLACE INTO payroll_runs (id, date, period, ref_prefix, rows_json) VALUES (?, ?, ?, ?, ?)',
        params: [
          run.id,
          run.date ?? '',
          run.period ?? '',
          run.refPrefix ?? null,
          JSON.stringify(run.rows ?? [])
        ]
      }))
    ]);
  },

  async delete(id: string): Promise<void> {
    const db = await getDb();
    await db.run('DELETE FROM payroll_runs WHERE id = ?', [id]);
  }
};

function parseRows(value: string): unknown[] {
  try {
    const parsed = JSON.parse(value || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    console.warn('[SQLite] Ignoring malformed payroll run rows');
    return [];
  }
}
