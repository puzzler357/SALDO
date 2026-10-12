/**
 * One-off import of the legacy stores into SQLite.
 *
 * The data sat in two places at once. AccountingContext wrote whole arrays to
 * localStorage, while the module screens also wrote the same entities into
 * IndexedDB through Dexie. Both were live, so neither can simply be ignored.
 *
 * Precedence follows what the app itself did: every module read
 * `localStorage.length > 0 ? localStorage : dexie`, so localStorage is what the
 * user has been looking at and it wins on conflicts. Rows that exist only in
 * IndexedDB are still brought over, which makes the result the union of the two
 * and means nothing is dropped either way.
 *
 * Neither legacy store is erased here. Until the migration has been confirmed in
 * daily use, the old copy is the rollback, and this is an accounting database.
 */

import type {
  Account, Asset, AuditLogEntry, Bill, BillOfMaterials, Contact, Employee,
  InventoryItem, Invoice, PayrollRecord, Project, PurchaseOrder,
  RecurringTemplate, SystemSettings, Transaction, Warehouse, WorkOrder
} from '../../types';
import { db as legacyDexie } from '../schema';
import { getDb } from './connection';
import {
  AccountsRepo, AssetsRepo, AuditRepo, BillsRepo, BomsRepo, BudgetsRepo,
  ContactsRepo, EmployeesRepo, FlagsRepo, InventoryRepo, InvoicesRepo,
  PayrollRepo, PayrollRunsRepo, ProjectsRepo, PurchaseOrdersRepo, RecurringRepo,
  SettingsRepo, TransactionsRepo, WarehousesRepo, WorkOrdersRepo,
  type StoredPayrollRun
} from './repositories';

const MIGRATION_SOURCE = 'legacy-storage';

/** Scope name for the bills whose stock has already been posted. */
export const INVENTORY_SYNCED_BILLS = 'inventory-synced-bills';

export interface ImportReport {
  /** True when a previous run already imported everything. */
  alreadyDone: boolean;
  counts: Record<string, number>;
  warnings: string[];
}

export async function importLegacyData(): Promise<ImportReport> {
  const db = await getDb();

  const done = await db.select<{ total: number }>(
    'SELECT count(*) AS total FROM migration_log WHERE source = ?',
    [MIGRATION_SOURCE]
  );
  if ((done[0]?.total ?? 0) > 0) {
    return { alreadyDone: true, counts: {}, warnings: [] };
  }

  const warnings: string[] = [];
  const counts: Record<string, number> = {};
  const dexie = await readDexie(warnings);

  const accounts = merge(readArray<Account>('saldo_accounts', warnings), dexie.accounts);
  const transactions = merge(readArray<Transaction>('saldo_transactions', warnings), dexie.transactions);
  const contacts = merge(readArray<Contact>('saldo_contacts', warnings), dexie.contacts);
  const invoices = merge(readArray<Invoice>('saldo_invoices', warnings), dexie.invoices);
  const bills = merge(readArray<Bill>('saldo_bills', warnings), dexie.bills);
  const purchaseOrders = merge(
    readArray<PurchaseOrder>('saldo_purchaseorders', warnings),
    dexie.purchaseOrders
  );
  const inventory = merge(readArray<InventoryItem>('saldo_inventory', warnings), dexie.inventoryItems);
  const warehouses = merge(readArray<Warehouse>('saldo_warehouses', warnings), dexie.warehouses);
  const boms = merge(readArray<BillOfMaterials>('saldo_boms', warnings), dexie.boms);
  const workOrders = merge(readArray<WorkOrder>('saldo_workorders', warnings), dexie.workOrders);
  const projects = merge(readArray<Project>('saldo_projects', warnings), dexie.projects);
  const recurring = merge(
    readArray<RecurringTemplate>('saldo_recurring', warnings),
    dexie.recurringTemplates
  );
  const audit = merge(readArray<AuditLogEntry>('saldo_audit', warnings), dexie.auditLog);

  // Never had a localStorage key - the module screens only ever wrote them to Dexie.
  const employees = merge<Employee>([], dexie.employees);
  const payroll = merge<PayrollRecord>([], dexie.payrollRecords);
  const assets = merge<Asset>([], dexie.assets);

  await AccountsRepo.replaceAll(accounts);
  await TransactionsRepo.replaceAll(transactions);
  await ContactsRepo.replaceAll(contacts);
  await WarehousesRepo.replaceAll(warehouses);
  await InventoryRepo.replaceAll(inventory);
  await InvoicesRepo.replaceAll(invoices);
  await BillsRepo.replaceAll(bills);
  await PurchaseOrdersRepo.replaceAll(purchaseOrders);
  await BomsRepo.replaceAll(boms);
  await WorkOrdersRepo.replaceAll(workOrders);
  await ProjectsRepo.replaceAll(projects);
  await RecurringRepo.replaceAll(recurring);
  await AuditRepo.replaceAll(audit);
  await EmployeesRepo.replaceAll(employees);
  await PayrollRepo.replaceAll(payroll);
  await AssetsRepo.replaceAll(assets);

  counts.accounts = accounts.length;
  counts.transactions = transactions.length;
  counts.contacts = contacts.length;
  counts.warehouses = warehouses.length;
  counts.inventoryItems = inventory.length;
  counts.invoices = invoices.length;
  counts.bills = bills.length;
  counts.purchaseOrders = purchaseOrders.length;
  counts.boms = boms.length;
  counts.workOrders = workOrders.length;
  counts.projects = projects.length;
  counts.recurringTemplates = recurring.length;
  counts.auditLog = audit.length;
  counts.employees = employees.length;
  counts.payrollRecords = payroll.length;
  counts.assets = assets.length;

  const settings = readObject<SystemSettings>('saldo_settings', warnings) ?? dexie.settings;
  if (settings) {
    await SettingsRepo.save(settings);
    counts.settings = 1;
  }

  // Screen-owned collections that never had a Dexie table of their own.
  const budgets = readObject<Record<string, number>>('saldo_budgets', warnings);
  if (budgets && Object.keys(budgets).length) {
    await BudgetsRepo.save(budgets);
    counts.budgets = Object.keys(budgets).length;
  }

  const payrollRuns = readArray<StoredPayrollRun>('saldo_payroll_runs', warnings);
  if (payrollRuns.length) {
    await PayrollRunsRepo.replaceAll(payrollRuns);
    counts.payrollRuns = payrollRuns.length;
  }

  // Without this list a second inventory posting would double the quantities.
  const syncedBills = readArray<string>('saldo_inventory_synced_bills', warnings, false);
  if (syncedBills.length) {
    await FlagsRepo.add(INVENTORY_SYNCED_BILLS, syncedBills);
    counts.syncedBillFlags = syncedBills.length;
  }

  const total = Object.values(counts).reduce((sum, value) => sum + value, 0);
  await db.run(
    'INSERT INTO migration_log (source, imported_at, row_count, details) VALUES (?, ?, ?, ?)',
    [MIGRATION_SOURCE, new Date().toISOString(), total, JSON.stringify({ counts, warnings })]
  );

  console.log(`[SQLite] Imported ${total} rows from the legacy stores`, counts);
  if (warnings.length) {
    console.warn('[SQLite] Import warnings:', warnings);
  }

  return { alreadyDone: false, counts, warnings };
}

/**
 * Union of two collections keyed by id, with the first winning.
 *
 * Entries without an id are kept rather than dropped: losing a row silently is
 * worse than carrying one the UI may not be able to address.
 */
function merge<T extends { id?: string }>(primary: T[], secondary: T[]): T[] {
  const byId = new Map<string, T>();
  const unkeyed: T[] = [];

  for (const entity of [...secondary, ...primary]) {
    entity?.id ? byId.set(entity.id, entity) : unkeyed.push(entity);
  }

  return [...byId.values(), ...unkeyed];
}

/**
 * The legacy stores were written before the product was renamed, so anything
 * already on disk carries the old `gas_` prefix. Both spellings are read here:
 * these keys name history, not the current build, and a store that predates
 * the rename is exactly the one this import exists for.
 */
function legacyItem(key: string): string | null {
  const current = localStorage.getItem(key);
  if (current !== null) return current;
  if (!key.startsWith('saldo_')) return null;
  return localStorage.getItem(`gas_${key.slice('saldo_'.length)}`);
}

function readArray<T>(key: string, warnings: string[], expectObjects = true): T[] {
  const raw = legacyItem(key);
  if (!raw) return [];

  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      warnings.push(`${key}: expected an array, found ${typeof parsed}`);
      return [];
    }
    return expectObjects ? parsed.filter(entry => entry && typeof entry === 'object') : parsed;
  } catch {
    warnings.push(`${key}: malformed JSON, skipped`);
    return [];
  }
}

function readObject<T>(key: string, warnings: string[]): T | undefined {
  const raw = legacyItem(key);
  if (!raw) return undefined;

  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as T) : undefined;
  } catch {
    warnings.push(`${key}: malformed JSON, skipped`);
    return undefined;
  }
}

/**
 * Reads every Dexie table.
 *
 * A failure here must not abort the import: a browser whose IndexedDB is
 * corrupt - a state this app has hit before - would otherwise keep its
 * localStorage data out of SQLite too.
 */
async function readDexie(warnings: string[]) {
  const empty = {
    accounts: [] as Account[],
    transactions: [] as Transaction[],
    contacts: [] as Contact[],
    invoices: [] as Invoice[],
    bills: [] as Bill[],
    purchaseOrders: [] as PurchaseOrder[],
    inventoryItems: [] as InventoryItem[],
    warehouses: [] as Warehouse[],
    boms: [] as BillOfMaterials[],
    workOrders: [] as WorkOrder[],
    projects: [] as Project[],
    recurringTemplates: [] as RecurringTemplate[],
    auditLog: [] as AuditLogEntry[],
    employees: [] as Employee[],
    payrollRecords: [] as PayrollRecord[],
    assets: [] as Asset[],
    settings: undefined as SystemSettings | undefined
  };

  try {
    const [
      accounts, transactions, contacts, invoices, bills, purchaseOrders,
      inventoryItems, warehouses, boms, workOrders, projects,
      recurringTemplates, auditLog, employees, payrollRecords, assets, settings
    ] = await Promise.all([
      legacyDexie.accounts.toArray(),
      legacyDexie.transactions.toArray(),
      legacyDexie.contacts.toArray(),
      legacyDexie.invoices.toArray(),
      legacyDexie.bills.toArray(),
      legacyDexie.purchaseOrders.toArray(),
      legacyDexie.inventoryItems.toArray(),
      legacyDexie.warehouses.toArray(),
      legacyDexie.boms.toArray(),
      legacyDexie.workOrders.toArray(),
      legacyDexie.projects.toArray(),
      legacyDexie.recurringTemplates.toArray(),
      legacyDexie.auditLog.toArray(),
      legacyDexie.employees.toArray(),
      legacyDexie.payrollRecords.toArray(),
      legacyDexie.assets.toArray(),
      legacyDexie.settings.toArray()
    ]);

    return {
      accounts, transactions, contacts, invoices, bills, purchaseOrders,
      inventoryItems, warehouses, boms, workOrders, projects,
      recurringTemplates, auditLog, employees, payrollRecords, assets,
      settings: settings[0] as SystemSettings | undefined
    };
  } catch (error) {
    warnings.push(
      `IndexedDB unreadable, imported localStorage only: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
    return empty;
  }
}
