import { z } from 'zod';

/**
 * Zod схемы валидации для импорта данных из Excel
 */

// ================== EMPLOYEE SCHEMA ==================
export const EmployeeExcelSchema = z.object({
  employeeNumber: z.string().min(1, 'Табельный номер обязателен'),
  fullName: z.string().min(1, 'ФИО обязательно'),
  position: z.string().min(1, 'Должность обязательна'),
  department: z.string().optional(),
  salary: z.number().positive('Оклад должен быть положительным'),
  joinedDate: z.union([z.string(), z.date()]),
  email: z.string().email('Некорректный email').optional().or(z.literal('')),
  phone: z.string().optional(),
  status: z.enum(['ACTIVE', 'ON_LEAVE', 'TERMINATED']).optional().default('ACTIVE'),
});

export type EmployeeExcelData = z.infer<typeof EmployeeExcelSchema>;

// ================== JOURNAL ENTRY SCHEMA ==================
export const JournalEntryExcelSchema = z.object({
  date: z.union([z.string(), z.date()]),
  debitAccount: z.string().min(1, 'Счет дебета обязателен'),
  creditAccount: z.string().min(1, 'Счет кредита обязателен'),
  amount: z.number().positive('Сумма должна быть положительной'),
  description: z.string().min(1, 'Описание обязательно'),
  reference: z.string().optional(),
  documentRef: z.string().optional(),
});

export type JournalEntryExcelData = z.infer<typeof JournalEntryExcelSchema>;

// ================== INVENTORY ITEM SCHEMA ==================
export const InventoryItemExcelSchema = z.object({
  sku: z.string().min(1, 'Код товара обязателен'),
  name: z.string().min(1, 'Наименование обязательно'),
  unit: z.string().min(1, 'Единица измерения обязательна'),
  quantity: z.number().min(0, 'Количество не может быть отрицательным').optional().default(0),
  averageCost: z.number().min(0, 'Себестоимость не может быть отрицательной'),
  salesPrice: z.number().min(0, 'Цена продажи не может быть отрицательной').optional(),
  category: z.string().optional(),
  warehouse: z.string().optional(),
});

export type InventoryItemExcelData = z.infer<typeof InventoryItemExcelSchema>;

// ================== ASSET SCHEMA ==================
export const AssetExcelSchema = z.object({
  name: z.string().min(1, 'Наименование обязательно'),
  serialNumber: z.string().optional(),
  purchaseDate: z.union([z.string(), z.date()]),
  cost: z.number().positive('Стоимость должна быть положительной'),
  usefulLifeMonths: z.number().int().positive('Срок службы должен быть положительным целым числом'),
  category: z.string().optional(),
  location: z.string().optional(),
  status: z.enum(['IN_USE', 'DISPOSED', 'SOLD']).optional().default('IN_USE'),
});

export type AssetExcelData = z.infer<typeof AssetExcelSchema>;

// ================== CHART OF ACCOUNTS SCHEMA ==================
export const AccountExcelSchema = z.object({
  code: z.string().min(1, 'Код счета обязателен'),
  name: z.string().min(1, 'Наименование счета обязательно'),
  type: z.enum(['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE']),
  balance: z.number().optional().default(0),
  currency: z.string().optional().default('TMT'),
  description: z.string().optional(),
});

export type AccountExcelData = z.infer<typeof AccountExcelSchema>;

// ================== CONTACT SCHEMA ==================
export const ContactExcelSchema = z.object({
  name: z.string().min(1, 'Наименование обязательно'),
  type: z.enum(['CUSTOMER', 'SUPPLIER', 'BOTH']).optional().default('CUSTOMER'),
  taxId: z.string().optional(),
  email: z.string().email('Некорректный email').optional().or(z.literal('')),
  phone: z.string().optional(),
  address: z.string().optional(),
  contactPerson: z.string().optional(),
});

export type ContactExcelData = z.infer<typeof ContactExcelSchema>;

// ================== COMMON HELPERS ==================

/**
 * Парсинг даты из различных Excel форматов
 */
export function parseExcelDate(value: any): Date {
  if (value instanceof Date) {
    return value;
  }
  
  if (typeof value === 'string') {
    // Формат DD.MM.YYYY или DD/MM/YYYY
    const parts = value.split(/[./]/);
    if (parts.length === 3) {
      const day = parseInt(parts[0]);
      const month = parseInt(parts[1]) - 1;
      const year = parseInt(parts[2]);
      return new Date(year, month, day);
    }
    
    // ISO формат
    const isoDate = new Date(value);
    if (!isNaN(isoDate.getTime())) {
      return isoDate;
    }
  }
  
  // Excel serial number (дни с 1900-01-01)
  if (typeof value === 'number') {
    const excelEpoch = new Date(1900, 0, 1);
    const days = value - 2; // Excel считает 1900 високосным (ошибка)
    return new Date(excelEpoch.getTime() + days * 24 * 60 * 60 * 1000);
  }

  throw new Error(`Некорректный формат даты: ${value}`);
}

/**
 * Валидация и преобразование данных
 */
export function validateAndTransform<T>(
  schema: z.ZodSchema<T>,
  data: any
): { success: true; data: T } | { success: false; errors: z.ZodError } {
  const result = schema.safeParse(data);
  
  if (result.success) {
    return { success: true, data: result.data };
  } else {
    return { success: false, errors: result.error };
  }
}
