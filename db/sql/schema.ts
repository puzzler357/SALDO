/**
 * SQLite schema.
 *
 * Two conventions run through it:
 *
 * - Columns are snake_case, TypeScript stays camelCase; the repositories map
 *   between them. Mixing quoted camelCase identifiers into SQL is a constant
 *   source of typos.
 * - Nested arrays that localStorage kept inline (invoice lines, BOM components,
 *   per-warehouse stock) become child tables. Being able to sum and join them is
 *   the whole point of moving off a key-value store.
 *
 * Foreign keys are declared only where this schema owns both sides - a line
 * belongs to its document. Links like transactions.debit_account_id are left
 * unconstrained on purpose: the data arriving from localStorage was never
 * validated, and a hard constraint would abort the import on the first dangling
 * reference instead of bringing the books over.
 */

export const SCHEMA_VERSION = 2;

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS accounts (
  id          TEXT PRIMARY KEY,
  code        TEXT NOT NULL,
  name        TEXT NOT NULL,
  type        TEXT NOT NULL,
  balance     REAL NOT NULL DEFAULT 0,
  currency    TEXT,
  description TEXT
);
CREATE INDEX IF NOT EXISTS idx_accounts_code ON accounts (code);
CREATE INDEX IF NOT EXISTS idx_accounts_type ON accounts (type);

CREATE TABLE IF NOT EXISTS transactions (
  id                  TEXT PRIMARY KEY,
  date                TEXT NOT NULL,
  description         TEXT NOT NULL DEFAULT '',
  amount              REAL NOT NULL DEFAULT 0,
  debit_account_id    TEXT NOT NULL,
  credit_account_id   TEXT NOT NULL,
  debit_account_name  TEXT,
  credit_account_name TEXT,
  reference           TEXT,
  project_id          TEXT,
  contact_id          TEXT,
  employee_id         TEXT,
  currency            TEXT,
  exchange_rate       REAL,
  status              TEXT NOT NULL DEFAULT 'POSTED',
  is_reconciled       INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_transactions_date ON transactions (date);
CREATE INDEX IF NOT EXISTS idx_transactions_status_date ON transactions (status, date);
CREATE INDEX IF NOT EXISTS idx_transactions_debit ON transactions (debit_account_id, date);
CREATE INDEX IF NOT EXISTS idx_transactions_credit ON transactions (credit_account_id, date);
CREATE INDEX IF NOT EXISTS idx_transactions_project ON transactions (project_id);
CREATE INDEX IF NOT EXISTS idx_transactions_contact ON transactions (contact_id);

CREATE TABLE IF NOT EXISTS recurring_templates (
  id                TEXT PRIMARY KEY,
  description       TEXT NOT NULL DEFAULT '',
  amount            REAL NOT NULL DEFAULT 0,
  debit_account_id  TEXT NOT NULL,
  credit_account_id TEXT NOT NULL,
  frequency         TEXT NOT NULL,
  next_run_date     TEXT NOT NULL,
  active            INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_recurring_active ON recurring_templates (active, next_run_date);

CREATE TABLE IF NOT EXISTS audit_log (
  id        TEXT PRIMARY KEY,
  timestamp TEXT NOT NULL,
  action    TEXT NOT NULL,
  user      TEXT NOT NULL DEFAULT '',
  details   TEXT NOT NULL DEFAULT '',
  entity_id TEXT,
  device_id TEXT
);
CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON audit_log (timestamp);
CREATE INDEX IF NOT EXISTS idx_audit_device ON audit_log (device_id, timestamp);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_log (entity_id, timestamp);

CREATE TABLE IF NOT EXISTS contacts (
  id                       TEXT PRIMARY KEY,
  name                     TEXT NOT NULL,
  type                     TEXT NOT NULL,
  phone                    TEXT,
  email                    TEXT,
  tax_id                   TEXT,
  address                  TEXT,
  legal_address            TEXT,
  physical_address         TEXT,
  bank_name                TEXT,
  bank_address             TEXT,
  bank_code                TEXT,
  swift                    TEXT,
  account_number           TEXT,
  currency_account_number  TEXT,
  correspondent_account    TEXT,
  notes                    TEXT
);
CREATE INDEX IF NOT EXISTS idx_contacts_type_name ON contacts (type, name);

CREATE TABLE IF NOT EXISTS warehouses (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  is_default INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS inventory_items (
  id           TEXT PRIMARY KEY,
  sku          TEXT NOT NULL DEFAULT '',
  name         TEXT NOT NULL,
  unit         TEXT NOT NULL DEFAULT '',
  quantity     REAL NOT NULL DEFAULT 0,
  average_cost REAL NOT NULL DEFAULT 0,
  sales_price  REAL NOT NULL DEFAULT 0,
  category     TEXT
);
CREATE INDEX IF NOT EXISTS idx_inventory_sku ON inventory_items (sku);
CREATE INDEX IF NOT EXISTS idx_inventory_category ON inventory_items (category, name);

-- Was InventoryItem.stockByLocation, a warehouse-id to quantity map.
CREATE TABLE IF NOT EXISTS inventory_stock (
  item_id      TEXT NOT NULL REFERENCES inventory_items (id) ON DELETE CASCADE,
  warehouse_id TEXT NOT NULL,
  quantity     REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (item_id, warehouse_id)
);

CREATE TABLE IF NOT EXISTS invoices (
  id            TEXT PRIMARY KEY,
  number        TEXT NOT NULL DEFAULT '',
  date          TEXT NOT NULL,
  due_date      TEXT NOT NULL DEFAULT '',
  customer_name TEXT NOT NULL DEFAULT '',
  contact_id    TEXT,
  project_id    TEXT,
  warehouse_id  TEXT,
  subtotal      REAL NOT NULL DEFAULT 0,
  tax_amount    REAL NOT NULL DEFAULT 0,
  tax_rate      REAL NOT NULL DEFAULT 0,
  total         REAL NOT NULL DEFAULT 0,
  status        TEXT NOT NULL DEFAULT 'DRAFT',
  notes         TEXT
);
CREATE INDEX IF NOT EXISTS idx_invoices_date_status ON invoices (date, status);
CREATE INDEX IF NOT EXISTS idx_invoices_contact ON invoices (contact_id, status);
CREATE INDEX IF NOT EXISTS idx_invoices_due ON invoices (due_date, status);

CREATE TABLE IF NOT EXISTS invoice_items (
  id                TEXT PRIMARY KEY,
  invoice_id        TEXT NOT NULL REFERENCES invoices (id) ON DELETE CASCADE,
  position          INTEGER NOT NULL DEFAULT 0,
  inventory_item_id TEXT,
  description       TEXT NOT NULL DEFAULT '',
  quantity          REAL NOT NULL DEFAULT 0,
  unit_price        REAL NOT NULL DEFAULT 0,
  total             REAL NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice ON invoice_items (invoice_id, position);

CREATE TABLE IF NOT EXISTS bills (
  id            TEXT PRIMARY KEY,
  number        TEXT NOT NULL DEFAULT '',
  date          TEXT NOT NULL,
  due_date      TEXT NOT NULL DEFAULT '',
  supplier_name TEXT NOT NULL DEFAULT '',
  contact_id    TEXT,
  warehouse_id  TEXT,
  subtotal      REAL NOT NULL DEFAULT 0,
  tax_amount    REAL NOT NULL DEFAULT 0,
  tax_rate      REAL NOT NULL DEFAULT 0,
  total         REAL NOT NULL DEFAULT 0,
  status        TEXT NOT NULL DEFAULT 'DRAFT',
  notes         TEXT
);
CREATE INDEX IF NOT EXISTS idx_bills_date_status ON bills (date, status);
CREATE INDEX IF NOT EXISTS idx_bills_contact ON bills (contact_id, status);

CREATE TABLE IF NOT EXISTS bill_items (
  id                 TEXT PRIMARY KEY,
  bill_id            TEXT NOT NULL REFERENCES bills (id) ON DELETE CASCADE,
  position           INTEGER NOT NULL DEFAULT 0,
  type               TEXT NOT NULL DEFAULT 'PRODUCT',
  inventory_item_id  TEXT,
  expense_account_id TEXT,
  description        TEXT NOT NULL DEFAULT '',
  quantity           REAL NOT NULL DEFAULT 0,
  unit_price         REAL NOT NULL DEFAULT 0,
  total              REAL NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_bill_items_bill ON bill_items (bill_id, position);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id            TEXT PRIMARY KEY,
  number        TEXT NOT NULL DEFAULT '',
  date          TEXT NOT NULL,
  expected_date TEXT NOT NULL DEFAULT '',
  supplier_name TEXT NOT NULL DEFAULT '',
  contact_id    TEXT,
  warehouse_id  TEXT,
  subtotal      REAL NOT NULL DEFAULT 0,
  tax_amount    REAL NOT NULL DEFAULT 0,
  tax_rate      REAL NOT NULL DEFAULT 0,
  total         REAL NOT NULL DEFAULT 0,
  status        TEXT NOT NULL DEFAULT 'DRAFT',
  notes         TEXT
);
CREATE INDEX IF NOT EXISTS idx_po_date_status ON purchase_orders (date, status);
CREATE INDEX IF NOT EXISTS idx_po_contact ON purchase_orders (contact_id, status);

CREATE TABLE IF NOT EXISTS purchase_order_items (
  id                 TEXT PRIMARY KEY,
  purchase_order_id  TEXT NOT NULL REFERENCES purchase_orders (id) ON DELETE CASCADE,
  position           INTEGER NOT NULL DEFAULT 0,
  type               TEXT NOT NULL DEFAULT 'PRODUCT',
  inventory_item_id  TEXT,
  expense_account_id TEXT,
  description        TEXT NOT NULL DEFAULT '',
  quantity           REAL NOT NULL DEFAULT 0,
  unit_price         REAL NOT NULL DEFAULT 0,
  total              REAL NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_po_items_order ON purchase_order_items (purchase_order_id, position);

CREATE TABLE IF NOT EXISTS assets (
  id                       TEXT PRIMARY KEY,
  name                     TEXT NOT NULL,
  serial_number            TEXT NOT NULL DEFAULT '',
  purchase_date            TEXT NOT NULL,
  cost                     REAL NOT NULL DEFAULT 0,
  useful_life_months       INTEGER NOT NULL DEFAULT 0,
  accumulated_depreciation REAL NOT NULL DEFAULT 0,
  is_fully_depreciated     INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_assets_purchase_date ON assets (purchase_date);

CREATE TABLE IF NOT EXISTS employees (
  id              TEXT PRIMARY KEY,
  first_name      TEXT NOT NULL DEFAULT '',
  last_name       TEXT NOT NULL DEFAULT '',
  middle_name     TEXT,
  position        TEXT NOT NULL DEFAULT '',
  department      TEXT NOT NULL DEFAULT '',
  salary          REAL NOT NULL DEFAULT 0,
  status          TEXT NOT NULL DEFAULT 'ACTIVE',
  joined_date     TEXT NOT NULL DEFAULT '',
  employee_number TEXT,
  full_name       TEXT,
  pay_type        TEXT,
  piece_rate      REAL,
  bonus_rate      REAL,
  income_tax_rate REAL,
  social_rate     REAL
);
CREATE INDEX IF NOT EXISTS idx_employees_status ON employees (status, last_name);
CREATE INDEX IF NOT EXISTS idx_employees_department ON employees (department, status);

CREATE TABLE IF NOT EXISTS payroll_records (
  id               TEXT PRIMARY KEY,
  employee_id      TEXT NOT NULL,
  period           TEXT NOT NULL,
  date             TEXT NOT NULL,
  base_salary      REAL NOT NULL DEFAULT 0,
  bonuses          REAL NOT NULL DEFAULT 0,
  overtime         REAL NOT NULL DEFAULT 0,
  allowances       REAL NOT NULL DEFAULT 0,
  gross_salary     REAL NOT NULL DEFAULT 0,
  income_tax       REAL NOT NULL DEFAULT 0,
  social_funds     REAL NOT NULL DEFAULT 0,
  other_deductions REAL NOT NULL DEFAULT 0,
  total_deductions REAL NOT NULL DEFAULT 0,
  net_salary       REAL NOT NULL DEFAULT 0,
  status           TEXT,
  paid_date        TEXT
);
CREATE INDEX IF NOT EXISTS idx_payroll_employee_period ON payroll_records (employee_id, period);
CREATE INDEX IF NOT EXISTS idx_payroll_period ON payroll_records (period, date);

CREATE TABLE IF NOT EXISTS projects (
  id          TEXT PRIMARY KEY,
  code        TEXT NOT NULL DEFAULT '',
  name        TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'ACTIVE',
  budget      REAL,
  description TEXT,
  start_date  TEXT NOT NULL DEFAULT '',
  end_date    TEXT
);
CREATE INDEX IF NOT EXISTS idx_projects_status ON projects (status, start_date);

CREATE TABLE IF NOT EXISTS boms (
  id               TEXT PRIMARY KEY,
  name             TEXT NOT NULL,
  finished_good_id TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bom_components (
  bom_id            TEXT NOT NULL REFERENCES boms (id) ON DELETE CASCADE,
  inventory_item_id TEXT NOT NULL,
  quantity          REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (bom_id, inventory_item_id)
);

CREATE TABLE IF NOT EXISTS work_orders (
  id            TEXT PRIMARY KEY,
  number        TEXT NOT NULL DEFAULT '',
  bom_id        TEXT NOT NULL,
  bom_name      TEXT NOT NULL DEFAULT '',
  quantity      REAL NOT NULL DEFAULT 0,
  status        TEXT NOT NULL DEFAULT 'PLANNED',
  start_date    TEXT NOT NULL DEFAULT '',
  due_date      TEXT NOT NULL DEFAULT '',
  produced_date TEXT,
  notes         TEXT
);
CREATE INDEX IF NOT EXISTS idx_work_orders_status ON work_orders (status, due_date);

-- One row, id = 'singleton'. account_mapping and exchange_rates stay JSON: both
-- are open-ended maps whose keys are chosen at runtime, so columns would have to
-- be invented on the fly.
CREATE TABLE IF NOT EXISTS settings (
  id                      TEXT PRIMARY KEY,
  company_name            TEXT NOT NULL DEFAULT '',
  tax_id                  TEXT NOT NULL DEFAULT '',
  phone                   TEXT,
  email                   TEXT,
  legal_address           TEXT,
  physical_address        TEXT,
  bank_name               TEXT,
  bank_address            TEXT,
  bank_code               TEXT,
  swift                   TEXT,
  account_number          TEXT,
  currency_account_number TEXT,
  correspondent_account   TEXT,
  default_tax_rate        REAL NOT NULL DEFAULT 0,
  account_mapping         TEXT NOT NULL DEFAULT '{}',
  exchange_rates          TEXT NOT NULL DEFAULT '{}',
  lock_date               TEXT
);

-- Planning budgets: an account-id to amount map that lived in gas_budgets.
CREATE TABLE IF NOT EXISTS budgets (
  account_id TEXT PRIMARY KEY,
  amount     REAL NOT NULL DEFAULT 0
);

-- Payroll runs, previously gas_payroll_runs. Their rows stay JSON: PayrollRow is
-- a view model defined inside the payroll screen rather than a domain entity, so
-- giving it columns here would freeze a UI shape into the database.
CREATE TABLE IF NOT EXISTS payroll_runs (
  id         TEXT PRIMARY KEY,
  date       TEXT NOT NULL,
  period     TEXT NOT NULL,
  ref_prefix TEXT,
  rows_json  TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS idx_payroll_runs_period ON payroll_runs (period, date);

-- Idempotency guards. gas_inventory_synced_bills used to hold the ids of bills
-- whose stock had already been applied; losing that list would let a second
-- posting double the quantities, so it is real bookkeeping state, not a cache.
CREATE TABLE IF NOT EXISTS processed_flags (
  scope     TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  flagged_at TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (scope, entity_id)
);

-- Bookkeeping for the one-off import from localStorage and IndexedDB.
CREATE TABLE IF NOT EXISTS migration_log (
  source      TEXT PRIMARY KEY,
  imported_at TEXT NOT NULL,
  row_count   INTEGER NOT NULL DEFAULT 0,
  details     TEXT
);
`;

export interface ExpectedColumn {
  name: string;
  /** The column definition exactly as it appears in the DDL. */
  definition: string;
  /** Declared type, upper-cased, for comparison against PRAGMA table_info. */
  type: string;
}

export interface ExpectedTable {
  name: string;
  columns: ExpectedColumn[];
  /** The CREATE statement itself, used when a table has to be rebuilt. */
  createSql: string;
}

/**
 * Reads the table shapes back out of the DDL above.
 *
 * CREATE TABLE IF NOT EXISTS is silent when a table already exists with the
 * wrong shape, so applying the schema is not by itself proof that the database
 * matches it. Deriving the expectation from the same text that creates the
 * tables keeps the check from drifting away from what it checks.
 */
export function parseSchemaTables(sql: string = SCHEMA_SQL): ExpectedTable[] {
  const tables: ExpectedTable[] = [];
  const tablePattern = /CREATE TABLE IF NOT EXISTS (\w+)\s*\(([\s\S]*?)\n\);/g;

  for (const match of sql.matchAll(tablePattern)) {
    const [statement, name, body] = match;
    tables.push({
      name,
      columns: parseColumns(body),
      // Without the trailing semicolon: statements are executed one at a time.
      createSql: statement.replace(/;\s*$/, '')
    });
  }

  return tables;
}

function parseColumns(body: string): ExpectedColumn[] {
  const columns: ExpectedColumn[] = [];
  let current = '';
  let depth = 0;

  const flush = () => {
    const definition = current.trim();
    current = '';
    if (!definition) return;

    // Table-level clauses are not columns.
    if (/^(PRIMARY KEY|FOREIGN KEY|UNIQUE|CHECK|CONSTRAINT)\b/i.test(definition)) return;

    const [name, type = ''] = definition.split(/\s+/);
    if (name) columns.push({ name, definition, type: type.toUpperCase() });
  };

  for (const char of body) {
    if (char === '(') depth++;
    if (char === ')') depth--;
    // Commas inside a nested paren list belong to that list, not to the column list.
    if (char === ',' && depth === 0) {
      flush();
      continue;
    }
    current += char;
  }
  flush();

  return columns;
}
