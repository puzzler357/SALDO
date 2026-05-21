import { z } from 'zod';

/**
 * Zod схемы валидации для всех сущностей системы
 */

// ================== ACCOUNT ==================
export const AccountSchema = z.object({
  id: z.string().uuid().optional(),
  code: z.string().min(1, 'Код счета обязателен'),
  name: z.string().min(1, 'Наименование счета обязательно'),
  type: z.enum(['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE']),
  balance: z.number().default(0),
  currency: z.string().default('TMT'),
  parentId: z.string().uuid().optional(),
  description: z.string().optional(),
  isActive: z.boolean().default(true),
});

export type AccountData = z.infer<typeof AccountSchema>;

// ================== TRANSACTION ==================
export const TransactionSchema = z.object({
  id: z.string().uuid().optional(),
  date: z.union([z.string(), z.date()]),
  type: z.enum(['JOURNAL', 'INVOICE', 'BILL', 'PAYMENT', 'RECEIPT', 'TRANSFER', 'ADJUSTMENT']),
  debitAccountId: z.string().min(1, 'Счет дебета обязателен'),
  creditAccountId: z.string().min(1, 'Счет кредита обязателен'),
  amount: z.number().positive('Сумма должна быть положительной'),
  currency: z.string().default('TMT'),
  description: z.string().min(1, 'Описание обязательно'),
  reference: z.string().optional(),
  documentRef: z.string().optional(),
  contactId: z.string().uuid().optional(),
  projectId: z.string().uuid().optional(),
  attachments: z.array(z.string()).optional(),
  createdBy: z.string().optional(),
  createdAt: z.union([z.string(), z.date()]).optional(),
  status: z.enum(['DRAFT', 'POSTED', 'VOID']).default('POSTED'),
});

export type TransactionData = z.infer<typeof TransactionSchema>;

// ================== EMPLOYEE ==================
export const EmployeeSchema = z.object({
  id: z.string().uuid().optional(),
  employeeNumber: z.string().min(1, 'Табельный номер обязателен'),
  fullName: z.string().min(1, 'ФИО обязательно'),
  position: z.string().min(1, 'Должность обязательна'),
  department: z.string().optional(),
  salary: z.number().nonnegative('Оклад не может быть отрицательным'),
  joinedDate: z.union([z.string(), z.date()]),
  terminationDate: z.union([z.string(), z.date()]).optional(),
  email: z.string().email('Некорректный email').optional().or(z.literal('')),
  phone: z.string().optional(),
  taxId: z.string().optional(),
  address: z.string().optional(),
  bankAccount: z.string().optional(),
  status: z.enum(['ACTIVE', 'ON_LEAVE', 'TERMINATED']).default('ACTIVE'),
});

export type EmployeeData = z.infer<typeof EmployeeSchema>;

// ================== INVENTORY ITEM ==================
export const InventoryItemSchema = z.object({
  id: z.string().uuid().optional(),
  sku: z.string().min(1, 'Код товара обязателен'),
  name: z.string().min(1, 'Наименование обязательно'),
  description: z.string().optional(),
  unit: z.string().min(1, 'Единица измерения обязательна'),
  quantity: z.number().min(0, 'Количество не может быть отрицательным').default(0),
  reservedQty: z.number().min(0).default(0),
  averageCost: z.number().min(0, 'Себестоимость не может быть отрицательной'),
  salesPrice: z.number().min(0, 'Цена продажи не может быть отрицательной').optional(),
  category: z.string().optional(),
  warehouseId: z.string().uuid().optional(),
  reorderLevel: z.number().min(0).optional(),
  barcode: z.string().optional(),
  isActive: z.boolean().default(true),
});

export type InventoryItemData = z.infer<typeof InventoryItemSchema>;

// ================== ASSET ==================
export const AssetSchema = z.object({
  id: z.string().uuid().optional(),
  assetCode: z.string().min(1, 'Код ОС обязателен'),
  name: z.string().min(1, 'Наименование обязательно'),
  serialNumber: z.string().optional(),
  purchaseDate: z.union([z.string(), z.date()]),
  cost: z.number().positive('Стоимость должна быть положительной'),
  accumulatedDepreciation: z.number().min(0).default(0),
  usefulLifeMonths: z.number().int().positive('Срок службы должен быть положительным'),
  salvageValue: z.number().min(0).default(0),
  category: z.string().optional(),
  location: z.string().optional(),
  responsible: z.string().optional(),
  status: z.enum(['IN_USE', 'DISPOSED', 'SOLD']).default('IN_USE'),
  disposalDate: z.union([z.string(), z.date()]).optional(),
});

export type AssetData = z.infer<typeof AssetSchema>;

// ================== CONTACT ==================
export const ContactSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(1, 'Наименование обязательно'),
  type: z.enum(['CUSTOMER', 'SUPPLIER', 'BOTH']).default('CUSTOMER'),
  taxId: z.string().optional(),
  email: z.string().email('Некорректный email').optional().or(z.literal('')),
  phone: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  contactPerson: z.string().optional(),
  paymentTerms: z.number().int().optional(),
  creditLimit: z.number().optional(),
  balance: z.number().default(0),
  notes: z.string().optional(),
  isActive: z.boolean().default(true),
});

export type ContactData = z.infer<typeof ContactSchema>;

// ================== INVOICE ==================
export const InvoiceSchema = z.object({
  id: z.string().uuid().optional(),
  invoiceNumber: z.string().min(1, 'Номер счета обязателен'),
  contactId: z.string().uuid('Некорректный ID контакта'),
  date: z.union([z.string(), z.date()]),
  dueDate: z.union([z.string(), z.date()]),
  items: z.array(z.object({
    itemId: z.string().uuid(),
    description: z.string(),
    quantity: z.number().positive(),
    price: z.number().nonnegative(),
    total: z.number().nonnegative(),
  })).min(1, 'Должна быть хотя бы одна позиция'),
  subtotal: z.number().nonnegative(),
  tax: z.number().nonnegative().default(0),
  total: z.number().nonnegative(),
  paid: z.number().nonnegative().default(0),
  status: z.enum(['DRAFT', 'SENT', 'PAID', 'OVERDUE', 'VOID']).default('DRAFT'),
  notes: z.string().optional(),
});

export type InvoiceData = z.infer<typeof InvoiceSchema>;

// ================== PROJECT ==================
export const ProjectSchema = z.object({
  id: z.string().uuid().optional(),
  projectCode: z.string().min(1, 'Код проекта обязателен'),
  name: z.string().min(1, 'Наименование обязательно'),
  description: z.string().optional(),
  clientId: z.string().uuid().optional(),
  startDate: z.union([z.string(), z.date()]),
  endDate: z.union([z.string(), z.date()]).optional(),
  budget: z.number().nonnegative().optional(),
  actualCost: z.number().nonnegative().default(0),
  status: z.enum(['PLANNING', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED']).default('PLANNING'),
  manager: z.string().optional(),
  progress: z.number().min(0).max(100).default(0),
});

export type ProjectData = z.infer<typeof ProjectSchema>;

// ================== PAYROLL RECORD ==================
export const PayrollRecordSchema = z.object({
  id: z.string().uuid().optional(),
  employeeId: z.string().uuid('Некорректный ID сотрудника'),
  period: z.string().regex(/^\d{4}-\d{2}$/, 'Период должен быть в формате YYYY-MM'),
  baseSalary: z.number().nonnegative(),
  overtime: z.number().nonnegative().default(0),
  bonuses: z.number().nonnegative().default(0),
  allowances: z.number().nonnegative().default(0),
  grossPay: z.number().nonnegative(),
  incomeTax: z.number().nonnegative().default(0),
  socialTax: z.number().nonnegative().default(0),
  otherDeductions: z.number().nonnegative().default(0),
  netPay: z.number().nonnegative(),
  paymentDate: z.union([z.string(), z.date()]).optional(),
  status: z.enum(['DRAFT', 'APPROVED', 'PAID']).default('DRAFT'),
  notes: z.string().optional(),
});

export type PayrollRecordData = z.infer<typeof PayrollRecordSchema>;
