import React, { createContext, useContext, useState, useEffect, useRef, useMemo } from 'react';
import { 
  Account, Transaction, AccountType, SystemSettings, RecurringTemplate, AuditLogEntry, AuditAction, 
  Invoice, InvoiceStatus, InventoryItem, Contact, Project, BillOfMaterials, Bill, BillStatus, 
  Warehouse, WorkOrder, WorkOrderStatus, PurchaseOrder, InventoryOperationType, InvoiceItem
} from '../types';
import { newId } from '../utils/id';
import { getDeviceId } from '../utils/device';
import {
  OPENING_ACCOUNT_CODE, OPENING_ACCOUNT_NAME, OPENING_ACCOUNT_TYPE, OPENING_REFERENCE_PREFIX,
  findOpeningAccount, isOpeningEntry, readOpeningBalances, round2, validateOpeningBalances,
  withLedgerBalances, type OpeningBalanceLine
} from '../utils/ledger';
import {
  AccountsRepo,
  TransactionsRepo,
  SettingsRepo,
  RecurringRepo,
  AuditRepo,
  InvoicesRepo,
  BillsRepo,
  ContactsRepo,
  ProjectsRepo,
  BomsRepo,
  WarehousesRepo,
  WorkOrdersRepo,
  PurchaseOrdersRepo,
  InventoryRepo,
} from '../db/sql/repositories';
import {
  AP_NAME_HINTS, AR_NAME_HINTS, resolveAccount, splitDocumentTotal
} from '../utils/accounts';
import { importLegacyData } from '../db/sql/import';
import { useLicense } from './LicenseContext';
import { useLanguage } from './LanguageContext';
import {
  addDays, addMonths, addYears, dayOfMonth, formatISODate, isInClosedPeriod, isISODate, nextDocumentNumber, todayISO,
} from '../utils/dates';

interface AccountingContextType {
  accounts: Account[];
  transactions: Transaction[];
  settings: SystemSettings;
  recurringTemplates: RecurringTemplate[];
  auditLog: AuditLogEntry[];
  invoices: Invoice[];
  bills: Bill[];
  contacts: Contact[];
  projects: Project[];
  boms: BillOfMaterials[];
  warehouses: Warehouse[];
  workOrders: WorkOrder[];
  purchaseOrders: PurchaseOrder[];
  inventory: InventoryItem[];
  /** False until the first read of the database finishes. */
  storageReady: boolean;
  /** Set when the database could not be opened; no writes happen in that state. */
  storageError: string | null;
  
  addTransaction: (tx: Omit<Transaction, 'id' | 'status'>) => Transaction;
  /**
   * Аннулирование проводки. В открытом периоде проводка и её обратная запись
   * выпадают из учёта; в закрытом (дата не позже даты закрытия) оригинал не
   * трогается, а текущей датой проводится исправительная обратная проводка.
   */
  voidTransaction: (id: string) => void;
  /** Дата лежит в закрытом периоде (не позже даты закрытия из учётной политики). */
  isPeriodClosed: (date: string) => boolean;
  /** Бросает понятную ошибку, если дата в закрытом периоде. */
  assertOpenPeriod: (date: string) => void;
  getAccountBalance: (accountId: string) => number;
  addAccount: (account: Omit<Account, 'id' | 'balance'>) => void;
  deleteAccount: (id: string) => boolean;
  importData: (newAccounts: Account[], newTransactions: Transaction[], mode?: ImportMode) => void;
  updateSettings: (newSettings: SystemSettings) => void;

  /** Документ «Ввод начальных остатков» (см. MIGRATION_SPEC.md 2). */
  postOpeningBalances: (date: string, lines: OpeningBalanceLine[], options?: { replace?: boolean }) => OpeningBalancesResult;
  /** Уже проведённые остатки, чтобы форма открылась заполненной. */
  openingBalances: { date: string; lines: OpeningBalanceLine[] } | null;
  
  addRecurringTemplate: (template: Omit<RecurringTemplate, 'id'>) => void;
  updateRecurringTemplate: (id: string, updates: Partial<RecurringTemplate>) => void;
  deleteRecurringTemplate: (id: string) => void;
  processRecurring: (template: RecurringTemplate) => void;
  
  logAction: (action: AuditAction, details: string, entityId?: string) => void;
  clearAuditLog: () => void;
  
  addInvoice: (invoice: Omit<Invoice, 'id' | 'status'>) => void;
  postInvoice: (id: string) => void;
  payInvoice: (id: string, paymentDetails: { date: string, amount: number, accountId: string }) => void;
  /** Сколько ещё не оплачено по счёту покупателю (итог минус действующие оплаты). */
  getInvoiceBalanceDue: (id: string) => number;
  voidInvoice: (id: string) => void;
  deleteInvoice: (id: string) => void;
  
  addBill: (bill: Omit<Bill, 'id' | 'status'>) => void;
  postBill: (id: string) => void;
  payBill: (id: string, paymentDetails: { date: string, amount: number, accountId: string }) => void;
  /** Сколько ещё не оплачено по счёту поставщика. */
  getBillBalanceDue: (id: string) => number;
  voidBill: (id: string) => void;
  deleteBill: (id: string) => void;
  
  addContact: (contact: Omit<Contact, 'id'>) => void;
  updateContact: (id: string, updates: Partial<Contact>) => void;
  deleteContact: (id: string) => void;
  
  addProject: (project: Omit<Project, 'id'>) => void;
  updateProject: (id: string, updates: Partial<Project>) => void;
  deleteProject: (id: string) => void;
  
  addBOM: (bom: Omit<BillOfMaterials, 'id'>) => void;
  deleteBOM: (id: string) => void;
  produceItem: (bomId: string, quantity: number, srcAccountId: string, tgtAccountId: string, srcWhId: string, tgtWhId: string, workOrderId?: string) => void;
  
  addWarehouse: (warehouse: Omit<Warehouse, 'id'>) => void;
  deleteWarehouse: (id: string) => void;
  transferStock: (itemId: string, fromWhId: string, toWhId: string, qty: number) => void;
  adjustStock: (itemId: string, warehouseId: string, newQuantity: number, adjustmentAccountId: string, reason: string) => void;
  deleteInventoryItem: (id: string) => void;
  /**
   * Новая позиция. Если у неё есть начальное количество, нужен `receipt`:
   * количество ложится на этот склад, а стоимость проводится
   * Дт «Запасы» — Кт счёт-источник. Без `receipt` количество принимается
   * только вместе с готовым `stockByLocation` (импорт из файла).
   */
  addInventoryItem: (item: InventoryItem, receipt?: StockReceipt) => void;
  /** Приход («+») или продажа («−») из карточки товара — с проводками. */
  recordStockOperation: (
    itemId: string,
    operation: 'PURCHASE' | 'SALE',
    data: { qty: number; unitPrice: number; accountId: string; warehouseId: string }
  ) => void;
  updateInventoryItem: (id: string, changes: Partial<InventoryItem>) => void;
  
  addWorkOrder: (wo: Omit<WorkOrder, 'id'>) => void;
  updateWorkOrder: (id: string, updates: Partial<WorkOrder>) => void;
  deleteWorkOrder: (id: string) => void;
  
  toggleReconciled: (txId: string) => void;
  
  addPurchaseOrder: (po: Omit<PurchaseOrder, 'id'>) => void;
  updatePurchaseOrder: (id: string, updates: Partial<PurchaseOrder>) => void;
  deletePurchaseOrder: (id: string) => void;
  convertPOtoBill: (id: string) => void;

  processPOSSale: (data: {
    items: InvoiceItem[];
    subtotal: number;
    taxAmount: number;
    taxRate: number;
    total: number;
    paymentMethod: 'CASH' | 'CARD';
    warehouseId: string;
    customerName: string;
  }) => Invoice;
}

/**
 * Что делает импорт с тем, что уже есть в базе.
 *
 * `MERGE` — то, что совпало по коду (счета) или по артикулу (товары),
 * обновляется, остальное добавляется. `REPLACE` — список заменяется целиком;
 * так работал импорт раньше, и именно так он молча стирал работу клиента.
 */
export type ImportMode = 'MERGE' | 'REPLACE';

/** Куда и за счёт чего приходуется начальное количество новой позиции. */
export interface StockReceipt {
  warehouseId: string;
  /** Кредитуемый счёт: касса, банк, кредиторская задолженность, ввод остатков. */
  accountId: string;
}

export interface OpeningBalancesResult {
  /** Сколько проводок создано. */
  posted: number;
  /** Сколько прежних проводок остатков снято, если документ перепроводился. */
  removed: number;
}

const AccountingContext = createContext<AccountingContextType | undefined>(undefined);

const DEFAULT_SETTINGS: SystemSettings = {
  companyName: 'Моя Компания',
  taxId: '',
  phone: '',
  email: '',
  legalAddress: '',
  physicalAddress: '',
  bankName: '',
  bankAddress: '',
  bankCode: '',
  swift: '',
  accountNumber: '',
  currencyAccountNumber: '',
  correspondentAccount: '',
  defaultTaxRate: 0,
  accountMapping: {
    defaultCash: '',
    defaultInventory: '',
    defaultSalesRevenue: '',
    defaultCOGS: '',
    defaultPayrollExpense: '',
    defaultDepreciationExpense: '',
    defaultTaxPayable: '',
    defaultTaxReceivable: '',
    defaultAccountsReceivable: '',
    defaultAccountsPayable: ''
  },
  exchangeRates: { 'USD': 3.5, 'EUR': 3.8 }
};

/**
 * Счёт для автопроводки: из учётной политики, иначе по названию, иначе первый
 * счёт нужного типа. Последний вариант почти наверняка не тот, который имел в
 * виду пользователь, поэтому о нём пишется предупреждение в консоль.
 */
const resolveMappedAccount = (
  accounts: Account[],
  mappedId: string | undefined,
  type: AccountType,
  hints: readonly string[],
  label: string
): Account | undefined => {
  const { account, source } = resolveAccount(accounts, mappedId, type, hints);
  if (source === 'FALLBACK' && account) {
    console.warn(
      `[Учёт] Счёт «${label}» не выбран в учётной политике и не найден по названию. ` +
      `Взят первый счёт типа ${type}: ${account.code} ${account.name}. ` +
      `Выберите нужный счёт в Настройки → Учетная политика → Счета по умолчанию.`
    );
  }
  return account;
};

export const AccountingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Проверки учёта возвращают ключи словаря, а не готовый текст: сообщение
  // собирается здесь, на языке, который выбрал пользователь.
  const { t } = useLanguage();
  // Every collection starts empty and is filled by the hydration effect below.
  // Reading SQLite is asynchronous, so unlike the localStorage version there is
  // no state to initialise synchronously.
  const [storedAccounts, setAccounts] = useState<Account[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [settings, setSettings] = useState<SystemSettings>(DEFAULT_SETTINGS);
  const [recurringTemplates, setRecurringTemplates] = useState<RecurringTemplate[]>([]);
  const [auditLog, setAuditLog] = useState<AuditLogEntry[]>([]);

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [boms, setBoms] = useState<BillOfMaterials[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>([]);
  const [inventory, setInventoryState] = useState<InventoryItem[]>([]);

  /**
   * Счета с сальдо, посчитанным по журналу (MIGRATION_SPEC.md 5).
   *
   * В состоянии лежат строки справочника, а `balance` в них — кэш. Наружу и
   * внутрь провайдера отдаётся уже пересчитанный список, поэтому разойтись с
   * проводками он не может: пересчёт — это и есть определение сальдо.
   * Сохраняется тоже пересчитанный, чтобы выгрузки и резервные копии несли
   * настоящие числа.
   */
  const accounts = useMemo(
    () => withLedgerBalances(storedAccounts, transactions),
    [storedAccounts, transactions]
  );

  /** Проведённые начальные остатки, развёрнутые обратно в строки документа. */
  const openingBalances = useMemo(
    () => readOpeningBalances(accounts, transactions),
    [accounts, transactions]
  );

  /**
   * Stock, kept both in state and in a ref.
   *
   * The posting functions further down run a read-modify-write over the whole
   * stock list from inside otherwise synchronous accounting code - awaiting a
   * query there would make every caller async. The ref is what they read.
   */
  const inventoryRef = useRef<InventoryItem[]>([]);

  const setInventory = (items: InventoryItem[]) => {
    inventoryRef.current = items;
    setInventoryState(items);
  };

  /** A copy the callers can mutate freely before handing it back. */
  const readInventory = () => inventoryRef.current.map(item => ({ ...item }));

  /**
   * Set once the database has been read.
   *
   * The persistence effects check it before writing: firing on the empty
   * starting state would otherwise overwrite the stored books with nothing.
   * It stays false if loading failed, which is what makes an unreadable
   * database a display problem rather than a destroyed one.
   */
  const hydrated = useRef(false);
  const [storageReady, setStorageReady] = useState(false);
  const [storageError, setStorageError] = useState<string | null>(null);

  /**
   * READ_ONLY licence: the shell refuses every write, so none is attempted.
   * This is courtesy, not the boundary - the guard in Rust is. A ref, so the
   * persistence effects see the current mode without re-running on a change.
   */
  const { isReadOnly } = useLicense();
  const readOnly = useRef(isReadOnly);
  readOnly.current = isReadOnly;

  const persist = (label: string, write: () => Promise<unknown>) => {
    if (!hydrated.current || readOnly.current) return;
    write().catch(error => console.error(`[Accounting] Failed to save ${label}`, error));
  };

  // Load everything once, after importing whatever the legacy stores still hold.
  // The import is a no-op on every run after the first.
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        // The one-off import writes. In READ_ONLY it is refused, and that must
        // not stop the books from loading: reading is what READ_ONLY is for.
        try {
          const report = await importLegacyData();
          if (!report.alreadyDone) {
            console.log('[Accounting] Legacy data imported', report.counts);
          }
        } catch (error) {
          console.warn('[Accounting] Legacy import skipped', error);
        }

        const [
          loadedAccounts, loadedTransactions, loadedSettings, loadedRecurring,
          loadedAudit, loadedInvoices, loadedBills, loadedContacts,
          loadedProjects, loadedBoms, loadedWarehouses, loadedWorkOrders,
          loadedPurchaseOrders, loadedInventory
        ] = await Promise.all([
          AccountsRepo.getAll(),
          TransactionsRepo.getAll(),
          SettingsRepo.get(),
          RecurringRepo.getAll(),
          AuditRepo.getAll(),
          InvoicesRepo.getAll(),
          BillsRepo.getAll(),
          ContactsRepo.getAll(),
          ProjectsRepo.getAll(),
          BomsRepo.getAll(),
          WarehousesRepo.getAll(),
          WorkOrdersRepo.getAll(),
          PurchaseOrdersRepo.getAll(),
          InventoryRepo.getAll()
        ]);

        if (cancelled) return;

        setAccounts(loadedAccounts);
        setTransactions(loadedTransactions);
        setSettings(loadedSettings ?? DEFAULT_SETTINGS);
        setRecurringTemplates(loadedRecurring);
        setAuditLog(loadedAudit);
        setInvoices(loadedInvoices);
        setBills(loadedBills);
        setContacts(loadedContacts);
        setProjects(loadedProjects);
        setBoms(loadedBoms);
        setWarehouses(loadedWarehouses);
        setWorkOrders(loadedWorkOrders);
        setPurchaseOrders(loadedPurchaseOrders);
        setInventory(loadedInventory);

        // Only now may the persistence effects run.
        hydrated.current = true;
        setStorageReady(true);
      } catch (error) {
        if (cancelled) return;
        console.error('[Accounting] Could not open the database', error);
        // hydrated stays false, so nothing is written over data we failed to read.
        setStorageError(error instanceof Error ? error.message : String(error));
        setStorageReady(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Persistence. Each effect mirrors one collection into its table, replacing the
  // localStorage writes that used to sit here. Writing the whole collection on
  // every change keeps the behaviour identical to the key-value version.
  useEffect(() => persist('accounts', () => AccountsRepo.replaceAll(accounts)), [accounts]);
  useEffect(() => persist('transactions', () => TransactionsRepo.replaceAll(transactions)), [transactions]);
  useEffect(() => persist('settings', () => SettingsRepo.save(settings)), [settings]);
  useEffect(() => persist('recurring templates', () => RecurringRepo.replaceAll(recurringTemplates)), [recurringTemplates]);
  useEffect(() => persist('audit log', () => AuditRepo.replaceAll(auditLog)), [auditLog]);
  useEffect(() => persist('invoices', () => InvoicesRepo.replaceAll(invoices)), [invoices]);
  useEffect(() => persist('bills', () => BillsRepo.replaceAll(bills)), [bills]);
  useEffect(() => persist('contacts', () => ContactsRepo.replaceAll(contacts)), [contacts]);
  useEffect(() => persist('projects', () => ProjectsRepo.replaceAll(projects)), [projects]);
  useEffect(() => persist('bills of materials', () => BomsRepo.replaceAll(boms)), [boms]);
  useEffect(() => persist('warehouses', () => WarehousesRepo.replaceAll(warehouses)), [warehouses]);
  useEffect(() => persist('work orders', () => WorkOrdersRepo.replaceAll(workOrders)), [workOrders]);
  useEffect(() => persist('purchase orders', () => PurchaseOrdersRepo.replaceAll(purchaseOrders)), [purchaseOrders]);
  useEffect(() => persist('inventory', () => InventoryRepo.replaceAll(inventory)), [inventory]);

  // --- Helper to broadcast changes (simulated for now) ---
  const notifyPeers = () => {
    // In a real app, use BroadcastChannel to sync tabs
  };

  const logAction = (action: AuditAction, details: string, entityId?: string) => {
    const entry: AuditLogEntry = {
      id: newId(),
      timestamp: new Date().toISOString(),
      action,
      user: 'Current User', // In real app, get from Auth
      details,
      entityId,
      deviceId: getDeviceId()
    };
    setAuditLog(prev => [entry, ...prev]);
  };

  // --- Core Accounting Functions ---

  // --- Закрытие периода ---
  //
  // Дата закрытия из учётной политики раньше только сохранялась: ни одна
  // операция её не проверяла, и закрытый год можно было менять как угодно.
  // Теперь её проверяют все пути, которые пишут в журнал.

  const isPeriodClosed = (date: string) => isInClosedPeriod(date, settings.lockDate);

  const assertOpenPeriod = (date: string) => {
    if (isPeriodClosed(date)) {
      throw new Error(t('period.error.closed', { date: formatISODate(date), lock: formatISODate(settings.lockDate) }));
    }
  };

  const assertUniqueNumber = (number: string, existing: { id: string; number: string }[], ownId?: string) => {
    const wanted = number.trim();
    if (wanted && existing.some(doc => doc.id !== ownId && (doc.number || '').trim() === wanted)) {
      throw new Error(t('error.duplicate_number', { number: wanted }));
    }
  };

  const addTransaction = (txData: Omit<Transaction, 'id' | 'status'>) => {
    assertOpenPeriod(txData.date);
    const debitAcc = accounts.find(a => a.id === txData.debitAccountId);
    const creditAcc = accounts.find(a => a.id === txData.creditAccountId);

    if (!debitAcc || !creditAcc) throw new Error('Invalid accounts');

    const newTx: Transaction = {
      id: newId(),
      ...txData,
      debitAccountName: debitAcc.name,
      creditAccountName: creditAcc.name,
      status: 'POSTED'
    };

    setTransactions(prev => [...prev, newTx]);

    // Сальдо здесь не двигается: оно считается из журнала (utils/ledger.ts).

    logAction('CREATE_TRANSACTION', `Created transaction ${newTx.reference || ''}: ${newTx.description}`, newTx.id);
    return newTx;
  };

  /** Проводка уже сторнирована исправительной проводкой закрытого периода. */
  const isReversed = (txId: string, list: Transaction[] = transactions) =>
    list.some(entry => entry.reversalOf === txId && entry.status !== 'VOIDED' && entry.status !== 'VOID');

  const voidTransaction = (id: string) => {
    const tx = transactions.find(t => t.id === id);
    if (!tx || tx.status === 'VOIDED' || tx.status === 'VOID') throw new Error('Transaction invalid');
    if (isReversed(id)) throw new Error(t('period.error.already_reversed'));

    // Закрытый период не переписывается. Раньше аннулирование исключало
    // оригинал из всех отчётов, и сторно 10 января обнуляло декабрьскую
    // выручку уже сданного года. Теперь оригинал остаётся на месте, а
    // ошибка исправляется обратной проводкой в открытом периоде.
    if (isPeriodClosed(tx.date)) {
      const date = todayISO();
      assertOpenPeriod(date);
      const correction: Transaction = {
        id: newId(),
        date,
        description: `Сторно проводки от ${formatISODate(tx.date, 'ru-RU')}: ${tx.description}`,
        amount: tx.amount,
        debitAccountId: tx.creditAccountId,
        creditAccountId: tx.debitAccountId,
        debitAccountName: tx.creditAccountName,
        creditAccountName: tx.debitAccountName,
        reference: `СТОРНО-${tx.reference || id}`,
        projectId: tx.projectId,
        contactId: tx.contactId,
        employeeId: tx.employeeId,
        currency: tx.currency,
        exchangeRate: tx.exchangeRate,
        documentId: tx.documentId,
        reversalOf: tx.id,
        status: 'POSTED'
      };
      setTransactions(prev => [...prev, correction]);
      logAction(
        'VOID_TRANSACTION',
        `Исправительная проводка ${date} к проводке закрытого периода ${tx.date}: ${tx.description}`,
        id
      );
      return;
    }

    // Create reversal transaction
    const reversalTx: Transaction = {
      id: newId() + '_rev',
      date: todayISO(),
      description: `VOID: ${tx.description}`,
      amount: tx.amount, // Same amount
      debitAccountId: tx.creditAccountId, // Swap accounts
      creditAccountId: tx.debitAccountId,
      debitAccountName: tx.creditAccountName,
      creditAccountName: tx.debitAccountName,
      reference: `VOID-${tx.reference || id}`,
      status: 'VOID' // Marker for reversal
    };

    setTransactions(prev => prev.map(t => t.id === id ? { ...t, status: 'VOIDED' as const } : t).concat(reversalTx));

    // Обе половины сторно исключены из сальдо (utils/ledger.ts), поэтому
    // обратная запись остаётся в журнале как видимый след, а остаток счёта
    // возвращается к значению до проводки.

    logAction('VOID_TRANSACTION', `Voided transaction ${tx.description}`, id);
  };

  /** Счета, которые ищутся по настройке, затем по названию. */
  const arAccount = () => resolveMappedAccount(
    accounts, settings.accountMapping.defaultAccountsReceivable, 'ASSET',
    AR_NAME_HINTS, 'Дебиторская задолженность'
  );

  const apAccount = () => resolveMappedAccount(
    accounts, settings.accountMapping.defaultAccountsPayable, 'LIABILITY',
    AP_NAME_HINTS, 'Кредиторская задолженность'
  );

  /**
   * Счёт НДС. В отличие от остальных, откат по названию здесь не делается:
   * налог, попавший не на тот счёт, тихо искажает отчётность, а разбираться
   * в этом потом дороже, чем выбрать счёт один раз. Поэтому при НДС в
   * документе и незаполненной настройке проведение отклоняется.
   */
  const taxAccountOrFail = (kind: 'PAYABLE' | 'RECEIVABLE'): Account => {
    const mapping = settings.accountMapping;
    const id = kind === 'PAYABLE' ? mapping.defaultTaxPayable : mapping.defaultTaxReceivable;
    const account = id ? accounts.find(a => a.id === id) : undefined;
    if (account) return account;
    throw new Error(t(
      kind === 'PAYABLE' ? 'error.tax_payable_missing' : 'error.tax_receivable_missing'
    ));
  };

  /**
   * Сторнирует все проводки документа и возвращает их количество.
   *
   * Проводки находятся по `documentId`. Записи, созданные до появления этого
   * поля, его не имеют — для них остаётся поиск по полю «Документ», по полному
   * набору ссылок, которыми документ подписывает свои проводки.
   */
  const belongsTo = (tx: Transaction, documentId: string, legacyReferences: string[]) =>
    tx.documentId ? tx.documentId === documentId : legacyReferences.includes(tx.reference || '');

  /**
   * Проводки документа, которые ещё действуют и подлежат сторно. Исправительные
   * проводки закрытого периода и уже сторнированные ими оригиналы сюда не
   * входят: иначе повторное аннулирование сторнировало бы само сторно.
   */
  const documentEntries = (documentId: string, legacyReferences: string[]): Transaction[] =>
    transactions.filter(tx => {
      if (tx.status === 'VOID' || tx.status === 'VOIDED') return false;
      if (tx.reversalOf || isReversed(tx.id)) return false;
      return belongsTo(tx, documentId, legacyReferences);
    });

  /**
   * У документа есть проводки в учёте — хотя бы пара «оригинал в закрытом
   * периоде + исправление». Такой документ удалять нельзя: проводки остались
   * бы без документа, который их объясняет.
   */
  const hasPostedEntries = (documentId: string, legacyReferences: string[]): boolean =>
    transactions.some(tx =>
      tx.status !== 'VOID' && tx.status !== 'VOIDED' && belongsTo(tx, documentId, legacyReferences)
    );

  const voidDocumentEntries = (documentId: string, legacyReferences: string[]): number => {
    const live = documentEntries(documentId, legacyReferences);
    live.forEach(tx => voidTransaction(tx.id));
    return live.length;
  };

  /**
   * Сколько уже оплачено по документу: сумма действующих проводок оплаты.
   * Аннулированные и сторнированные оплаты не считаются.
   */
  const paidOnDocument = (documentId: string, number: string): number => {
    const reference = `PMT-${number}`;
    return round2(
      documentEntries(documentId, [reference])
        .filter(tx => tx.reference === reference)
        .reduce((sum, tx) => sum + tx.amount, 0)
    );
  };

  const balanceDue = (total: number, paid: number) => Math.max(0, round2(total - paid));

  const getInvoiceBalanceDue = (id: string): number => {
    const inv = invoices.find(i => i.id === id);
    if (!inv) return 0;
    return balanceDue(inv.total, paidOnDocument(inv.id, inv.number));
  };

  const getBillBalanceDue = (id: string): number => {
    const bill = bills.find(b => b.id === id);
    if (!bill) return 0;
    return balanceDue(bill.total, paidOnDocument(bill.id, bill.number));
  };

  /**
   * Проверки оплаты, общие для счетов покупателям и поставщиков. Раньше сумма
   * не проверялась вовсе: переплата уводила расчёты в минус, а повторная
   * оплата того же счёта проходила без вопросов.
   */
  const checkPayment = (status: string, amount: number, due: number) => {
    if (status !== 'POSTED') throw new Error(t('error.payment_not_open'));
    if (!(amount > 0)) throw new Error(t('error.payment_amount_invalid'));
    if (amount > due + 0.005) {
      throw new Error(t('error.payment_exceeds_due', { due: due.toFixed(2) }));
    }
  };

  /**
   * Счёт запасов для новых складских проводок. Откат «первый счёт типа
   * ASSET» здесь не делается: он мог оказаться кассой или дебиторкой.
   */
  const inventoryAccountOrFail = (): Account => {
    const account = accounts.find(a => a.id === settings.accountMapping.defaultInventory);
    if (!account) throw new Error(t('inventory.error.inventory_account_missing'));
    return account;
  };

  const getAccountBalance = (accountId: string) => {
    return accounts.find(a => a.id === accountId)?.balance || 0;
  };

  const addAccount = (data: Omit<Account, 'id' | 'balance'>) => {
    const code = (data.code || '').trim();
    if (accounts.some(a => (a.code || '').trim() === code)) {
      throw new Error(t('accounting.error.duplicate_code', { code }));
    }
    const newAccount: Account = {
      id: newId(),
      ...data,
      code,
      balance: 0
    };
    setAccounts(prev => [...prev, newAccount]);
    logAction('UPDATE_SETTINGS', `Created account ${data.name}`);
  };

  const deleteAccount = (id: string) => {
    const acc = accounts.find(a => a.id === id);
    if (!acc) return false;
    if (acc.balance !== 0) return false; // Safety check
    // Also check if used in transactions
    const used = transactions.some(t => t.debitAccountId === id || t.creditAccountId === id);
    if (used) return false;

    setAccounts(prev => prev.filter(a => a.id !== id));
    return true;
  };

  /**
   * Загрузка справочника счетов и/или проводок из файла.
   *
   * По умолчанию — `MERGE`: счёт с уже известным кодом обновляется и
   * сохраняет свой `id`, поэтому ссылки из проводок не рвутся, а новые счета
   * добавляются. `REPLACE` оставлен для первого запуска на пустой базе и
   * спрашивается у человека отдельно.
   *
   * Пустой массив означает «этот раздел файл не содержит» и ничего не трогает:
   * раньше импорт одних проводок затирал весь план счетов.
   */
  const importData = (newAccounts: Account[], newTransactions: Transaction[], mode: ImportMode = 'MERGE') => {
    const key = (code: string) => code.trim().toUpperCase();

    // Закрытый период не пополняется задним числом и не стирается заменой.
    // Проводки, которые уже есть в журнале (проверка целостности передаёт сюда
    // весь журнал), ничего не меняют и в счёт не идут.
    if (newTransactions.length > 0 && settings.lockDate) {
      const knownIds = new Set(transactions.map(tx => tx.id));
      const incomingIds = new Set(newTransactions.map(tx => tx.id));
      const incoming = newTransactions.filter(tx => !knownIds.has(tx.id) && isPeriodClosed(tx.date)).length;
      const wiped = mode === 'REPLACE'
        ? transactions.filter(tx => !incomingIds.has(tx.id) && isPeriodClosed(tx.date)).length
        : 0;
      if (incoming + wiped > 0) {
        throw new Error(t('period.error.import_closed', { count: incoming + wiped, lock: formatISODate(settings.lockDate) }));
      }
    }

    if (newAccounts.length > 0) {
      if (mode === 'REPLACE') {
        setAccounts(newAccounts);
      } else {
        setAccounts(prev => {
          const byCode = new Map(prev.map(account => [key(account.code), account]));
          newAccounts.forEach(incoming => {
            const existing = byCode.get(key(incoming.code));
            byCode.set(key(incoming.code), existing
              ? { ...existing, name: incoming.name, type: incoming.type,
                  currency: incoming.currency ?? existing.currency,
                  description: incoming.description ?? existing.description }
              : incoming);
          });
          return [...byCode.values()];
        });
      }
    }

    if (newTransactions.length > 0) {
      if (mode === 'REPLACE') {
        setTransactions(newTransactions);
      } else {
        setTransactions(prev => {
          const known = new Set(prev.map(tx => tx.id));
          return [...prev, ...newTransactions.filter(tx => !known.has(tx.id))];
        });
      }
    }

    logAction('IMPORT_DATA', `${mode === 'REPLACE' ? 'Заменено' : 'Загружено'}: счетов ${newAccounts.length}, проводок ${newTransactions.length}`);
  };

  /**
   * Документ «Ввод начальных остатков» (MIGRATION_SPEC.md 2).
   *
   * Каждая строка становится обычной проводкой против технического счёта
   * `000`: дебетовый остаток — Дт счёта / Кт 000, кредитовый — наоборот.
   * Поэтому остатки видны в журнале, попадают в пересчёт сальдо и сторнируются
   * как всё остальное, а сам счёт `000` после правильного ввода закрывается в
   * ноль — это и есть проверка «актив равен пассиву».
   */
  const postOpeningBalances = (
    date: string,
    lines: OpeningBalanceLine[],
    options: { replace?: boolean } = {}
  ): OpeningBalancesResult => {
    const SEP = String.fromCharCode(10);
    const problems = validateOpeningBalances(lines, accounts);
    if (problems.length > 0) {
      throw new Error(problems.map(problem => t(problem.code, problem.params)).join(SEP));
    }
    if (!date) throw new Error(t('opening.error.no_date'));
    assertOpenPeriod(date);

    const previous = transactions.filter(tx => isOpeningEntry(tx) && tx.status !== 'VOIDED');
    if (previous.length > 0 && !options.replace) {
      throw new Error(t('opening.error.already_posted'));
    }
    // Перепроведение снимает прежние проводки — в закрытом периоде нельзя.
    const lockedPrevious = previous.find(tx => isPeriodClosed(tx.date));
    if (lockedPrevious) assertOpenPeriod(lockedPrevious.date);

    // Технический счёт заводится при первом проведении и дальше просто есть.
    let opening = findOpeningAccount(storedAccounts);
    let createdAccount: Account | null = null;
    if (!opening) {
      createdAccount = {
        id: newId(),
        code: OPENING_ACCOUNT_CODE,
        name: OPENING_ACCOUNT_NAME,
        type: OPENING_ACCOUNT_TYPE,
        balance: 0,
        description: 'Служебный счёт: против него вводятся начальные остатки',
      };
      opening = createdAccount;
    }

    const openingId = opening.id;
    const byId = new Map(accounts.map(account => [account.id, account]));
    const reference = `${OPENING_REFERENCE_PREFIX}${date}`;

    const posted: Transaction[] = [];
    lines.forEach(line => {
      const account = byId.get(line.accountId);
      if (!account) return;
      const debit = round2(Number(line.debit) || 0);
      const credit = round2(Number(line.credit) || 0);
      if (debit === 0 && credit === 0) return;

      const debitSide = debit > 0;
      const amount = debitSide ? debit : credit;
      posted.push({
        id: newId(),
        date,
        description: `${OPENING_ACCOUNT_NAME}: ${account.code} ${account.name}`,
        amount,
        debitAccountId: debitSide ? account.id : openingId,
        creditAccountId: debitSide ? openingId : account.id,
        debitAccountName: debitSide ? account.name : OPENING_ACCOUNT_NAME,
        creditAccountName: debitSide ? OPENING_ACCOUNT_NAME : account.name,
        reference,
        status: 'POSTED',
      });
    });

    if (createdAccount) {
      const account = createdAccount;
      setAccounts(prev => (findOpeningAccount(prev) ? prev : [...prev, account]));
    }
    // Прежний документ снимается целиком: это ввод остатков, а не операция,
    // и сторно-пара здесь только засорила бы журнал. Факт остаётся в аудите.
    setTransactions(prev => [...prev.filter(tx => !isOpeningEntry(tx)), ...posted]);

    logAction(
      'OPENING_BALANCES',
      `Начальные остатки на ${date}: строк ${posted.length}` +
        (previous.length > 0 ? `, снято прежних проводок ${previous.length}` : '')
    );

    return { posted: posted.length, removed: previous.length };
  };

  const updateSettings = (newSettings: SystemSettings) => {
    setSettings(newSettings);
    logAction('UPDATE_SETTINGS', 'Updated system settings');
  };

  // --- Recurring ---
  const addRecurringTemplate = (tpl: Omit<RecurringTemplate, 'id'>) => {
    const anchorDay = tpl.anchorDay ?? (isISODate(tpl.nextRunDate) ? dayOfMonth(tpl.nextRunDate) : undefined);
    setRecurringTemplates(prev => [...prev, { ...tpl, anchorDay, id: newId() }]);
  };

  const updateRecurringTemplate = (id: string, updates: Partial<RecurringTemplate>) => {
    setRecurringTemplates(prev => prev.map(t => t.id === id ? { ...t, ...updates } : t));
  };

  const deleteRecurringTemplate = (id: string) => {
    setRecurringTemplates(prev => prev.filter(t => t.id !== id));
  };

  /**
   * Проводка по шаблону датируется плановой датой, а не днём нажатия:
   * декабрьская аренда, проведённая 3 января, остаётся декабрьской. Если
   * пропущено несколько периодов, каждое нажатие проводит следующий из них.
   *
   * Следующая дата считается по календарю с привязкой к числу месяца:
   * 31.01 → 28.02 → 31.03 (раньше 31.01 → 03.03 → 03.04, и шаблон «уезжал»).
   */
  const processRecurring = (template: RecurringTemplate) => {
    const date = template.nextRunDate;
    // До проводки: иначе проводка прошла бы, а следующая дата не посчиталась,
    // и следующее нажатие провело бы тот же период второй раз.
    if (!isISODate(date)) throw new Error(`Некорректная дата шаблона: ${date}`);
    addTransaction({
      date,
      description: template.description,
      amount: template.amount,
      debitAccountId: template.debitAccountId,
      creditAccountId: template.creditAccountId,
      reference: `REC-${date}`
    });

    const anchorDay = template.anchorDay ?? dayOfMonth(date);
    let next = date;
    if (template.frequency === 'MONTHLY') next = addMonths(date, 1, anchorDay);
    else if (template.frequency === 'WEEKLY') next = addDays(date, 7);
    else if (template.frequency === 'DAILY') next = addDays(date, 1);
    else if (template.frequency === 'YEARLY') next = addYears(date, 1, anchorDay);

    updateRecurringTemplate(template.id, { nextRunDate: next, anchorDay });
  };

  const clearAuditLog = () => setAuditLog([]);

  // --- Invoicing ---
  const addInvoice = (data: Omit<Invoice, 'id' | 'status'>) => {
    assertUniqueNumber(data.number, invoices);
    const newInvoice: Invoice = {
      id: newId(),
      ...data,
      status: 'DRAFT'
    };
    setInvoices(prev => [...prev, newInvoice]);
    logAction('CREATE_INVOICE', `Created invoice ${data.number}`, newInvoice.id);
  };

  const postInvoice = (id: string) => {
    const inv = invoices.find(i => i.id === id);
    if (!inv || inv.status !== 'DRAFT') throw new Error('Invalid invoice');
    // До первой проводки: на середине документ остался бы проведённым частично.
    assertOpenPeriod(inv.date);

    const ar = arAccount();
    let revAccount = accounts.find(a => a.id === settings.accountMapping.defaultSalesRevenue);
    if (!revAccount) revAccount = accounts.find(a => a.type === 'REVENUE');

    if (!ar || !revAccount) throw new Error('Missing AR or Revenue accounts configuration');

    // НДС отражается отдельной проводкой, поэтому на выручку идёт сумма без
    // налога. Раньше вся сумма документа падала на выручку: счёт НДС к уплате
    // не двигался вовсе, а оборот по выручке был завышен на сумму налога.
    const { net, tax: taxAmount } = splitDocumentTotal(inv.total, inv.taxAmount);
    // Счёт НДС запрашивается до первой проводки: исключение на середине
    // оставило бы документ проведённым наполовину.
    const taxAccount = taxAmount > 0 ? taxAccountOrFail('PAYABLE') : null;

    // 1. Выручка: Дт Дебиторская задолженность / Кт Выручка — без НДС
    addTransaction({
      date: inv.date,
      description: `Invoice #${inv.number} - ${inv.customerName}`,
      amount: net,
      debitAccountId: ar.id,
      creditAccountId: revAccount.id,
      reference: `INV-${inv.number}`,
      contactId: inv.contactId,
      projectId: inv.projectId,
      documentId: inv.id
    });

    // 2. НДС: Дт Дебиторская задолженность / Кт НДС к уплате
    if (taxAccount && taxAmount > 0) {
      addTransaction({
        date: inv.date,
        description: `НДС по счёту #${inv.number} (${inv.taxRate}%)`,
        amount: taxAmount,
        debitAccountId: ar.id,
        creditAccountId: taxAccount.id,
        reference: `VAT-${inv.number}`,
        contactId: inv.contactId,
        projectId: inv.projectId,
        documentId: inv.id
      });
    }

    // 3. COGS & Inventory Deduction
    const inventoryItems = readInventory();
    let inventoryUpdated = false;

    let cogsAccount = accounts.find(a => a.id === settings.accountMapping.defaultCOGS) || accounts.find(a => a.type === 'EXPENSE');
    let inventoryAssetAccount = accounts.find(a => a.id === settings.accountMapping.defaultInventory) || accounts.find(a => a.type === 'ASSET');

    inv.items.forEach(line => {
      const itemIndex = inventoryItems.findIndex(i => i.id === line.inventoryItemId);
      if (itemIndex > -1) {
        const item = inventoryItems[itemIndex];
        
        // Cost Transaction
        if (cogsAccount && inventoryAssetAccount) {
           addTransaction({
             date: inv.date,
             description: `COGS for Invoice #${inv.number} (${item.name})`,
             amount: round2(item.averageCost * line.quantity),
             debitAccountId: cogsAccount.id,
             creditAccountId: inventoryAssetAccount.id,
             reference: `COGS-${inv.number}`,
             documentId: inv.id
           });
        }

        // Deduct Stock
        const currentQty = item.stockByLocation?.[inv.warehouseId] || 0;
        const newItem = {
          ...item,
          quantity: item.quantity - line.quantity,
          stockByLocation: {
            ...item.stockByLocation,
            [inv.warehouseId]: currentQty - line.quantity
          }
        };
        inventoryItems[itemIndex] = newItem;
        inventoryUpdated = true;
      }
    });

    if (inventoryUpdated) {
      setInventory(inventoryItems);
    }

    setInvoices(prev => prev.map(i => i.id === id ? { ...i, status: 'POSTED' } : i));
    logAction('POST_INVOICE', `Posted invoice ${inv.number}`, id);
  };

  const payInvoice = (id: string, paymentDetails: { date: string, amount: number, accountId: string }) => {
    const inv = invoices.find(i => i.id === id);
    if (!inv) throw new Error('Invoice not found');
    const amount = round2(Number(paymentDetails.amount));
    const paid = paidOnDocument(inv.id, inv.number);
    checkPayment(inv.status, amount, balanceDue(inv.total, paid));
    assertOpenPeriod(paymentDetails.date);

    const ar = arAccount();
    if (!ar) throw new Error('AR Account not found');

    addTransaction({
      date: paymentDetails.date,
      description: `Оплата по счёту #${inv.number}`,
      amount,
      debitAccountId: paymentDetails.accountId, // Cash
      creditAccountId: ar.id, // AR
      reference: `PMT-${inv.number}`,
      contactId: inv.contactId,
      projectId: inv.projectId,
      documentId: inv.id
    });

    // Счёт оплачен, когда оплаты в сумме покрыли его итог — одной суммой или
    // несколькими частями. Раньше статус ставился только при единственной
    // оплате ровно на всю сумму.
    if (paid + amount >= inv.total - 0.005) {
      setInvoices(prev => prev.map(i => i.id === id ? { ...i, status: 'PAID' } : i));
    }
    
    logAction('CREATE_TRANSACTION', `Payment recorded for ${inv.number}`, id);
  };

  /** Возвращает на склад то, что списал проведённый счёт покупателю или чек POS. */
  const returnInvoiceStock = (inv: Invoice) => {
    const inventoryItems = readInventory();
    let changed = false;
    inv.items.forEach(line => {
      const index = inventoryItems.findIndex(i => i.id === line.inventoryItemId);
      if (index < 0) return;
      const item = inventoryItems[index];
      const atLocation = item.stockByLocation?.[inv.warehouseId] || 0;
      inventoryItems[index] = {
        ...item,
        quantity: item.quantity + line.quantity,
        stockByLocation: { ...item.stockByLocation, [inv.warehouseId]: atLocation + line.quantity }
      };
      changed = true;
    });
    if (changed) setInventory(inventoryItems);
  };

  /** Ссылки, которыми счёт покупателю подписывает свои проводки. */
  const invoiceReferences = (number: string): string[] =>
    [`INV-${number}`, `VAT-${number}`, `COGS-${number}`, `PMT-${number}`];

  /**
   * Аннулирование счёта сторнирует и его проводки.
   *
   * Раньше менялся только статус документа, а выручка, НДС и себестоимость
   * оставались в журнале: баланс и П&У продолжали показывать отменённую
   * продажу, и сторнировать проводки приходилось вручную.
   */
  const voidInvoice = (id: string) => {
    const inv = invoices.find(i => i.id === id);
    if (!inv) throw new Error('Invoice not found');

    const reversed = voidDocumentEntries(inv.id, invoiceReferences(inv.number));

    // Проведённый счёт списал товар со склада — аннулирование его возвращает.
    // Раньше сторнировались только проводки, и остатки расходились с учётом.
    if (inv.status === 'POSTED' || inv.status === 'PAID') {
      returnInvoiceStock(inv);
    }

    setInvoices(prev => prev.map(i => i.id === id ? { ...i, status: 'VOID' } : i));
    logAction('VOID_TRANSACTION', `Voided invoice ${inv.number}, сторнировано проводок: ${reversed}`, id);
  };

  /**
   * Удаление документа не трогает журнал, поэтому документ с живыми проводками
   * удалять нельзя — иначе проводки остались бы в учёте без документа, который
   * их объясняет. Сначала аннулирование, потом удаление.
   */
  const deleteInvoice = (id: string) => {
    const inv = invoices.find(i => i.id === id);
    if (inv && hasPostedEntries(inv.id, invoiceReferences(inv.number))) {
      throw new Error(t('error.document_has_entries'));
    }

    setInvoices(prev => prev.filter(i => i.id !== id));
    InvoicesRepo.delete(id).catch(console.error);
    logAction('DELETE_INVOICE', 'Deleted invoice', id);
  };

  // --- POS Atomic Transaction ---
  const processPOSSale = (data: {
    items: InvoiceItem[];
    subtotal: number;
    taxAmount: number;
    taxRate: number;
    total: number;
    paymentMethod: 'CASH' | 'CARD';
    warehouseId: string;
    customerName: string;
  }): Invoice => {
    const { items, subtotal, taxAmount, taxRate, total, paymentMethod, warehouseId, customerName } = data;
    const date = todayISO();
    assertOpenPeriod(date);
    const invoiceNumber = nextDocumentNumber('POS', date, invoices.map(i => i.number));

    // 1. Identify Accounts
    const cashAccount = accounts.find(a => a.id === settings.accountMapping.defaultCash) || accounts.find(a => a.type === 'ASSET');
    const revenueAccount = accounts.find(a => a.id === settings.accountMapping.defaultSalesRevenue) || accounts.find(a => a.type === 'REVENUE');
    // Откат «первый счёт типа LIABILITY» убран: он уводил НДС на кредиторскую
    // задолженность, и расхождение находилось только при сверке отчётов.
    const taxAccount = taxAmount > 0 ? taxAccountOrFail('PAYABLE') : null;
    const cogsAccount = accounts.find(a => a.id === settings.accountMapping.defaultCOGS) || accounts.find(a => a.type === 'EXPENSE');
    const inventoryAssetAccount = accounts.find(a => a.id === settings.accountMapping.defaultInventory) || accounts.find(a => a.type === 'ASSET');

    if (!cashAccount || !revenueAccount) throw new Error('Missing Cash or Revenue accounts');

    // 2. Create Invoice Object
    const newInvoice: Invoice = {
      id: newId(),
      number: invoiceNumber,
      date,
      dueDate: date,
      customerName,
      warehouseId,
      items,
      subtotal,
      taxAmount,
      taxRate,
      total,
      status: 'PAID', // Instant Payment
      notes: `POS Sale via ${paymentMethod}`
    };

    // 3. Transactions & Inventory Update
    const inventoryItems = readInventory();
    let totalCOGS = 0;

    // Inventory Deductions & COGS Calc
    items.forEach(line => {
      const idx = inventoryItems.findIndex(i => i.id === line.inventoryItemId);
      if (idx > -1) {
        const item = inventoryItems[idx];
        const currentQty = item.stockByLocation?.[warehouseId] || 0;
        
        // Update Inventory Object (In Memory)
        inventoryItems[idx] = {
          ...item,
          stockByLocation: {
            ...item.stockByLocation,
            [warehouseId]: currentQty - line.quantity
          }
        };
        
        totalCOGS += item.averageCost * line.quantity;
      }
    });

    // Save Inventory State
    setInventory(inventoryItems);

    // Create Transactions
    
    // A. Revenue (Cash Received)
    addTransaction({
      date,
      description: `POS Sale #${invoiceNumber}`,
      amount: subtotal,
      debitAccountId: cashAccount.id,
      creditAccountId: revenueAccount.id,
      reference: invoiceNumber,
      currency: 'TMT',
      documentId: newInvoice.id
    });

    // B. Tax (If Applicable)
    if (taxAccount && taxAmount > 0) {
      addTransaction({
        date,
        description: `POS Tax #${invoiceNumber}`,
        amount: taxAmount,
        debitAccountId: cashAccount.id,
        creditAccountId: taxAccount.id,
        reference: invoiceNumber,
        currency: 'TMT',
        documentId: newInvoice.id
      });
    }

    // C. COGS (Inventory Relief)
    if (totalCOGS > 0 && cogsAccount && inventoryAssetAccount) {
      addTransaction({
        date,
        description: `POS COGS #${invoiceNumber}`,
        amount: round2(totalCOGS),
        debitAccountId: cogsAccount.id,
        creditAccountId: inventoryAssetAccount.id,
        reference: invoiceNumber,
        currency: 'TMT',
        documentId: newInvoice.id
      });
    }

    // 4. Update Invoices State
    setInvoices(prev => [...prev, newInvoice]);
    logAction('CREATE_INVOICE', `POS Sale ${invoiceNumber} completed`, newInvoice.id);

    return newInvoice;
  };

  // --- Bills (Purchases) ---
  const addBill = (data: Omit<Bill, 'id' | 'status'>) => {
    assertUniqueNumber(data.number, bills);
    setBills(prev => [...prev, { ...data, id: newId(), status: 'DRAFT' }]);
  };

  const postBill = (id: string) => {
    const bill = bills.find(b => b.id === id);
    if (!bill || bill.status !== 'DRAFT') throw new Error('Invalid bill');
    assertOpenPeriod(bill.date);

    // Dr Inventory/Expense, Cr AP
    const ap = apAccount();
    let inventoryAccount = accounts.find(a => a.id === settings.accountMapping.defaultInventory) || accounts.find(a => a.type === 'ASSET'); // Fallback

    if (!ap) throw new Error('AP Account missing');

    // Входящий НДС: Дт НДС к возмещению / Кт Кредиторская задолженность.
    // Без этой проводки на кредиторку попадала только сумма без налога, а
    // оплачивалась она полностью — и на счёте расчётов оставался минус
    // размером с НДС.
    const taxAmount = round2(bill.taxAmount || 0);
    const taxAccount = taxAmount > 0 ? taxAccountOrFail('RECEIVABLE') : null;

    // Update Inventory
    const inventoryItems = readInventory();
    let inventoryUpdated = false;

    bill.items.forEach(line => {
      let debitAccId = '';
      
      if (line.type === 'PRODUCT' && line.inventoryItemId) {
        // Dr Inventory
        if (inventoryAccount) debitAccId = inventoryAccount.id;
        
        // Update Stock
        const itemIndex = inventoryItems.findIndex(i => i.id === line.inventoryItemId);
        if (itemIndex > -1) {
          const item = inventoryItems[itemIndex];
          const whId = bill.warehouseId || warehouses[0]?.id;
          const currentQty = item.stockByLocation?.[whId] || 0;
          
          // Weighted Average Cost Update
          const oldVal = item.quantity * item.averageCost;
          const newVal = oldVal + line.total;
          const newQty = item.quantity + line.quantity;
          const newAvg = newVal / newQty;

          const newItem = {
            ...item,
            quantity: newQty,
            averageCost: newAvg,
            stockByLocation: {
              ...item.stockByLocation,
              [whId]: currentQty + line.quantity
            }
          };
          inventoryItems[itemIndex] = newItem;
          inventoryUpdated = true;
        }
      } else {
        // Dr Expense
        debitAccId = line.expenseAccountId || accounts.find(a => a.type === 'EXPENSE')?.id || '';
      }

      if (debitAccId) {
        addTransaction({
          date: bill.date,
          description: `Bill #${bill.number}: ${line.description}`,
          amount: round2(line.total),
          debitAccountId: debitAccId,
          creditAccountId: ap.id,
          reference: `BILL-${bill.number}`,
          contactId: bill.contactId,
          documentId: bill.id
        });
      }
    });

    if (taxAccount && taxAmount > 0) {
      addTransaction({
        date: bill.date,
        description: `Входящий НДС по счёту #${bill.number} (${bill.taxRate}%)`,
        amount: taxAmount,
        debitAccountId: taxAccount.id,
        creditAccountId: ap.id,
        reference: `VATIN-${bill.number}`,
        contactId: bill.contactId,
        documentId: bill.id
      });
    }

    if (inventoryUpdated) {
      // One store now, so the second write that used to keep Dexie in step with
      // localStorage - and the two of them drifting apart - is gone.
      setInventory(inventoryItems);
    }

    setBills(prev => prev.map(b => b.id === id ? { ...b, status: 'POSTED' } : b));
    logAction('POST_BILL', `Posted bill ${bill.number}`, id);
  };

  const payBill = (id: string, paymentDetails: { date: string, amount: number, accountId: string }) => {
    const bill = bills.find(b => b.id === id);
    if (!bill) throw new Error('Bill not found');
    const amount = round2(Number(paymentDetails.amount));
    const paid = paidOnDocument(bill.id, bill.number);
    checkPayment(bill.status, amount, balanceDue(bill.total, paid));
    assertOpenPeriod(paymentDetails.date);

    // Dr AP, Cr Cash
    const ap = apAccount();
    if (!ap) throw new Error('AP Account missing');

    addTransaction({
      date: paymentDetails.date,
      description: `Оплата по счёту-фактуре #${bill.number}`,
      amount,
      debitAccountId: ap.id,
      creditAccountId: paymentDetails.accountId,
      reference: `PMT-${bill.number}`,
      contactId: bill.contactId,
      documentId: bill.id
    });

    if (paid + amount >= bill.total - 0.005) {
      setBills(prev => prev.map(b => b.id === id ? { ...b, status: 'PAID' } : b));
    }

    logAction('PAY_BILL', `Paid bill ${bill.number}`, id);
  };

  /**
   * Снимает со склада то, что оприходовал счёт поставщика, тем же складом,
   * что выбрал postBill. Средняя себестоимость пересчитывается без этой
   * поставки; если товара не осталось, она не меняется.
   */
  const removeBillStock = (bill: Bill) => {
    const inventoryItems = readInventory();
    const whId = bill.warehouseId || warehouses[0]?.id;
    let changed = false;
    bill.items.forEach(line => {
      if (line.type !== 'PRODUCT' || !line.inventoryItemId) return;
      const index = inventoryItems.findIndex(i => i.id === line.inventoryItemId);
      if (index < 0) return;
      const item = inventoryItems[index];
      const atLocation = item.stockByLocation?.[whId] || 0;
      const quantity = item.quantity - line.quantity;
      const remainingValue = item.quantity * item.averageCost - line.total;
      const averageCost = quantity > 0 && remainingValue > 0 ? remainingValue / quantity : item.averageCost;
      inventoryItems[index] = {
        ...item,
        quantity,
        averageCost,
        stockByLocation: { ...item.stockByLocation, [whId]: atLocation - line.quantity }
      };
      changed = true;
    });
    if (changed) setInventory(inventoryItems);
  };

  /** Ссылки, которыми счёт поставщика подписывает свои проводки. */
  const billReferences = (number: string): string[] =>
    [`BILL-${number}`, `VATIN-${number}`, `PMT-${number}`];

  /**
   * Аннулирование счёта поставщика. Раньше его не было вовсе: ошибочный счёт
   * можно было только удалить, и проводки оставались в журнале.
   */
  const voidBill = (id: string) => {
    const bill = bills.find(b => b.id === id);
    if (!bill) throw new Error('Bill not found');

    const reversed = voidDocumentEntries(bill.id, billReferences(bill.number));

    // Проведённый счёт поставщика оприходовал товар — аннулирование его снимает.
    if (bill.status === 'POSTED' || bill.status === 'PAID') {
      removeBillStock(bill);
    }

    setBills(prev => prev.map(b => b.id === id ? { ...b, status: 'VOID' } : b));
    logAction('VOID_TRANSACTION', `Voided bill ${bill.number}, сторнировано проводок: ${reversed}`, id);
  };

  const deleteBill = (id: string) => {
    const bill = bills.find(b => b.id === id);
    if (bill && hasPostedEntries(bill.id, billReferences(bill.number))) {
      throw new Error(t('error.document_has_entries'));
    }

    setBills(prev => prev.filter(b => b.id !== id));
    BillsRepo.delete(id).catch(console.error);
    logAction('DELETE_BILL', 'Deleted bill', id);
  };

  /**
   * Stock edits go through the context because it owns the inventory table: it
   * rewrites the table whenever its state changes, so a module writing to the
   * same rows directly would have its change overwritten on the next save.
   */
  /**
   * Проводка прихода на склад: Дт «Запасы» — Кт счёт-источник. Возвращает
   * счёт запасов, чтобы вызывающий не искал его второй раз.
   */
  const postStockReceipt = (description: string, reference: string, value: number, creditAccountId: string) => {
    const inventoryAccount = inventoryAccountOrFail();
    if (!creditAccountId) throw new Error(t('inventory.error.receipt_account'));
    if (creditAccountId === inventoryAccount.id) throw new Error(t('inventory.error.same_account'));
    if (value > 0) {
      addTransaction({
        date: todayISO(),
        description,
        amount: value,
        debitAccountId: inventoryAccount.id,
        creditAccountId,
        reference
      });
    }
  };

  /**
   * Раньше количество из формы новой позиции записывалось только в карточку:
   * ни на один склад оно не попадало (в документах товар числился с нулём),
   * а проводки не было — запасы на складе расходились со счётом «Запасы».
   */
  const addInventoryItem = (item: InventoryItem, receipt?: StockReceipt) => {
    const quantity = Number(item.quantity) || 0;
    let newItem: InventoryItem = { ...item, quantity };

    if (quantity > 0 && receipt) {
      if (!receipt.warehouseId) throw new Error(t('inventory.error.receipt_warehouse'));
      assertOpenPeriod(todayISO());
      postStockReceipt(
        `Оприходование: ${item.name} (${quantity} ${item.unit})`,
        `RCV-${item.sku}`,
        round2(quantity * (item.averageCost || 0)),
        receipt.accountId
      );
      newItem = { ...newItem, stockByLocation: { [receipt.warehouseId]: quantity } };
    } else if (quantity > 0) {
      const placed = Object.values(item.stockByLocation || {}).reduce((sum, qty) => sum + (Number(qty) || 0), 0);
      if (Math.abs(placed - quantity) > 0.0005) throw new Error(t('inventory.error.receipt_warehouse'));
    }

    setInventory([newItem, ...readInventory()]);
    logAction('ADJUST_INVENTORY', `Created inventory item ${item.sku} (${quantity})`, item.id);
  };

  /**
   * «+» и «−» в строке товара. Раньше они меняли только количество (а приход
   * ещё и затирал среднюю себестоимость ценой последней закупки), выбранный
   * в форме счёт не использовался, и в учёт ничего не попадало.
   */
  const recordStockOperation = (
    itemId: string,
    operation: 'PURCHASE' | 'SALE',
    data: { qty: number; unitPrice: number; accountId: string; warehouseId: string }
  ) => {
    const qty = Number(data.qty) || 0;
    const unitPrice = Number(data.unitPrice) || 0;
    if (!(qty > 0)) throw new Error(t('error.payment_amount_invalid'));
    if (!data.warehouseId) throw new Error(t('inventory.error.receipt_warehouse'));
    assertOpenPeriod(todayISO());

    const inventoryItems = readInventory();
    const index = inventoryItems.findIndex(i => i.id === itemId);
    if (index < 0) throw new Error('Item not found');
    const item = inventoryItems[index];
    const atLocation = item.stockByLocation?.[data.warehouseId] || 0;
    const roundQty = (value: number) => Math.round(value * 1000) / 1000;

    if (operation === 'PURCHASE') {
      const value = round2(qty * unitPrice);
      postStockReceipt(
        `Приход: ${item.name} (${qty} ${item.unit} × ${unitPrice})`,
        `RCV-${item.sku}`,
        value,
        data.accountId
      );
      // Средневзвешенная себестоимость. Отрицательный остаток (продали больше,
      // чем было) в расчёт не берётся, иначе средняя улетала бы в абсурд.
      const baseQty = Math.max(0, item.quantity);
      const averageCost = (baseQty * item.averageCost + value) / (baseQty + qty);
      inventoryItems[index] = {
        ...item,
        quantity: roundQty(item.quantity + qty),
        averageCost,
        stockByLocation: { ...item.stockByLocation, [data.warehouseId]: roundQty(atLocation + qty) }
      };
    } else {
      const inventoryAccount = inventoryAccountOrFail();
      const revenueAccount = accounts.find(a => a.id === settings.accountMapping.defaultSalesRevenue);
      const cogsAccount = accounts.find(a => a.id === settings.accountMapping.defaultCOGS);
      if (!revenueAccount || !cogsAccount) throw new Error(t('inventory.error.sale_accounts_missing'));
      if (!data.accountId) throw new Error(t('inventory.error.receipt_account'));
      if (data.accountId === inventoryAccount.id) throw new Error(t('inventory.error.same_account'));
      const reference = `SALE-${item.sku}-${Date.now().toString().slice(-6)}`;
      const revenue = round2(qty * unitPrice);
      if (revenue > 0) {
        addTransaction({
          date: todayISO(),
          description: `Продажа со склада: ${item.name} (${qty} ${item.unit})`,
          amount: revenue,
          debitAccountId: data.accountId,
          creditAccountId: revenueAccount.id,
          reference
        });
      }
      const cost = round2(qty * item.averageCost);
      if (cost > 0) {
        addTransaction({
          date: todayISO(),
          description: `Себестоимость продажи со склада: ${item.name} (${qty} ${item.unit})`,
          amount: cost,
          debitAccountId: cogsAccount.id,
          creditAccountId: inventoryAccount.id,
          reference
        });
      }
      inventoryItems[index] = {
        ...item,
        quantity: roundQty(item.quantity - qty),
        stockByLocation: { ...item.stockByLocation, [data.warehouseId]: roundQty(atLocation - qty) }
      };
    }

    setInventory(inventoryItems);
    logAction('ADJUST_INVENTORY', `${operation === 'PURCHASE' ? 'Receipt' : 'Sale'} ${qty} ${item.sku} @ ${unitPrice}`, itemId);
  };

  const updateInventoryItem = (id: string, changes: Partial<InventoryItem>) => {
    setInventory(readInventory().map(item => (item.id === id ? { ...item, ...changes } : item)));
  };

  const deleteInventoryItem = (id: string) => {
    // Previously this only removed the row from Dexie while the copy in
    // localStorage survived, so a deleted item came back on the next read.
    setInventory(readInventory().filter(item => item.id !== id));
    logAction('DELETE_INVENTORY_ITEM', 'Deleted inventory item', id);
  };

  // --- Contacts ---
  const addContact = (data: Omit<Contact, 'id'>) => setContacts(prev => [...prev, { ...data, id: newId() }]);
  const updateContact = (id: string, updates: Partial<Contact>) => setContacts(prev => prev.map(c => c.id === id ? { ...c, ...updates } : c));
  const deleteContact = (id: string) => setContacts(prev => prev.filter(c => c.id !== id));

  // --- Projects ---
  const addProject = (data: Omit<Project, 'id'>) => setProjects(prev => [...prev, { ...data, id: newId() }]);
  const updateProject = (id: string, updates: Partial<Project>) => setProjects(prev => prev.map(p => p.id === id ? { ...p, ...updates } : p));
  const deleteProject = (id: string) => setProjects(prev => prev.filter(p => p.id !== id));

  // --- BOM & Manufacturing ---
  const addBOM = (data: Omit<BillOfMaterials, 'id'>) => setBoms(prev => [...prev, { ...data, id: newId() }]);
  const deleteBOM = (id: string) => setBoms(prev => prev.filter(b => b.id !== id));
  
  const produceItem = (bomId: string, quantity: number, srcAccountId: string, tgtAccountId: string, srcWhId: string, tgtWhId: string, workOrderId?: string) => {
    const bom = boms.find(b => b.id === bomId);
    if (!bom) throw new Error('BOM not found');
    assertOpenPeriod(todayISO());

    const inventoryItems = readInventory();
    let totalCost = 0;

    // 1. Consume Ingredients
    bom.components.forEach(comp => {
      const itemIndex = inventoryItems.findIndex(i => i.id === comp.inventoryItemId);
      if (itemIndex > -1) {
        const item = inventoryItems[itemIndex];
        const consumeQty = comp.quantity * quantity;
        
        // Deduct Stock
        const currentQty = item.stockByLocation?.[srcWhId] || 0;
        
        const cost = item.averageCost * consumeQty;
        totalCost += cost;

        inventoryItems[itemIndex] = {
          ...item,
          quantity: item.quantity - consumeQty,
          stockByLocation: { ...item.stockByLocation, [srcWhId]: currentQty - consumeQty }
        };
      }
    });

    // 2. Add Finished Good
    const finishedIndex = inventoryItems.findIndex(i => i.id === bom.finishedGoodId);
    if (finishedIndex > -1) {
      const item = inventoryItems[finishedIndex];
      const oldVal = item.quantity * item.averageCost;
      const newVal = oldVal + totalCost;
      const newQty = item.quantity + quantity;
      const newAvg = newVal / newQty;

      inventoryItems[finishedIndex] = {
        ...item,
        quantity: newQty,
        averageCost: newAvg,
        stockByLocation: { ...item.stockByLocation, [tgtWhId]: (item.stockByLocation?.[tgtWhId] || 0) + quantity }
      };
    }

    // 3. Transactions
    // Credit Raw Materials, Debit WIP/Finished Goods
    // We do one generic transaction for simplicity: Dr Finished Goods, Cr Raw Materials
    addTransaction({
      date: todayISO(),
      description: `Production Run: ${bom.name} x ${quantity}`,
      amount: totalCost,
      debitAccountId: tgtAccountId,
      creditAccountId: srcAccountId,
      reference: `MFG-${Date.now().toString().slice(-6)}`
    });

    // Save Inventory
    setInventory(inventoryItems);
    
    // Update WO if exists
    if (workOrderId) {
      setWorkOrders(prev => prev.map(wo => wo.id === workOrderId ? { ...wo, status: 'COMPLETED', producedDate: todayISO() } : wo));
    }

    logAction('RUN_PRODUCTION', `Produced ${quantity} of ${bom.name}`, bomId);
  };

  // --- Warehousing ---
  const addWarehouse = (data: Omit<Warehouse, 'id'>) => setWarehouses(prev => [...prev, { ...data, id: newId() }]);
  const deleteWarehouse = (id: string) => setWarehouses(prev => prev.filter(w => w.id !== id));
  
  const transferStock = (itemId: string, fromWhId: string, toWhId: string, qty: number) => {
    const inventoryItems = readInventory();
    const index = inventoryItems.findIndex(i => i.id === itemId);
    if (index === -1) throw new Error('Item not found');
    
    const item = inventoryItems[index];
    const sourceQty = item.stockByLocation?.[fromWhId] || 0;
    
    if (sourceQty < qty) throw new Error('Insufficient stock in source warehouse');

    const newItem = {
      ...item,
      stockByLocation: {
        ...item.stockByLocation,
        [fromWhId]: sourceQty - qty,
        [toWhId]: (item.stockByLocation?.[toWhId] || 0) + qty
      }
    };
    
    inventoryItems[index] = newItem;
    setInventory(inventoryItems);
    logAction('TRANSFER_STOCK', `Moved ${qty} of ${item.name} from ${fromWhId} to ${toWhId}`, itemId);
  };

  const adjustStock = (itemId: string, warehouseId: string, newQuantity: number, adjustmentAccountId: string, reason: string) => {
    assertOpenPeriod(todayISO());
    const inventoryItems = readInventory();
    const itemIndex = inventoryItems.findIndex(i => i.id === itemId);
    
    if (itemIndex === -1) throw new Error('Item not found');
    
    const item = inventoryItems[itemIndex];
    const currentQty = item.stockByLocation?.[warehouseId] || 0;
    const diff = newQuantity - currentQty;

    if (diff === 0) return;

    // Financial Impact
    const valueChange = Math.abs(diff) * item.averageCost;
    const inventoryAssetAccount = accounts.find(a => a.id === settings.accountMapping.defaultInventory) || accounts.find(a => a.type === 'ASSET');
    
    if (!inventoryAssetAccount) throw new Error('Inventory Asset account not configured in Settings.');

    let debitAccId = '';
    let creditAccId = '';
    let description = '';

    if (diff < 0) {
      // Loss (Shrinkage): Debit Expense, Credit Asset
      debitAccId = adjustmentAccountId;
      creditAccId = inventoryAssetAccount.id;
      description = `Inventory Shrinkage: ${item.name} (${diff}). Reason: ${reason}`;
    } else {
      // Gain (Found): Debit Asset, Credit Income/Expense(Contra)
      debitAccId = inventoryAssetAccount.id;
      creditAccId = adjustmentAccountId;
      description = `Inventory Gain: ${item.name} (+${diff}). Reason: ${reason}`;
    }

    addTransaction({
      date: todayISO(),
      description: description,
      amount: valueChange,
      debitAccountId: debitAccId,
      creditAccountId: creditAccId,
      reference: `ADJ-${Date.now().toString().slice(-6)}`
    });

    const updatedItem = {
      ...item,
      quantity: item.quantity + diff,
      stockByLocation: {
        ...item.stockByLocation,
        [warehouseId]: newQuantity
      }
    };

    inventoryItems[itemIndex] = updatedItem;
    setInventory(inventoryItems);
    logAction('ADJUST_INVENTORY', `Adjusted ${item.sku} in ${warehouseId} by ${diff}. Reason: ${reason}`, itemId);
  };

  // --- Work Orders ---
  const addWorkOrder = (data: Omit<WorkOrder, 'id'>) => setWorkOrders(prev => [...prev, { ...data, id: newId() }]);
  const updateWorkOrder = (id: string, updates: Partial<WorkOrder>) => setWorkOrders(prev => prev.map(w => w.id === id ? { ...w, ...updates } : w));
  const deleteWorkOrder = (id: string) => setWorkOrders(prev => prev.filter(w => w.id !== id));

  // --- Purchase Orders ---
  const addPurchaseOrder = (data: Omit<PurchaseOrder, 'id'>) => {
    assertUniqueNumber(data.number, purchaseOrders);
    setPurchaseOrders(prev => [...prev, { ...data, id: newId() }]);
  };
  const updatePurchaseOrder = (id: string, updates: Partial<PurchaseOrder>) => setPurchaseOrders(prev => prev.map(p => p.id === id ? { ...p, ...updates } : p));
  const deletePurchaseOrder = (id: string) => setPurchaseOrders(prev => prev.filter(p => p.id !== id));
  
  const convertPOtoBill = (id: string) => {
    const po = purchaseOrders.find(p => p.id === id);
    if (!po) throw new Error('PO not found');
    
    // Счёт поставщика получает следующий номер года, а не переделанный номер
    // заказа: при сквозной нумерации тот мог совпасть с уже выписанным счётом.
    const date = todayISO();
    const billNumber = nextDocumentNumber('СП', date, bills.map(b => b.number));
    addBill({
      number: billNumber,
      date,
      dueDate: addDays(date, 14),
      supplierName: po.supplierName,
      contactId: po.contactId,
      warehouseId: po.warehouseId,
      items: po.items,
      subtotal: po.subtotal,
      taxAmount: po.taxAmount,
      taxRate: po.taxRate,
      total: po.total,
      notes: `Converted from PO ${po.number}`
    });

    // Close PO
    updatePurchaseOrder(id, { status: 'CLOSED' });
    logAction('CONVERT_PO', `Converted PO ${po.number} to Bill`, id);
  };

  const toggleReconciled = (txId: string) => {
    setTransactions(prev => prev.map(t => t.id === txId ? { ...t, isReconciled: !t.isReconciled } : t));
  };

  return (
    <AccountingContext.Provider value={{ 
      accounts, transactions, settings, recurringTemplates, auditLog, invoices, bills, contacts, projects, boms, warehouses, workOrders, purchaseOrders,
      inventory, storageReady, storageError,
      addTransaction, voidTransaction, isPeriodClosed, assertOpenPeriod, getAccountBalance, addAccount, deleteAccount, importData, updateSettings,
      postOpeningBalances, openingBalances,
      addRecurringTemplate, updateRecurringTemplate, deleteRecurringTemplate, processRecurring, logAction, clearAuditLog,
      addInvoice, postInvoice, payInvoice, getInvoiceBalanceDue, voidInvoice, deleteInvoice, addBill, postBill, payBill, getBillBalanceDue, voidBill, deleteBill, addContact, updateContact, deleteContact, addProject, updateProject, deleteProject,
      addBOM, deleteBOM, produceItem, addWarehouse, deleteWarehouse, transferStock, adjustStock, deleteInventoryItem,
      addInventoryItem, recordStockOperation, updateInventoryItem,
      addWorkOrder, updateWorkOrder, deleteWorkOrder, toggleReconciled,
      addPurchaseOrder, updatePurchaseOrder, deletePurchaseOrder, convertPOtoBill,
      processPOSSale
    }}>
      {children}
    </AccountingContext.Provider>
  );
};

export const useAccounting = () => {
  const context = useContext(AccountingContext);
  if (context === undefined) {
    throw new Error('useAccounting must be used within an AccountingProvider');
  }
  return context;
};