import { db } from './schema';
import { Language, ThemeMode } from '../types';

/**
 * Удаление базы данных (для решения конфликтов)
 */
export async function clearDatabase(): Promise<void> {
  console.log('[Migration] Clearing IndexedDB...');
  
  // Проверяем, не перезагружались ли мы уже
  const reloadFlag = sessionStorage.getItem('db_cleared');
  if (reloadFlag) {
    console.error('[Migration] Database was already cleared, but error persists. Manual intervention required.');
    sessionStorage.removeItem('db_cleared');
    return;
  }
  
  try {
    await db.delete();
    console.log('[Migration] Database cleared successfully');
    
    // Устанавливаем флаг и перезагружаем только один раз
    sessionStorage.setItem('db_cleared', 'true');
    setTimeout(() => {
      window.location.reload();
    }, 100);
  } catch (error) {
    console.error('[Migration] Error clearing database:', error);
  }
}

/**
 * Миграция данных из localStorage в IndexedDB (Dexie)
 */
export async function migrateFromLocalStorage(): Promise<void> {
  console.log('[Migration] Starting migration from localStorage to IndexedDB...');

  try {
    // Проверяем, есть ли уже данные в Dexie (любая таблица)
    const [accountsCount, employeesCount, inventoryCount] = await Promise.all([
      db.accounts.count(),
      db.employees.count(),
      db.inventoryItems.count(),
    ]);
    if (accountsCount > 0 || employeesCount > 0 || inventoryCount > 0) {
      console.log('[Migration] Data already exists in IndexedDB, skipping migration');
      return;
    }

    // Читаем данные из localStorage
    const accounts = JSON.parse(localStorage.getItem('gas_accounts') || '[]');
    const transactions = JSON.parse(localStorage.getItem('gas_transactions') || '[]');
    const employees = JSON.parse(localStorage.getItem('gas_employees') || '[]');
    const payrollRecords = JSON.parse(localStorage.getItem('gas_payroll') || '[]');
    const inventoryItems = JSON.parse(localStorage.getItem('gas_inventory') || '[]');
    const assets = JSON.parse(localStorage.getItem('gas_assets') || '[]');
    const contacts = JSON.parse(localStorage.getItem('gas_contacts') || '[]');
    const invoices = JSON.parse(localStorage.getItem('gas_invoices') || '[]');
    const bills = JSON.parse(localStorage.getItem('gas_bills') || '[]');
    const projects = JSON.parse(localStorage.getItem('gas_projects') || '[]');
    const boms = JSON.parse(localStorage.getItem('gas_boms') || '[]');
    const warehouses = JSON.parse(localStorage.getItem('gas_warehouses') || '[]');
    const workOrders = JSON.parse(localStorage.getItem('gas_workorders') || '[]');
    const purchaseOrders = JSON.parse(localStorage.getItem('gas_purchaseorders') || '[]');
    const recurringTemplates = JSON.parse(localStorage.getItem('gas_recurring') || '[]');
    const auditLog = JSON.parse(localStorage.getItem('gas_audit') || '[]');
    const settings = JSON.parse(localStorage.getItem('gas_settings') || '{}');

    // Выполняем миграцию в транзакции
    await db.transaction('rw', [
      db.accounts,
      db.transactions,
      db.employees,
      db.payrollRecords,
      db.inventoryItems,
      db.assets,
      db.contacts,
      db.invoices,
      db.bills,
      db.projects,
      db.boms,
      db.warehouses,
      db.workOrders,
      db.purchaseOrders,
      db.recurringTemplates,
      db.auditLog,
      db.settings
    ], async () => {
      if (accounts.length > 0) await db.accounts.bulkPut(accounts);
      if (transactions.length > 0) await db.transactions.bulkPut(transactions);
      if (employees.length > 0) await db.employees.bulkPut(employees);
      if (payrollRecords.length > 0) await db.payrollRecords.bulkPut(payrollRecords);
      if (inventoryItems.length > 0) await db.inventoryItems.bulkPut(inventoryItems);
      if (assets.length > 0) await db.assets.bulkPut(assets);
      if (contacts.length > 0) await db.contacts.bulkPut(contacts);
      if (invoices.length > 0) await db.invoices.bulkPut(invoices);
      if (bills.length > 0) await db.bills.bulkPut(bills);
      if (projects.length > 0) await db.projects.bulkPut(projects);
      if (boms.length > 0) await db.boms.bulkPut(boms);
      if (warehouses.length > 0) await db.warehouses.bulkPut(warehouses);
      if (workOrders.length > 0) await db.workOrders.bulkPut(workOrders);
      if (purchaseOrders.length > 0) await db.purchaseOrders.bulkPut(purchaseOrders);
      if (recurringTemplates.length > 0) await db.recurringTemplates.bulkPut(recurringTemplates);
      if (auditLog.length > 0) await db.auditLog.bulkPut(auditLog);
      
      // Settings - единственная запись
      if (settings.companyName) {
        await db.settings.put({ ...settings, id: 'main' });
      }
    });

    console.log('[Migration] Successfully migrated data to IndexedDB');
    console.log(`[Migration] Stats: ${accounts.length} accounts, ${transactions.length} transactions, ${employees.length} employees`);

  } catch (error: any) {
    console.error('[Migration] Error during migration:', error);
    
    // Если ошибка связана с конфликтом индексов, рекомендуем очистить БД вручную
    if (error.name === 'DatabaseClosedError' || 
        error.message?.includes('index') || 
        error.message?.includes('ConstraintError')) {
      console.warn('[Migration] Database conflict detected. If the problem persists, clear IndexedDB manually from DevTools.');
    }
    
    throw error;
  }
}

/**
 * Экспорт данных из IndexedDB обратно в localStorage (для бэкапа)
 */
export async function exportToLocalStorage(): Promise<void> {
  console.log('[Export] Exporting IndexedDB to localStorage backup...');

  try {
    const accounts = await db.accounts.toArray();
    const transactions = await db.transactions.toArray();
    const employees = await db.employees.toArray();
    const payrollRecords = await db.payrollRecords.toArray();
    const inventoryItems = await db.inventoryItems.toArray();
    const assets = await db.assets.toArray();
    const contacts = await db.contacts.toArray();
    const invoices = await db.invoices.toArray();
    const bills = await db.bills.toArray();
    const projects = await db.projects.toArray();
    const boms = await db.boms.toArray();
    const warehouses = await db.warehouses.toArray();
    const workOrders = await db.workOrders.toArray();
    const purchaseOrders = await db.purchaseOrders.toArray();
    const recurringTemplates = await db.recurringTemplates.toArray();
    const auditLog = await db.auditLog.toArray();
    const settings = await db.settings.get('main');

    localStorage.setItem('gas_accounts', JSON.stringify(accounts));
    localStorage.setItem('gas_transactions', JSON.stringify(transactions));
    localStorage.setItem('gas_employees', JSON.stringify(employees));
    localStorage.setItem('gas_payroll', JSON.stringify(payrollRecords));
    localStorage.setItem('gas_inventory', JSON.stringify(inventoryItems));
    localStorage.setItem('gas_assets', JSON.stringify(assets));
    localStorage.setItem('gas_contacts', JSON.stringify(contacts));
    localStorage.setItem('gas_invoices', JSON.stringify(invoices));
    localStorage.setItem('gas_bills', JSON.stringify(bills));
    localStorage.setItem('gas_projects', JSON.stringify(projects));
    localStorage.setItem('gas_boms', JSON.stringify(boms));
    localStorage.setItem('gas_warehouses', JSON.stringify(warehouses));
    localStorage.setItem('gas_workorders', JSON.stringify(workOrders));
    localStorage.setItem('gas_purchaseorders', JSON.stringify(purchaseOrders));
    localStorage.setItem('gas_recurring', JSON.stringify(recurringTemplates));
    localStorage.setItem('gas_audit', JSON.stringify(auditLog));
    if (settings) localStorage.setItem('gas_settings', JSON.stringify(settings));

    console.log('[Export] Successfully exported to localStorage');

  } catch (error) {
    console.error('[Export] Error during export:', error);
    throw error;
  }
}

/**
 * Очистить localStorage после успешной миграции
 */
export function clearLocalStorageBackup(): void {
  const keys = [
    'gas_accounts', 'gas_transactions', 'gas_employees', 'gas_payroll',
    'gas_inventory', 'gas_assets', 'gas_contacts', 'gas_invoices',
    'gas_bills', 'gas_projects', 'gas_boms', 'gas_warehouses',
    'gas_workorders', 'gas_purchaseorders', 'gas_recurring', 'gas_audit',
    'gas_settings'
  ];

  keys.forEach(key => localStorage.removeItem(key));
  console.log('[Migration] Cleared localStorage backup');
}
