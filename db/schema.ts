import Dexie, { Table } from 'dexie';
import { 
  Account, Transaction, Employee, PayrollRecord, InventoryItem, 
  Asset, Contact, Invoice, Bill, Project, BillOfMaterials, 
  Warehouse, WorkOrder, PurchaseOrder, RecurringTemplate, 
  AuditLogEntry, SystemSettings 
} from '../types';

export class GASDatabase extends Dexie {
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
    super('GAS_DB');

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

    // Version 4 - Drop any leftover rogue multi-entry indexes (*name, *sku, *email)
    // that may have been created by the original v2-only schema on browsers that
    // ran successfully before version 1 was introduced.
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
      // Explicitly drop multi-entry indexes that the original schema v2 created
      // but are no longer defined. Dexie won't auto-drop them because our corrected
      // v2/v3 definitions never listed them, so Dexie has no diff baseline for them.
      const dropIndex = (storeName: string, indexName: string) => {
        try {
          const store = tx.idbtrans.objectStore(storeName);
          if (Array.from(store.indexNames).includes(indexName)) {
            store.deleteIndex(indexName);
          }
        } catch (_) { /* ignore if already absent */ }
      };
      dropIndex('inventoryItems', 'name');   // will be re-created as simple below
      dropIndex('inventoryItems', 'sku');
      dropIndex('contacts', 'name');
      dropIndex('contacts', 'email');
    });
  }
}

// Singleton instance
export const db = new GASDatabase();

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
        await Dexie.delete('GAS_DB');
      } catch (deleteErr) {
        console.error('[DB] Failed to delete database:', deleteErr);
      }
      window.location.reload();
    } else {
      console.error('[DB] Unrecoverable database error after retries:', err);
    }
  });
