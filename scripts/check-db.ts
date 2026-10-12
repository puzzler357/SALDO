import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { getDb, useDriver } from '../db/sql/connection';
import type { SqlDriver, SqlStatement, SqlValue } from '../db/sql/driver';
import { readOwnTimeAnchor } from '../db/sql/timeAnchor';
import { parseSchemaTables } from '../db/sql/schema';
import {
  AccountsRepo, TransactionsRepo, InvoicesRepo, InventoryRepo, BomsRepo,
  SettingsRepo, WarehousesRepo, FlagsRepo, BudgetsRepo, PayrollRunsRepo
} from '../db/sql/repositories';

class NodeDriver implements SqlDriver {
  readonly kind = 'web' as const;
  constructor(private db: any) {}
  async select<T>(sql: string, params: SqlValue[] = []): Promise<T[]> {
    return this.db.exec({ sql, bind: params, rowMode: 'object', returnValue: 'resultRows' });
  }
  async run(sql: string, params: SqlValue[] = []) { this.db.exec({ sql, bind: params }); }
  async transaction(statements: SqlStatement[]) {
    this.db.exec('BEGIN');
    try {
      for (const s of statements) this.db.exec({ sql: s.sql, bind: s.params ?? [] });
      this.db.exec('COMMIT');
    } catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }
  async serialize() { return new Uint8Array(); }
  async close() { this.db.close(); }
}

const sqlite3 = await sqlite3InitModule();
const raw = new (sqlite3 as any).oo1.DB(':memory:');
raw.exec('PRAGMA foreign_keys = ON');

// Воспроизводим базу, оставшуюся от неудачного применения схемы.
// 1) Таблица без части обычных колонок — чинится добавлением.
raw.exec(`CREATE TABLE recurring_templates (
  id TEXT PRIMARY KEY,
  description TEXT NOT NULL DEFAULT '',
  amount REAL NOT NULL DEFAULT 0
)`);

// 2) Таблица без колонки первичного ключа — ALTER TABLE такую добавить не может,
//    нужна пересборка. Данные в общих колонках должны уцелеть.
raw.exec('CREATE TABLE budgets (amount REAL NOT NULL DEFAULT 0)');
raw.exec('INSERT INTO budgets (amount) VALUES (1234.5)');

// 3) Колонка правильного имени, но неверного типа — источник datatype mismatch.
raw.exec(`CREATE TABLE warehouses (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  is_default INTEGER NOT NULL DEFAULT 0
)`);

await useDriver(new NodeDriver(raw));

let failures = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) {
    failures++;
    console.log('FAIL  ' + label);
    console.log('      ожидалось ' + JSON.stringify(expected));
    console.log('      получено  ' + JSON.stringify(actual));
  } else {
    console.log('OK    ' + label);
  }
}

// 0. Починка неполной таблицы при открытии
const repaired = raw.exec({
  sql: 'PRAGMA table_info(recurring_templates)', rowMode: 'object', returnValue: 'resultRows'
}).map((c: any) => c.name);
check('починка: недостающие колонки добавлены',
  ['next_run_date', 'frequency', 'active'].every(c => repaired.includes(c)), true);
check('починка: существующие колонки не тронуты', repaired.includes('description'), true);

const budgetCols = raw.exec({
  sql: 'PRAGMA table_info(budgets)', rowMode: 'object', returnValue: 'resultRows'
}).map((c: any) => c.name);
check('пересборка: колонка первичного ключа появилась', budgetCols.includes('account_id'), true);
const keptAmount = raw.exec({
  sql: 'SELECT amount FROM budgets', rowMode: 'array', returnValue: 'resultRows'
});
check('пересборка: данные общих колонок сохранены', keptAmount[0]?.[0], 1234.5);

const whType = raw.exec({
  sql: 'PRAGMA table_info(warehouses)', rowMode: 'object', returnValue: 'resultRows'
}).find((c: any) => c.name === 'id');
check('пересборка: неверный тип колонки исправлен', (whType as any)?.type, 'TEXT');

// Комментарий внутри CREATE TABLE не должен превращаться в колонку: его
// собственные запятые раньше резали тело таблицы на обрывки, и починка
// пыталась выполнить `ALTER TABLE ... ADD COLUMN --`.
const commented = parseSchemaTables(`CREATE TABLE IF NOT EXISTS t (
  id TEXT PRIMARY KEY,
  -- Пояснение (с запятыми, скобками) к колонке ниже.
  document_id TEXT
);`);
check('разбор схемы: комментарий внутри таблицы пропущен',
  commented[0]?.columns.map(c => c.name).join(','), 'id,document_id');

// Колонка привязки проводки к документу должна быть в живой базе.
const txCols = raw.exec({
  sql: 'PRAGMA table_info(transactions)', rowMode: 'object', returnValue: 'resultRows'
}).map((c: any) => c.name);
check('схема: у проводки есть ссылка на документ', txCols.includes('document_id'), true);

// Именно эта вставка падала с datatype mismatch на таблице с INTEGER PRIMARY KEY.
await WarehousesRepo.put({ id: 'wh_text_id', name: 'Проверка типа', isDefault: false });
check('пересборка: текстовый id принимается', (await WarehousesRepo.getById('wh_text_id'))?.name, 'Проверка типа');

// 1. Плоская сущность: round-trip, дробные суммы, необязательные поля
await AccountsRepo.replaceAll([
  { id: 'a1', code: '1010', name: 'Касса', type: 'ASSET', balance: 1500.75, currency: 'KGS' },
  { id: 'a2', code: '3010', name: 'Капитал', type: 'EQUITY', balance: 0 }
]);
const accounts = await AccountsRepo.getAll();
check('счета: количество', accounts.length, 2);
check('счета: порядок по коду', accounts.map(a => a.code), ['1010', '3010']);
check('счета: дробный баланс сохранён', accounts[0].balance, 1500.75);
check('счета: пустое необязательное поле = undefined', accounts[1].currency, undefined);

// 2. Булево поле через INTEGER
await WarehousesRepo.replaceAll([
  { id: 'w1', name: 'Основной', isDefault: true },
  { id: 'w2', name: 'Запасной', isDefault: false }
]);
const warehouses = await WarehousesRepo.getAll();
check('склады: true пережил запись', warehouses.find(w => w.id === 'w1')!.isDefault, true);
check('склады: false пережил запись', warehouses.find(w => w.id === 'w2')!.isDefault, false);

// 3. Частичное обновление не затирает соседние поля
await TransactionsRepo.replaceAll([
  {
    id: 't1', date: '2026-01-10', description: 'Выручка', amount: 500,
    debitAccountId: 'a1', creditAccountId: 'a2', status: 'POSTED', isReconciled: false
  }
]);
await TransactionsRepo.update('t1', { isReconciled: true, amount: 750 });
const tx = await TransactionsRepo.getById('t1');
check('проводка: обновление суммы', tx!.amount, 750);
check('проводка: обновление флага', tx!.isReconciled, true);
check('проводка: нетронутое поле цело', tx!.description, 'Выручка');

// 4. Документ с позициями: порядок, замена, каскад
await InvoicesRepo.replaceAll([{
  id: 'inv1', number: 'SF-1', date: '2026-02-01', dueDate: '2026-03-01',
  customerName: 'ОсОО Ромашка', warehouseId: 'w1', subtotal: 300, taxAmount: 36,
  taxRate: 12, total: 336, status: 'POSTED',
  items: [
    { id: 'i1', inventoryItemId: 'p1', description: 'Товар А', quantity: 2, unitPrice: 100, total: 200 },
    { id: 'i2', inventoryItemId: 'p2', description: 'Товар Б', quantity: 1, unitPrice: 100, total: 100 }
  ]
}]);
const invoice = (await InvoicesRepo.getAll())[0];
check('счёт: позиции загружены', invoice.items.length, 2);
check('счёт: порядок позиций сохранён', invoice.items.map(i => i.id), ['i1', 'i2']);
await InvoicesRepo.put({ ...invoice, items: [invoice.items[1]] });
check('счёт: позиции заменены, а не задвоены', (await InvoicesRepo.getById('inv1'))!.items.length, 1);
await InvoicesRepo.delete('inv1');
const leftover = raw.exec({
  sql: 'SELECT count(*) FROM invoice_items', rowMode: 'array', returnValue: 'resultRows'
});
check('счёт: позиции удалены каскадом', leftover[0][0], 0);

// 5. Склад: карта остатков по складам
await InventoryRepo.replaceAll([
  {
    id: 'p1', sku: 'A-1', name: 'Товар А', unit: 'шт', quantity: 10,
    averageCost: 50, salesPrice: 90, stockByLocation: { w1: 7, w2: 3 }
  },
  { id: 'p2', sku: 'B-1', name: 'Товар Б', unit: 'шт', quantity: 0, averageCost: 0, salesPrice: 10 }
]);
const items = await InventoryRepo.getAll();
check('склад: карта остатков восстановлена', items.find(i => i.id === 'p1')!.stockByLocation, { w1: 7, w2: 3 });
check('склад: без остатков поле отсутствует', items.find(i => i.id === 'p2')!.stockByLocation, undefined);
check('склад: остатки одного склада', await InventoryRepo.stockAt('w1'), { p1: 7 });

// 6. Спецификация: состав без собственных id
await BomsRepo.replaceAll([
  { id: 'b1', name: 'Изделие', finishedGoodId: 'p1', components: [{ inventoryItemId: 'p2', quantity: 3 }] }
]);
check('спецификация: состав', (await BomsRepo.getAll())[0].components, [{ inventoryItemId: 'p2', quantity: 3 }]);

// 7. Настройки: вложенные объекты как JSON
await SettingsRepo.save({
  companyName: 'ОсОО Тест', taxId: '123', defaultTaxRate: 12,
  accountMapping: {
    defaultCash: 'a1', defaultInventory: 'a2', defaultSalesRevenue: '', defaultCOGS: '',
    defaultPayrollExpense: '', defaultDepreciationExpense: '', defaultTaxPayable: '',
    defaultTaxReceivable: ''
  },
  exchangeRates: { USD: 89.5, EUR: 97.25 }
} as any);
const settings = await SettingsRepo.get();
check('настройки: курсы валют', settings!.exchangeRates, { USD: 89.5, EUR: 97.25 });
check('настройки: маппинг счетов', settings!.accountMapping.defaultCash, 'a1');

// 8. Флаги идемпотентности
await FlagsRepo.add('inventory-synced-bills', ['bill1', 'bill2']);
await FlagsRepo.add('inventory-synced-bills', ['bill2']);
check('флаги: повтор не задваивается', (await FlagsRepo.list('inventory-synced-bills')).sort(), ['bill1', 'bill2']);
check('флаги: проверка наличия', await FlagsRepo.has('inventory-synced-bills', 'bill3'), false);

// 9. Бюджеты планирования
await BudgetsRepo.save({ a1: 5000, a2: 250.5 });
check('бюджеты: сохранение и чтение', await BudgetsRepo.get(), { a1: 5000, a2: 250.5 });
await BudgetsRepo.save({ a1: 7000 });
check('бюджеты: перезапись заменяет набор', await BudgetsRepo.get(), { a1: 7000 });

// 10. Ведомости по зарплате: строки хранятся как JSON
await PayrollRunsRepo.replaceAll([
  {
    id: 'run1', date: '2026-03-31', period: '2026-03', refPrefix: 'PR-3',
    rows: [{ employeeId: 'e1', net: 12000 }, { employeeId: 'e2', net: 9000 }]
  }
]);
const runs = await PayrollRunsRepo.getAll();
check('ведомости: количество', runs.length, 1);
check('ведомости: строки восстановлены', runs[0].rows, [{ employeeId: 'e1', net: 12000 }, { employeeId: 'e2', net: 9000 }]);
check('ведомости: необязательный префикс', runs[0].refPrefix, 'PR-3');
await PayrollRunsRepo.delete('run1');
check('ведомости: удаление', (await PayrollRunsRepo.getAll()).length, 0);

// 11. Откат транзакции при ошибке в середине
const db = await getDb();
try {
  await db.transaction([
    { sql: "INSERT INTO accounts (id, code, name, type) VALUES ('bad', '9', 'Плохой', 'ASSET')" },
    { sql: 'INSERT INTO no_such_table (id) VALUES (1)' }
  ]);
} catch {
  // ожидаемо
}
check('транзакция: откат при ошибке', await AccountsRepo.getById('bad'), undefined);

// 12. Якорь времени лицензии (тест 22): учитываются только свои записи журнала.
//     Чужое устройство с часами на год вперёд не должно сдвигать якорь.
await db.transaction([
  { sql: "INSERT INTO audit_log (id, timestamp, action, device_id) VALUES ('own-1', '2026-09-01T10:00:00.000Z', 'x', 'device-me')" },
  { sql: "INSERT INTO audit_log (id, timestamp, action, device_id) VALUES ('own-2', '2026-09-20T10:00:00.000Z', 'x', 'device-me')" },
  { sql: "INSERT INTO audit_log (id, timestamp, action, device_id) VALUES ('peer', '2027-09-20T10:00:00.000Z', 'x', 'device-peer')" }
]);
check('якорь: только свои записи', await readOwnTimeAnchor(db, 'device-me'), '2026-09-20T10:00:00.000Z');
check('якорь: нет своих записей — нет якоря', await readOwnTimeAnchor(db, 'device-new'), null);

console.log('');
console.log(failures ? 'ПРОВАЛЕНО ПРОВЕРОК: ' + failures : 'ВСЕ ПРОВЕРКИ ПРОЙДЕНЫ');
process.exit(failures ? 1 : 0);
