/**
 * Entity helpers used by the module screens.
 *
 * The API is unchanged from the Dexie version - same names, same signatures -
 * but every call now goes to SQLite. Keeping the surface identical is what let
 * the seventeen screens that import from here move over without being touched,
 * and it keeps the diff of this migration reviewable.
 *
 * New code should prefer db/sql/repositories directly; this module exists for
 * the callers that predate it.
 */

import {
  Account, Asset, AuditLogEntry, Bill, BillOfMaterials, Contact, Employee,
  InventoryItem, Invoice, PayrollRecord, Project, PurchaseOrder,
  RecurringTemplate, SystemSettings, Transaction, Warehouse, WorkOrder
} from '../types';
import { getDb } from './sql/connection';
import {
  AccountsRepo, AssetsRepo, AuditRepo, BillsRepo, BomsRepo, ContactsRepo,
  EmployeesRepo, InventoryRepo, InvoicesRepo, PayrollRepo, ProjectsRepo,
  PurchaseOrdersRepo, RecurringRepo, SettingsRepo, TransactionsRepo,
  WarehousesRepo, WorkOrdersRepo
} from './sql/repositories';

/**
 * Applies a partial change to a document that owns child rows.
 *
 * The document repositories write a whole document at a time, because their
 * lines have to be replaced as a set. A field-level update is therefore a read,
 * a merge and a write rather than a single UPDATE.
 */
async function patchDocument<T extends { id: string }>(
  repo: { getById(id: string): Promise<T | undefined>; put(entity: T): Promise<void> },
  id: string,
  changes: Partial<T>
): Promise<void> {
  const current = await repo.getById(id);
  if (!current) return;
  await repo.put({ ...current, ...changes });
}

// ================== ACCOUNTS ==================
export const AccountsDB = {
  getAll: () => AccountsRepo.getAll(),
  getById: (id: string) => AccountsRepo.getById(id),
  add: (account: Account) => AccountsRepo.put(account),
  update: (id: string, changes: Partial<Account>) => AccountsRepo.update(id, changes),
  delete: (id: string) => AccountsRepo.delete(id),
  bulkAdd: (accounts: Account[]) => AccountsRepo.putMany(accounts),
  byType: (type: string) => AccountsRepo.getBy('type', type),
  byCode: async (code: string) => (await AccountsRepo.getBy('code', code))[0],
};

// ================== TRANSACTIONS ==================
export const TransactionsDB = {
  getAll: () => TransactionsRepo.getAll(),
  getById: (id: string) => TransactionsRepo.getById(id),
  add: (tx: Transaction) => TransactionsRepo.put(tx),
  update: (id: string, changes: Partial<Transaction>) => TransactionsRepo.update(id, changes),
  delete: (id: string) => TransactionsRepo.delete(id),
  bulkAdd: (transactions: Transaction[]) => TransactionsRepo.putMany(transactions),

  byDateRange: async (startDate: string, endDate: string) => {
    // Dates are ISO strings, so a plain BETWEEN orders them correctly.
    const db = await getDb();
    const rows = await db.select<Record<string, any>>(
      'SELECT id FROM transactions WHERE date BETWEEN ? AND ? ORDER BY date',
      [startDate, endDate]
    );
    const ids = new Set(rows.map(row => row.id));
    return (await TransactionsRepo.getAll()).filter(tx => ids.has(tx.id));
  },

  byAccount: async (accountId: string) => {
    const [debits, credits] = await Promise.all([
      TransactionsRepo.getBy('debitAccountId', accountId),
      TransactionsRepo.getBy('creditAccountId', accountId)
    ]);
    // A transaction can hit the same account on both sides; return it once.
    const byId = new Map([...debits, ...credits].map(tx => [tx.id, tx]));
    return [...byId.values()];
  },

  byStatus: (status: string) => TransactionsRepo.getBy('status', status),
};

// ================== EMPLOYEES ==================
export const EmployeesDB = {
  getAll: () => EmployeesRepo.getAll(),
  getById: (id: string) => EmployeesRepo.getById(id),
  add: (employee: Employee) => EmployeesRepo.put(employee),
  update: (id: string, changes: Partial<Employee>) => EmployeesRepo.update(id, changes),
  delete: (id: string) => EmployeesRepo.delete(id),
  bulkAdd: (employees: Employee[]) => EmployeesRepo.putMany(employees),
  byDepartment: (department: string) => EmployeesRepo.getBy('department', department),
  byStatus: (status: string) => EmployeesRepo.getBy('status', status),
};

// ================== PAYROLL RECORDS ==================
export const PayrollDB = {
  getAll: () => PayrollRepo.getAll(),
  getById: (id: string) => PayrollRepo.getById(id),
  add: (record: PayrollRecord) => PayrollRepo.put(record),
  update: (id: string, changes: Partial<PayrollRecord>) => PayrollRepo.update(id, changes),
  delete: (id: string) => PayrollRepo.delete(id),
  bulkAdd: (records: PayrollRecord[]) => PayrollRepo.putMany(records),
  byEmployee: (employeeId: string) => PayrollRepo.getBy('employeeId', employeeId),
  byPeriod: (period: string) => PayrollRepo.getBy('period', period),
};

// ================== INVENTORY ==================
export const InventoryDB = {
  getAll: () => InventoryRepo.getAll(),
  getById: (id: string) => InventoryRepo.getById(id),
  add: (item: InventoryItem) => InventoryRepo.put(item),

  update: async (id: string, changes: Partial<InventoryItem>) => {
    // Goes through the document path because stockByLocation lives in its own
    // table and has to be rewritten with the item.
    const current = await InventoryRepo.getById(id);
    if (!current) return;
    await InventoryRepo.put({ ...current, ...changes });
  },

  delete: (id: string) => InventoryRepo.delete(id),

  bulkAdd: async (items: InventoryItem[]) => {
    for (const item of items) await InventoryRepo.put(item);
  },

  byCategory: async (category: string) =>
    (await InventoryRepo.getAll()).filter(item => item.category === category),

  bySKU: async (sku: string) => (await InventoryRepo.getAll()).find(item => item.sku === sku),
};

// ================== ASSETS ==================
export const AssetsDB = {
  getAll: () => AssetsRepo.getAll(),
  getById: (id: string) => AssetsRepo.getById(id),
  add: (asset: Asset) => AssetsRepo.put(asset),
  update: (id: string, changes: Partial<Asset>) => AssetsRepo.update(id, changes),
  delete: (id: string) => AssetsRepo.delete(id),
  bulkAdd: (assets: Asset[]) => AssetsRepo.putMany(assets),

  // The Asset type carries neither category nor status; the old Dexie indexes
  // for them matched nothing. Filtering keeps the callers compiling and the
  // result honest - an empty list - instead of querying a column that does not
  // exist and failing at runtime.
  byCategory: async (category: string) =>
    (await AssetsRepo.getAll()).filter(asset => (asset as any).category === category),
  byStatus: async (status: string) =>
    (await AssetsRepo.getAll()).filter(asset => (asset as any).status === status),
};

// ================== CONTACTS ==================
export const ContactsDB = {
  getAll: () => ContactsRepo.getAll(),
  getById: (id: string) => ContactsRepo.getById(id),
  add: (contact: Contact) => ContactsRepo.put(contact),
  update: (id: string, changes: Partial<Contact>) => ContactsRepo.update(id, changes),
  delete: (id: string) => ContactsRepo.delete(id),
  bulkAdd: (contacts: Contact[]) => ContactsRepo.putMany(contacts),
  byType: (type: string) => ContactsRepo.getBy('type', type),
};

// ================== INVOICES ==================
export const InvoicesDB = {
  getAll: () => InvoicesRepo.getAll(),
  getById: (id: string) => InvoicesRepo.getById(id),
  add: (invoice: Invoice) => InvoicesRepo.put(invoice),
  update: (id: string, changes: Partial<Invoice>) => patchDocument(InvoicesRepo, id, changes),
  delete: (id: string) => InvoicesRepo.delete(id),
  bulkAdd: async (invoices: Invoice[]) => {
    for (const invoice of invoices) await InvoicesRepo.put(invoice);
  },
  byContact: async (contactId: string) =>
    (await InvoicesRepo.getAll()).filter(invoice => invoice.contactId === contactId),
  byStatus: async (status: string) =>
    (await InvoicesRepo.getAll()).filter(invoice => invoice.status === status),
};

// ================== BILLS ==================
export const BillsDB = {
  getAll: () => BillsRepo.getAll(),
  getById: (id: string) => BillsRepo.getById(id),
  add: (bill: Bill) => BillsRepo.put(bill),
  update: (id: string, changes: Partial<Bill>) => patchDocument(BillsRepo, id, changes),
  delete: (id: string) => BillsRepo.delete(id),
  bulkAdd: async (bills: Bill[]) => {
    for (const bill of bills) await BillsRepo.put(bill);
  },
  byContact: async (contactId: string) =>
    (await BillsRepo.getAll()).filter(bill => bill.contactId === contactId),
  byStatus: async (status: string) =>
    (await BillsRepo.getAll()).filter(bill => bill.status === status),
};

// ================== PROJECTS ==================
export const ProjectsDB = {
  getAll: () => ProjectsRepo.getAll(),
  getById: (id: string) => ProjectsRepo.getById(id),
  add: (project: Project) => ProjectsRepo.put(project),
  update: (id: string, changes: Partial<Project>) => ProjectsRepo.update(id, changes),
  delete: (id: string) => ProjectsRepo.delete(id),
  bulkAdd: (projects: Project[]) => ProjectsRepo.putMany(projects),
  byStatus: (status: string) => ProjectsRepo.getBy('status', status),
};

// ================== WAREHOUSES ==================
export const WarehousesDB = {
  getAll: () => WarehousesRepo.getAll(),
  getById: (id: string) => WarehousesRepo.getById(id),
  add: (warehouse: Warehouse) => WarehousesRepo.put(warehouse),
  update: (id: string, changes: Partial<Warehouse>) => WarehousesRepo.update(id, changes),
  delete: (id: string) => WarehousesRepo.delete(id),
};

// ================== WORK ORDERS ==================
export const WorkOrdersDB = {
  getAll: () => WorkOrdersRepo.getAll(),
  getById: (id: string) => WorkOrdersRepo.getById(id),
  add: (wo: WorkOrder) => WorkOrdersRepo.put(wo),
  update: (id: string, changes: Partial<WorkOrder>) => WorkOrdersRepo.update(id, changes),
  delete: (id: string) => WorkOrdersRepo.delete(id),
  byStatus: (status: string) => WorkOrdersRepo.getBy('status', status),
};

// ================== PURCHASE ORDERS ==================
export const PurchaseOrdersDB = {
  getAll: () => PurchaseOrdersRepo.getAll(),
  getById: (id: string) => PurchaseOrdersRepo.getById(id),
  add: (po: PurchaseOrder) => PurchaseOrdersRepo.put(po),
  update: (id: string, changes: Partial<PurchaseOrder>) =>
    patchDocument(PurchaseOrdersRepo, id, changes),
  delete: (id: string) => PurchaseOrdersRepo.delete(id),
  byStatus: async (status: string) =>
    (await PurchaseOrdersRepo.getAll()).filter(po => po.status === status),
};

// ================== RECURRING TEMPLATES ==================
export const RecurringDB = {
  getAll: () => RecurringRepo.getAll(),
  getById: (id: string) => RecurringRepo.getById(id),
  add: (template: RecurringTemplate) => RecurringRepo.put(template),
  update: (id: string, changes: Partial<RecurringTemplate>) => RecurringRepo.update(id, changes),
  delete: (id: string) => RecurringRepo.delete(id),
  getActive: async () => (await RecurringRepo.getAll()).filter(template => template.active),
};

// ================== AUDIT LOG ==================
export const AuditDB = {
  getAll: () => AuditRepo.getAll(),
  getById: (id: string) => AuditRepo.getById(id),
  add: (entry: AuditLogEntry) => AuditRepo.put(entry),
  delete: (id: string) => AuditRepo.delete(id),
  clear: () => AuditRepo.clear(),
  byEntity: (entityId: string) => AuditRepo.getBy('entityId', entityId),
};

// ================== SETTINGS ==================
export const SettingsDB = {
  get: () => SettingsRepo.get(),
  set: (settings: SystemSettings) => SettingsRepo.save(settings),
  update: async (changes: Partial<SystemSettings>) => {
    const current = await SettingsRepo.get();
    if (!current) return;
    await SettingsRepo.save({ ...current, ...changes });
  },
};

// ================== BOMs ==================
export const BOMsDB = {
  getAll: () => BomsRepo.getAll(),
  getById: async (id: string) => (await BomsRepo.getAll()).find(bom => bom.id === id),
  add: (bom: BillOfMaterials) => BomsRepo.put(bom),
  update: async (id: string, changes: Partial<BillOfMaterials>) => {
    const current = (await BomsRepo.getAll()).find(bom => bom.id === id);
    if (!current) return;
    await BomsRepo.put({ ...current, ...changes });
  },
  delete: (id: string) => BomsRepo.delete(id),
};
