export type ThemeMode = 'light' | 'dark' | 'auto';

export enum Language {
  RU = 'ru',
  EN = 'en',
  TK = 'tk'
}

export interface NavItem {
  id: string;
  label: string;
  path: string;
  icon: string;
}

export interface KPIMetric {
  id: string;
  label: string;
  value: number;
  currency: string;
  trend: number;
  trendDirection: 'up' | 'down' | 'neutral';
}

export type AccountType = 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';

export interface Account {
  id: string;
  code: string;
  name: string;
  type: AccountType;
  balance: number;
  currency?: string;
  description?: string;
}

export interface Transaction {
  id: string;
  date: string;
  description: string;
  amount: number;
  debitAccountId: string;
  creditAccountId: string;
  debitAccountName?: string;
  creditAccountName?: string;
  reference?: string;
  projectId?: string;
  contactId?: string;
  employeeId?: string;
  currency?: string;
  exchangeRate?: number;
  status?: 'POSTED' | 'VOID' | 'VOIDED';
  isReconciled?: boolean;
  /**
   * Документ, который создал эту проводку: счёт покупателю, счёт поставщика,
   * продажа через кассу. По нему проводки находятся при аннулировании
   * документа — поле «Документ» (`reference`) для этого не годится, оно
   * текстовое и у счёта покупателя может совпасть со счётом поставщика.
   * У ручных проводок пустое.
   */
  documentId?: string;
  /**
   * У исправительной проводки закрытого периода — id проводки, которую она
   * сторнирует. Оригинал остаётся в своём (закрытом) периоде проведённым, а
   * эта запись ложится в открытый период и участвует в отчётах как обычная.
   */
  reversalOf?: string;
}

export type Frequency = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';

export interface RecurringTemplate {
  id: string;
  description: string;
  amount: number;
  debitAccountId: string;
  creditAccountId: string;
  frequency: Frequency;
  nextRunDate: string;
  active: boolean;
  /** Число месяца, к которому привязан шаблон (для MONTHLY и YEARLY). */
  anchorDay?: number;
}

export interface AccountMapping {
  defaultCash: string;
  defaultInventory: string;
  defaultSalesRevenue: string;
  defaultCOGS: string;
  defaultPayrollExpense: string;
  defaultDepreciationExpense: string;
  defaultTaxPayable: string;
  defaultTaxReceivable: string;
  /**
   * Счета расчётов с покупателями и поставщиками. Необязательные: в базах,
   * созданных до их появления, этих ключей в сохранённых настройках нет.
   * Пока они не выбраны, счёт подбирается по названию — см. resolveArAccount
   * в context/AccountingContext.tsx.
   */
  defaultAccountsReceivable?: string;
  defaultAccountsPayable?: string;
}

export interface SystemSettings {
  companyName: string;
  taxId: string;
  phone?: string;
  email?: string;
  legalAddress?: string;
  physicalAddress?: string;
  bankName?: string;
  bankAddress?: string;
  bankCode?: string;
  swift?: string;
  accountNumber?: string;
  currencyAccountNumber?: string;
  correspondentAccount?: string;
  defaultTaxRate: number;
  accountMapping: AccountMapping;
  exchangeRates: Record<string, number>;
  lockDate?: string;
}

export type AuditAction = 
  | 'LOGIN' 
  | 'LOGOUT' 
  | 'CREATE_TRANSACTION' 
  | 'VOID_TRANSACTION' 
  | 'UPDATE_SETTINGS' 
  | 'RESET_DATA' 
  | 'IMPORT_DATA' 
  | 'BACKUP_RESTORE'
  | 'RUN_PAYROLL'
  | 'RUN_DEPRECIATION'
  | 'CREATE_INVOICE'
  | 'POST_INVOICE'
  | 'DELETE_INVOICE'
  | 'CREATE_BILL'
  | 'POST_BILL'
  | 'PAY_BILL'
  | 'DELETE_BILL'
  | 'CREATE_PO'
  | 'CONVERT_PO'
  | 'CREATE_CONTACT'
  | 'UPDATE_CONTACT'
  | 'CREATE_PROJECT'
  | 'UPDATE_PROJECT'
  | 'CREATE_BOM'
  | 'RUN_PRODUCTION'
  | 'TRANSFER_STOCK'
  | 'ADJUST_INVENTORY'
  | 'DELETE_INVENTORY_ITEM'
  | 'CREATE_WORK_ORDER'
  | 'UPDATE_WORK_ORDER'
  | 'RECONCILE_TX'
  | 'OPENING_BALANCES';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  action: AuditAction;
  user: string;
  details: string;
  entityId?: string;
  /**
   * Which installation wrote the row. Rows that arrive over LAN sync carry a
   * peer's id, and the licence clock anchor ignores those: one machine with a
   * wrong clock would otherwise poison the anchor for the whole office.
   */
  deviceId?: string;
}

export type InvoiceStatus = 'DRAFT' | 'POSTED' | 'PAID' | 'VOID';

export interface InvoiceItem {
  id: string;
  inventoryItemId: string;
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

export interface Invoice {
  id: string;
  number: string;
  date: string;
  dueDate: string;
  customerName: string;
  contactId?: string;
  projectId?: string;
  warehouseId: string;
  items: InvoiceItem[];
  subtotal: number;
  taxAmount: number;
  taxRate: number;
  total: number;
  status: InvoiceStatus;
  notes?: string;
}

export type BillStatus = 'DRAFT' | 'POSTED' | 'PAID' | 'VOID';
export type BillItemType = 'PRODUCT' | 'EXPENSE';

export interface BillItem {
  id: string;
  type: BillItemType;
  inventoryItemId?: string;
  expenseAccountId?: string;
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

export interface Bill {
  id: string;
  number: string;
  date: string;
  dueDate: string;
  supplierName: string;
  contactId?: string;
  warehouseId?: string;
  items: BillItem[];
  subtotal: number;
  taxAmount: number;
  taxRate: number;
  total: number;
  status: BillStatus;
  notes?: string;
}

export interface PurchaseOrder extends Omit<Bill, 'status' | 'dueDate'> {
  expectedDate: string;
  status: 'DRAFT' | 'SENT' | 'CLOSED' | 'CANCELLED';
}

export type ContactType = 'CUSTOMER' | 'SUPPLIER' | 'BOTH';

export interface Contact {
  id: string;
  name: string;
  type: ContactType;
  phone?: string;
  email?: string;
  taxId?: string;
  address?: string;
  legalAddress?: string;
  physicalAddress?: string;
  bankName?: string;
  bankAddress?: string;
  bankCode?: string;
  swift?: string;
  accountNumber?: string;
  currencyAccountNumber?: string;
  correspondentAccount?: string;
  notes?: string;
}

export interface InventoryItem {
  id: string;
  sku: string;
  name: string;
  unit: string;
  quantity: number;
  averageCost: number;
  salesPrice: number;
  category?: string;
  stockByLocation?: Record<string, number>;
}

export interface Warehouse {
  id: string;
  name: string;
  isDefault: boolean;
}

export type InventoryOperationType = 'PURCHASE' | 'SALE' | 'ADJUSTMENT' | 'TRANSFER' | 'PRODUCTION';

export interface Asset {
  id: string;
  name: string;
  serialNumber: string;
  purchaseDate: string;
  cost: number;
  usefulLifeMonths: number;
  accumulatedDepreciation: number;
  isFullyDepreciated: boolean;
  /** Последний месяц, за который начислена амортизация, `YYYY-MM`. */
  lastDepreciationPeriod?: string;
}

export type EmployeeStatus = 'ACTIVE' | 'ON_LEAVE' | 'TERMINATED';
export type EmployeePayType = 'FIXED' | 'PIECE_RATE';

export interface Employee {
  id: string;
  firstName: string;
  lastName: string;
  middleName?: string;
  position: string;
  department: string;
  salary: number;
  status: EmployeeStatus;
  joinedDate: string;
  employeeNumber?: string;
  fullName?: string;
  payType?: EmployeePayType;    // FIXED = повременная, PIECE_RATE = сдельная
  pieceRate?: number;           // расценка за единицу (при сдельной)
  bonusRate?: number;           // % премии от оклада/выработки
  incomeTaxRate?: number;       // % НДФЛ (подоходный налог)
  socialRate?: number;          // % социальных отчислений
}

export interface PayrollRecord {
  id: string;
  employeeId: string;
  period: string;
  date: string;
  baseSalary: number;
  bonuses: number;
  overtime: number;
  allowances: number;
  grossSalary: number;
  incomeTax: number;
  socialFunds: number;
  otherDeductions: number;
  totalDeductions: number;
  netSalary: number;
  status?: 'DRAFT' | 'APPROVED' | 'PAID';
  paidDate?: string;
}

export type ProjectStatus = 'ACTIVE' | 'ARCHIVED' | 'COMPLETED';

export interface Project {
  id: string;
  code: string;
  name: string;
  status: ProjectStatus;
  budget?: number;
  description?: string;
  startDate: string;
  endDate?: string;
}

export interface BOMComponent {
  inventoryItemId: string;
  quantity: number;
}

export interface BillOfMaterials {
  id: string;
  name: string;
  finishedGoodId: string;
  components: BOMComponent[];
}

export type WorkOrderStatus = 'PLANNED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export interface WorkOrder {
  id: string;
  number: string;
  bomId: string;
  bomName: string;
  quantity: number;
  status: WorkOrderStatus;
  startDate: string;
  dueDate: string;
  producedDate?: string;
  notes?: string;
}

export type NotificationType = 'success' | 'error' | 'warning' | 'info';

export interface Notification {
  id: string;
  message: string;
  type: NotificationType;
  duration?: number;
  actionLabel?: string;
  onAction?: () => void;
}

export type Dictionary = Record<string, string>;

export type BudgetMap = Record<string, number>;

export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface ComplianceIssue {
  id: string;
  transactionId?: string;
  date: string;
  description: string;
  amount: number;
  riskLevel: RiskLevel;
  ruleTriggered: string;
}

export interface TreasurySuggestion {
  id: string;
  type: 'TRANSFER' | 'HOLD' | 'INVEST';
  description: string;
  amount: number;
  fromAccount?: string;
  toAccount?: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
}