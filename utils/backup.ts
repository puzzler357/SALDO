import {
  Account, Asset, AuditLogEntry, Bill, BillOfMaterials, Contact, Employee,
  InventoryItem, Invoice, Language, PayrollRecord, Project, PurchaseOrder,
  RecurringTemplate, SystemSettings, ThemeMode, Transaction, Warehouse, WorkOrder
} from '../types';
import {
  AccountsRepo, AssetsRepo, AuditRepo, BillsRepo, BomsRepo, ContactsRepo,
  EmployeesRepo, InventoryRepo, InvoicesRepo, PayrollRepo, ProjectsRepo,
  PurchaseOrdersRepo, RecurringRepo, SettingsRepo, TransactionsRepo,
  WarehousesRepo, WorkOrdersRepo
} from '../db/sql/repositories';
import { todayISO } from './dates';

/**
 * Backup file contents.
 *
 * Version 1 files carried six collections; everything else the app stored was
 * lost on restore. The fields added in version 2 are optional so those older
 * files still load - they simply restore nothing into the tables they never had.
 */
export interface BackupData {
  version: string;
  timestamp: string;
  accounts: Account[];
  transactions: Transaction[];
  settings: SystemSettings;
  employees: Employee[];
  inventory: InventoryItem[];
  assets: Asset[];
  contacts?: Contact[];
  invoices?: Invoice[];
  bills?: Bill[];
  purchaseOrders?: PurchaseOrder[];
  projects?: Project[];
  warehouses?: Warehouse[];
  boms?: BillOfMaterials[];
  workOrders?: WorkOrder[];
  payrollRecords?: PayrollRecord[];
  recurringTemplates?: RecurringTemplate[];
  auditLog?: AuditLogEntry[];
  preferences: {
    language: Language;
    theme: ThemeMode;
  };
}

/**
 * Reads the whole database into a backup object.
 *
 * Asynchronous now that the data lives in SQLite rather than in localStorage.
 * Interface preferences are still read synchronously because they never moved.
 */
export const createBackup = async (): Promise<BackupData> => {
  const [
    accounts, transactions, settings, employees, inventory, assets, contacts,
    invoices, bills, purchaseOrders, projects, warehouses, boms, workOrders,
    payrollRecords, recurringTemplates, auditLog
  ] = await Promise.all([
    AccountsRepo.getAll(),
    TransactionsRepo.getAll(),
    SettingsRepo.get(),
    EmployeesRepo.getAll(),
    InventoryRepo.getAll(),
    AssetsRepo.getAll(),
    ContactsRepo.getAll(),
    InvoicesRepo.getAll(),
    BillsRepo.getAll(),
    PurchaseOrdersRepo.getAll(),
    ProjectsRepo.getAll(),
    WarehousesRepo.getAll(),
    BomsRepo.getAll(),
    WorkOrdersRepo.getAll(),
    PayrollRepo.getAll(),
    RecurringRepo.getAll(),
    AuditRepo.getAll()
  ]);

  return {
    version: '2.0',
    timestamp: new Date().toISOString(),
    accounts,
    transactions,
    settings: (settings ?? {}) as SystemSettings,
    employees,
    inventory,
    assets,
    contacts,
    invoices,
    bills,
    purchaseOrders,
    projects,
    warehouses,
    boms,
    workOrders,
    payrollRecords,
    recurringTemplates,
    auditLog,
    preferences: {
      language: (localStorage.getItem('saldo_language') as Language) || Language.RU,
      theme: (localStorage.getItem('app-theme') as ThemeMode) || 'auto'
    }
  };
};

export const downloadBackup = (data: BackupData) => {
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `saldo_backup_${todayISO()}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};

/**
 * Restores a backup over the current database.
 *
 * Each collection is replaced in its own transaction rather than all of them in
 * one, so a failure part-way leaves the tables already written in their restored
 * state. The caller reloads afterwards, which is what makes that acceptable:
 * nothing is running on a half-restored database.
 *
 * A collection missing from the file is left untouched instead of being cleared,
 * so restoring a version 1 backup cannot wipe the tables it knows nothing about.
 */
export const restoreBackup = async (file: File): Promise<boolean> => {
  const json = await file.text();
  const data = JSON.parse(json) as BackupData;

  if (!data.accounts || !data.transactions) {
    throw new Error('Invalid backup file format');
  }

  await AccountsRepo.replaceAll(data.accounts);
  await TransactionsRepo.replaceAll(data.transactions);
  if (data.settings) await SettingsRepo.save(data.settings);
  if (data.employees) await EmployeesRepo.replaceAll(data.employees);
  if (data.inventory) await InventoryRepo.replaceAll(data.inventory);
  if (data.assets) await AssetsRepo.replaceAll(data.assets);
  if (data.contacts) await ContactsRepo.replaceAll(data.contacts);
  if (data.invoices) await InvoicesRepo.replaceAll(data.invoices);
  if (data.bills) await BillsRepo.replaceAll(data.bills);
  if (data.purchaseOrders) await PurchaseOrdersRepo.replaceAll(data.purchaseOrders);
  if (data.projects) await ProjectsRepo.replaceAll(data.projects);
  if (data.warehouses) await WarehousesRepo.replaceAll(data.warehouses);
  if (data.boms) await BomsRepo.replaceAll(data.boms);
  if (data.workOrders) await WorkOrdersRepo.replaceAll(data.workOrders);
  if (data.payrollRecords) await PayrollRepo.replaceAll(data.payrollRecords);
  if (data.recurringTemplates) await RecurringRepo.replaceAll(data.recurringTemplates);
  if (data.auditLog) await AuditRepo.replaceAll(data.auditLog);

  if (data.preferences) {
    localStorage.setItem('saldo_language', data.preferences.language);
    localStorage.setItem('app-theme', data.preferences.theme);
  }

  return true;
};
