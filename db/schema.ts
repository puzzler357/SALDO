import Dexie, { Table } from 'dexie';
import { 
  Account, Transaction, Employee, PayrollRecord, InventoryItem, 
  Asset, Contact, Invoice, Bill, Project, BillOfMaterials, 
  Warehouse, WorkOrder, PurchaseOrder, RecurringTemplate, 
  AuditLogEntry, SystemSettings 
} from '../types';

const DB_NAME = 'SALDO_DB';

export class SaldoDatabase extends Dexie {
  // Declare tables
  accounts!: Table<Account, string>;
  transactions!: Table<Transaction, string>;
  employees!: Table<Employee, string>;
  payrollRecords!: Table<PayrollRecord, string>;
  inventoryItems!: Table<InventoryItem, string>;
  assets!: Table<Asset, string>;
  contacts!: Table<Contact, string>;
  invoices!: Table<Invoice, string>;
  bills!: Table<Bill, string>;
  projects!: Table<Project, string>;
  boms!: Table<BillOfMaterials, string>;
  warehouses!: Table<Warehouse, string>;
  workOrders!: Table<WorkOrder, string>;
  purchaseOrders!: Table<PurchaseOrder, string>;
  recurringTemplates!: Table<RecurringTemplate, string>;
  auditLog!: Table<AuditLogEntry, string>;
  settings!: Table<SystemSettings, string>;

  constructor() {
    super(DB_NAME);

    // Version 1 - Initial schema (no compound indexes)
    this.version(1).stores({
      accounts: 'id, code, type, parentId, balance, currency',
      transactions: 'id, date, debitAccountId, creditAccountId, amount, status, reference',
      employees: 'id, employeeNumber, fullName, position, department, status',
      payrollRecords: 'id, employeeId, period, date, netSalary',
      inventoryItems: 'id, sku, name, category, quantity, averageCost',
      assets: 'id, name, category, purchaseDate, cost, status',
      contacts: 'id, name, type, email, taxId',
      invoices: 'id, invoiceNumber, contactId, date, dueDate, status, total',
      bills: 'id, billNumber, contactId, date, dueDate, status, total',
      projects: 'id, name, status, startDate, endDate',
      boms: 'id, productId, name',
      warehouses: 'id, name, isDefault',
      workOrders: 'id, bomId, status, plannedDate',
      purchaseOrders: 'id, poNumber, contactId, date, status, total',
      recurringTemplates: 'id, name, frequency, isActive',
      auditLog: 'id, timestamp, action, user, entityId',
      settings: 'id, companyName'
    });

    // Version 2 - Phase 3 Performance Optimization: Compound Indexes
    // NOTE: *name, *sku, *email removed — multi-entry indexes on scalar fields
    // caused ConstraintError when upgrading from v1 (index name already exists)
    this.version(2).stores({
      accounts: 'id, code, type, parentId, balance, currency, [type+balance], [currency+type]',
      transactions: 'id, date, debitAccountId, creditAccountId, amount, status, reference, [date+status], [debitAccountId+date], [creditAccountId+date]',
      employees: 'id, employeeNumber, fullName, position, department, status, [department+status], [status+fullName]',
      payrollRecords: 'id, employeeId, period, date, netSalary, [employeeId+period], [period+date]',
      inventoryItems: 'id, sku, name, category, quantity, averageCost, [category+name], [quantity+category]',
      assets: 'id, name, category, purchaseDate, cost, status, [category+status], [purchaseDate+status]',
      contacts: 'id, name, type, email, taxId, [type+name]',
      invoices: 'id, invoiceNumber, contactId, date, dueDate, status, total, [contactId+status], [date+status], [dueDate+status]',
      bills: 'id, billNumber, contactId, date, dueDate, status, total, [contactId+status], [date+status]',
      projects: 'id, name, status, startDate, endDate, [status+startDate]',
      boms: 'id, productId, name',
      warehouses: 'id, name, isDefault',
      workOrders: 'id, bomId, status, plannedDate, [status+plannedDate]',
      purchaseOrders: 'id, poNumber, contactId, date, status, total, [contactId+status], [date+status]',
      recurringTemplates: 'id, name, frequency, isActive, [frequency+isActive]',
      auditLog: 'id, timestamp, action, user, entityId, [timestamp+action], [entityId+timestamp]',
      settings: 'id, companyName'
    });

    // Version 3 - Force clean schema for browsers with corrupted v1/v2 state
    this.version(3).stores({
      accounts: 'id, code, type, parentId, balance, currency, [type+balance], [currency+type]',
      transactions: 'id, date, debitAccountId, creditAccountId, amount, status, reference, [date+status], [debitAccountId+date], [creditAccountId+date]',
      employees: 'id, employeeNumber, fullName, position, department, status, [department+status], [status+fullName]',
      payrollRecords: 'id, employeeId, period, date, netSalary, [employeeId+period], [period+date]',
      inventoryItems: 'id, sku, name, category, quantity, averageCost, [category+name], [quantity+category]',
      assets: 'id, name, category, purchaseDate, cost, status, [category+status], [purchaseDate+status]',
      contacts: 'id, name, type, email, taxId, [type+name]',
      invoices: 'id, invoiceNumber, contactId, date, dueDate, status, total, [contactId+status], [date+status], [dueDate+status]',
      bills: 'id, billNumber, contactId, date, dueDate, status, total, [contactId+status], [date+status]',
      projects: 'id, name, status, startDate, endDate, [status+startDate]',
      boms: 'id, productId, name',
      warehouses: 'id, name, isDefault',
      workOrders: 'id, bomId, status, plannedDate, [status+plannedDate]',
      purchaseOrders: 'id, poNumber, contactId, date, status, total, [contactId+status], [date+status]',
      recurringTemplates: 'id, name, frequency, isActive, [frequency+isActive]',
      auditLog: 'id, timestamp, action, user, entityId, [timestamp+action], [entityId+timestamp]',
      settings: 'id, companyName'
    });

    // Version 4 - Drop any leftover rogue multi-entry indexes for scalar fields.
    // Important: only remove an index when it is actually multiEntry, otherwise
    // we would delete valid scalar indexes and create a schema mismatch loop.
    this.version(4).stores({
      accounts: 'id, code, type, parentId, balance, currency, [type+balance], [currency+type]',
      transactions: 'id, date, debitAccountId, creditAccountId, amount, status, reference, [date+status], [debitAccountId+date], [creditAccountId+date]',
      employees: 'id, employeeNumber, fullName, position, department, status, [department+status], [status+fullName]',
      payrollRecords: 'id, employeeId, period, date, netSalary, [employeeId+period], [period+date]',
      inventoryItems: 'id, sku, name, category, quantity, averageCost, [category+name], [quantity+category]',
      assets: 'id, name, category, purchaseDate, cost, status, [category+status], [purchaseDate+status]',
      contacts: 'id, name, type, email, taxId, [type+name]',
      invoices: 'id, invoiceNumber, contactId, date, dueDate, status, total, [contactId+status], [date+status], [dueDate+status]',
      bills: 'id, billNumber, contactId, date, dueDate, status, total, [contactId+status], [date+status]',
      projects: 'id, name, status, startDate, endDate, [status+startDate]',
      boms: 'id, productId, name',
      warehouses: 'id, name, isDefault',
      workOrders: 'id, bomId, status, plannedDate, [status+plannedDate]',
      purchaseOrders: 'id, poNumber, contactId, date, status, total, [contactId+status], [date+status]',
      recurringTemplates: 'id, name, frequency, isActive, [frequency+isActive]',
      auditLog: 'id, timestamp, action, user, entityId, [timestamp+action], [entityId+timestamp]',
      settings: 'id, companyName'
    }).upgrade(tx => {
      // Drop only rogue multiEntry indexes left by older schemas.
      const dropMultiEntryIndex = (storeName: string, indexName: string) => {
        try {
          const store = tx.idbtrans.objectStore(storeName);
          if (!Array.from(store.indexNames).includes(indexName)) {
            return;
          }

          const index = store.index(indexName);
          if (index.multiEntry) {
            store.deleteIndex(indexName);
          }
        } catch (_) { /* ignore if already absent */ }
      };
      dropMultiEntryIndex('inventoryItems', 'name');
      dropMultiEntryIndex('inventoryItems', 'sku');
      dropMultiEntryIndex('contacts', 'name');
      dropMultiEntryIndex('contacts', 'email');
    });

    // Version 5 - Reassert schema for clients affected by previous v4 index removal.
    // This non-destructive bump lets Dexie recreate any missing indexes via stores().
    this.version(5).stores({
      accounts: 'id, code, type, parentId, balance, currency, [type+balance], [currency+type]',
      transactions: 'id, date, debitAccountId, creditAccountId, amount, status, reference, [date+status], [debitAccountId+date], [creditAccountId+date]',
      employees: 'id, employeeNumber, fullName, position, department, status, [department+status], [status+fullName]',
      payrollRecords: 'id, employeeId, period, date, netSalary, [employeeId+period], [period+date]',
      inventoryItems: 'id, sku, name, category, quantity, averageCost, [category+name], [quantity+category]',
      assets: 'id, name, category, purchaseDate, cost, status, [category+status], [purchaseDate+status]',
      contacts: 'id, name, type, email, taxId, [type+name]',
      invoices: 'id, invoiceNumber, contactId, date, dueDate, status, total, [contactId+status], [date+status], [dueDate+status]',
      bills: 'id, billNumber, contactId, date, dueDate, status, total, [contactId+status], [date+status]',
      projects: 'id, name, status, startDate, endDate, [status+startDate]',
      boms: 'id, productId, name',
      warehouses: 'id, name, isDefault',
      workOrders: 'id, bomId, status, plannedDate, [status+plannedDate]',
      purchaseOrders: 'id, poNumber, contactId, date, status, total, [contactId+status], [date+status]',
      recurringTemplates: 'id, name, frequency, isActive, [frequency+isActive]',
      auditLog: 'id, timestamp, action, user, entityId, [timestamp+action], [entityId+timestamp]',
      settings: 'id, companyName'
    });

    // Version 6 - Normalize indexes to current domain fields and migrate legacy keys.
    // This keeps upgrades stable across old datasets that still contain legacy props
    // like invoiceNumber / billNumber / poNumber / isActive.
    this.version(6).stores({
      accounts: 'id, code, type, parentId, balance, currency, [type+balance], [currency+type]',
      transactions: 'id, date, debitAccountId, creditAccountId, amount, status, reference, [date+status], [debitAccountId+date], [creditAccountId+date]',
      employees: 'id, employeeNumber, fullName, position, department, status, [department+status], [status+fullName]',
      payrollRecords: 'id, employeeId, period, date, netSalary, [employeeId+period], [period+date]',
      inventoryItems: 'id, sku, name, category, quantity, averageCost, [category+name], [quantity+category]',
      assets: 'id, name, serialNumber, purchaseDate, cost, isFullyDepreciated, [purchaseDate+isFullyDepreciated]',
      contacts: 'id, name, type, email, taxId, [type+name]',
      invoices: 'id, number, contactId, customerName, date, dueDate, status, total, [contactId+status], [date+status], [dueDate+status]',
      bills: 'id, number, contactId, supplierName, date, dueDate, status, total, [contactId+status], [date+status]',
      projects: 'id, name, status, startDate, endDate, [status+startDate]',
      boms: 'id, finishedGoodId, name',
      warehouses: 'id, name, isDefault',
      workOrders: 'id, number, bomId, status, dueDate, [status+dueDate]',
      purchaseOrders: 'id, number, contactId, supplierName, expectedDate, status, total, [contactId+status], [expectedDate+status]',
      recurringTemplates: 'id, description, frequency, active, nextRunDate, [frequency+active]',
      auditLog: 'id, timestamp, action, user, entityId, [timestamp+action], [entityId+timestamp]',
      settings: 'id, companyName'
    }).upgrade(async (tx) => {
      const mapLegacyKeys = async (tableName: string, mapFn: (row: any) => any | null) => {
        const table = tx.table(tableName);
        const rows = await table.toArray();
        for (const row of rows) {
          const patch = mapFn(row);
          if (patch && Object.keys(patch).length > 0) {
            await table.update(row.id, patch);
          }
        }
      };

      await mapLegacyKeys('invoices', (row) => {
        const patch: Record<string, any> = {};
        if (!row.number && row.invoiceNumber) patch.number = row.invoiceNumber;
        return Object.keys(patch).length > 0 ? patch : null;
      });

      await mapLegacyKeys('bills', (row) => {
        const patch: Record<string, any> = {};
        if (!row.number && row.billNumber) patch.number = row.billNumber;
        return Object.keys(patch).length > 0 ? patch : null;
      });

      await mapLegacyKeys('purchaseOrders', (row) => {
        const patch: Record<string, any> = {};
        if (!row.number && row.poNumber) patch.number = row.poNumber;
        return Object.keys(patch).length > 0 ? patch : null;
      });

      await mapLegacyKeys('recurringTemplates', (row) => {
        const patch: Record<string, any> = {};
        if (!row.description && row.name) patch.description = row.name;
        if (typeof row.active !== 'boolean' && typeof row.isActive === 'boolean') patch.active = row.isActive;
        return Object.keys(patch).length > 0 ? patch : null;
      });
    });
  }
}

// Singleton instance
export const db = new SaldoDatabase();

// Auto-recover from schema conflicts (ConstraintError during upgradeneeded).
// Dexie opens lazily, so we eagerly open here to catch errors at startup
// rather than letting them surface as DatabaseClosedError in random queries.
db.open()
  .then(() => {
    // Clear any leftover recovery counter on successful open
    sessionStorage.removeItem('db_recovery_attempts');
  })
  .catch(async (err: any) => {
    const isSchemaError =
      err.name === 'DatabaseClosedError' ||
      err.name === 'ConstraintError' ||
      err.name === 'VersionError' ||
      (err.message && err.message.includes('already exists'));

    const attempts = parseInt(sessionStorage.getItem('db_recovery_attempts') || '0', 10);

    if (isSchemaError && attempts < 3) {
      console.warn(`[DB] Schema conflict detected (attempt ${attempts + 1}/3), resetting database…`, err.message);
      sessionStorage.setItem('db_recovery_attempts', String(attempts + 1));
      try {
        await Dexie.delete(DB_NAME);
      } catch (deleteErr) {
        console.error('[DB] Failed to delete database:', deleteErr);
      }
      window.location.reload();
    } else {
      console.error('[DB] Unrecoverable database error after retries:', err);
    }
  });
