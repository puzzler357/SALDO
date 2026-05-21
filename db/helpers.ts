import { db } from './schema';
import {
  Account, Transaction, Employee, PayrollRecord, InventoryItem,
  Asset, Contact, Invoice, Bill, Project, BillOfMaterials,
  Warehouse, WorkOrder, PurchaseOrder, RecurringTemplate,
  AuditLogEntry, SystemSettings
} from '../types';

/**
 * Dexie Helpers - утилиты для работы с IndexedDB
 */

// ================== ACCOUNTS ==================
export const AccountsDB = {
  getAll: () => db.accounts.toArray(),
  getById: (id: string) => db.accounts.get(id),
  add: (account: Account) => db.accounts.add(account),
  update: (id: string, changes: Partial<Account>) => db.accounts.update(id, changes),
  delete: (id: string) => db.accounts.delete(id),
  bulkAdd: (accounts: Account[]) => db.accounts.bulkAdd(accounts),
  byType: (type: string) => db.accounts.where('type').equals(type).toArray(),
  byCode: (code: string) => db.accounts.where('code').equals(code).first(),
};

// ================== TRANSACTIONS ==================
export const TransactionsDB = {
  getAll: () => db.transactions.toArray(),
  getById: (id: string) => db.transactions.get(id),
  add: (tx: Transaction) => db.transactions.add(tx),
  update: (id: string, changes: Partial<Transaction>) => db.transactions.update(id, changes),
  delete: (id: string) => db.transactions.delete(id),
  bulkAdd: (transactions: Transaction[]) => db.transactions.bulkAdd(transactions),
  byDateRange: (startDate: string, endDate: string) => 
    db.transactions.where('date').between(startDate, endDate, true, true).toArray(),
  byAccount: (accountId: string) => 
    db.transactions.where('debitAccountId').equals(accountId)
      .or('creditAccountId').equals(accountId).toArray(),
  byStatus: (status: string) => db.transactions.where('status').equals(status).toArray(),
};

// ================== EMPLOYEES ==================
export const EmployeesDB = {
  getAll: () => db.employees.toArray(),
  getById: (id: string) => db.employees.get(id),
  add: (employee: Employee) => db.employees.add(employee),
  update: (id: string, changes: Partial<Employee>) => db.employees.update(id, changes),
  delete: (id: string) => db.employees.delete(id),
  bulkAdd: (employees: Employee[]) => db.employees.bulkAdd(employees),
  byDepartment: (department: string) => db.employees.where('department').equals(department).toArray(),
  byStatus: (status: string) => db.employees.where('status').equals(status).toArray(),
};

// ================== PAYROLL RECORDS ==================
export const PayrollDB = {
  getAll: () => db.payrollRecords.toArray(),
  getById: (id: string) => db.payrollRecords.get(id),
  add: (record: PayrollRecord) => db.payrollRecords.add(record),
  update: (id: string, changes: Partial<PayrollRecord>) => db.payrollRecords.update(id, changes),
  delete: (id: string) => db.payrollRecords.delete(id),
  bulkAdd: (records: PayrollRecord[]) => db.payrollRecords.bulkAdd(records),
  byEmployee: (employeeId: string) => db.payrollRecords.where('employeeId').equals(employeeId).toArray(),
  byPeriod: (period: string) => db.payrollRecords.where('period').equals(period).toArray(),
};

// ================== INVENTORY ==================
export const InventoryDB = {
  getAll: () => db.inventoryItems.toArray(),
  getById: (id: string) => db.inventoryItems.get(id),
  add: (item: InventoryItem) => db.inventoryItems.add(item),
  update: (id: string, changes: Partial<InventoryItem>) => db.inventoryItems.update(id, changes),
  delete: (id: string) => db.inventoryItems.delete(id),
  bulkAdd: (items: InventoryItem[]) => db.inventoryItems.bulkAdd(items),
  byCategory: (category: string) => db.inventoryItems.where('category').equals(category).toArray(),
  bySKU: (sku: string) => db.inventoryItems.where('sku').equals(sku).first(),
};

// ================== ASSETS ==================
export const AssetsDB = {
  getAll: () => db.assets.toArray(),
  getById: (id: string) => db.assets.get(id),
  add: (asset: Asset) => db.assets.add(asset),
  update: (id: string, changes: Partial<Asset>) => db.assets.update(id, changes),
  delete: (id: string) => db.assets.delete(id),
  bulkAdd: (assets: Asset[]) => db.assets.bulkAdd(assets),
  byCategory: (category: string) => db.assets.where('category').equals(category).toArray(),
  byStatus: (status: string) => db.assets.where('status').equals(status).toArray(),
};

// ================== CONTACTS ==================
export const ContactsDB = {
  getAll: () => db.contacts.toArray(),
  getById: (id: string) => db.contacts.get(id),
  add: (contact: Contact) => db.contacts.add(contact),
  update: (id: string, changes: Partial<Contact>) => db.contacts.update(id, changes),
  delete: (id: string) => db.contacts.delete(id),
  bulkAdd: (contacts: Contact[]) => db.contacts.bulkAdd(contacts),
  byType: (type: string) => db.contacts.where('type').equals(type).toArray(),
};

// ================== INVOICES ==================
export const InvoicesDB = {
  getAll: () => db.invoices.toArray(),
  getById: (id: string) => db.invoices.get(id),
  add: (invoice: Invoice) => db.invoices.add(invoice),
  update: (id: string, changes: Partial<Invoice>) => db.invoices.update(id, changes),
  delete: (id: string) => db.invoices.delete(id),
  bulkAdd: (invoices: Invoice[]) => db.invoices.bulkAdd(invoices),
  byContact: (contactId: string) => db.invoices.where('contactId').equals(contactId).toArray(),
  byStatus: (status: string) => db.invoices.where('status').equals(status).toArray(),
};

// ================== BILLS ==================
export const BillsDB = {
  getAll: () => db.bills.toArray(),
  getById: (id: string) => db.bills.get(id),
  add: (bill: Bill) => db.bills.add(bill),
  update: (id: string, changes: Partial<Bill>) => db.bills.update(id, changes),
  delete: (id: string) => db.bills.delete(id),
  bulkAdd: (bills: Bill[]) => db.bills.bulkAdd(bills),
  byContact: (contactId: string) => db.bills.where('contactId').equals(contactId).toArray(),
  byStatus: (status: string) => db.bills.where('status').equals(status).toArray(),
};

// ================== PROJECTS ==================
export const ProjectsDB = {
  getAll: () => db.projects.toArray(),
  getById: (id: string) => db.projects.get(id),
  add: (project: Project) => db.projects.add(project),
  update: (id: string, changes: Partial<Project>) => db.projects.update(id, changes),
  delete: (id: string) => db.projects.delete(id),
  bulkAdd: (projects: Project[]) => db.projects.bulkAdd(projects),
  byStatus: (status: string) => db.projects.where('status').equals(status).toArray(),
};

// ================== WAREHOUSES ==================
export const WarehousesDB = {
  getAll: () => db.warehouses.toArray(),
  getById: (id: string) => db.warehouses.get(id),
  add: (warehouse: Warehouse) => db.warehouses.add(warehouse),
  update: (id: string, changes: Partial<Warehouse>) => db.warehouses.update(id, changes),
  delete: (id: string) => db.warehouses.delete(id),
};

// ================== WORK ORDERS ==================
export const WorkOrdersDB = {
  getAll: () => db.workOrders.toArray(),
  getById: (id: string) => db.workOrders.get(id),
  add: (wo: WorkOrder) => db.workOrders.add(wo),
  update: (id: string, changes: Partial<WorkOrder>) => db.workOrders.update(id, changes),
  delete: (id: string) => db.workOrders.delete(id),
  byStatus: (status: string) => db.workOrders.where('status').equals(status).toArray(),
};

// ================== PURCHASE ORDERS ==================
export const PurchaseOrdersDB = {
  getAll: () => db.purchaseOrders.toArray(),
  getById: (id: string) => db.purchaseOrders.get(id),
  add: (po: PurchaseOrder) => db.purchaseOrders.add(po),
  update: (id: string, changes: Partial<PurchaseOrder>) => db.purchaseOrders.update(id, changes),
  delete: (id: string) => db.purchaseOrders.delete(id),
  byStatus: (status: string) => db.purchaseOrders.where('status').equals(status).toArray(),
};

// ================== RECURRING TEMPLATES ==================
export const RecurringDB = {
  getAll: () => db.recurringTemplates.toArray(),
  getById: (id: string) => db.recurringTemplates.get(id),
  add: (template: RecurringTemplate) => db.recurringTemplates.add(template),
  update: (id: string, changes: Partial<RecurringTemplate>) => db.recurringTemplates.update(id, changes),
  delete: (id: string) => db.recurringTemplates.delete(id),
  getActive: async () => {
    const all = await db.recurringTemplates.toArray();
    return all.filter(t => t.active);
  },
};

// ================== AUDIT LOG ==================
export const AuditDB = {
  getAll: () => db.auditLog.toArray(),
  getById: (id: string) => db.auditLog.get(id),
  add: (entry: AuditLogEntry) => db.auditLog.add(entry),
  delete: (id: string) => db.auditLog.delete(id),
  clear: () => db.auditLog.clear(),
  byEntity: (entityId: string) => db.auditLog.where('entityId').equals(entityId).toArray(),
};

// ================== SETTINGS ==================
export const SettingsDB = {
  get: () => db.settings.get('main'),
  set: (settings: SystemSettings) => db.settings.put({ ...settings, id: 'main' } as any),
  update: (changes: Partial<SystemSettings>) => db.settings.update('main', changes),
};

// ================== BOMs ==================
export const BOMsDB = {
  getAll: () => db.boms.toArray(),
  getById: (id: string) => db.boms.get(id),
  add: (bom: BillOfMaterials) => db.boms.add(bom),
  update: (id: string, changes: Partial<BillOfMaterials>) => db.boms.update(id, changes),
  delete: (id: string) => db.boms.delete(id),
};
