import type {
  EmployeeExcelData,
  JournalEntryExcelData,
  InventoryItemExcelData,
  AssetExcelData,
  AccountExcelData,
  ContactExcelData,
} from '../schemas/excelSchemas';

// ================== TYPES ==================

export interface ExcelValidationError {
  row: number;
  field: string;
  message: string;
  value: any;
}

export interface ExcelImportResult<T> {
  success: boolean;
  data: T[];
  errors: ExcelValidationError[];
  totalRows: number;
  validRows: number;
  invalidRows: number;
}

export type ImportType = 'employees' | 'journal' | 'inventory' | 'assets' | 'accounts' | 'contacts';

type ImportSchema = {
  safeParse: (data: unknown) =>
    | { success: true; data: unknown }
    | {
        success: false;
        error: {
          issues: Array<{ path: Array<string | number>; message: string }>;
        };
      };
};

type ExcelJSModule = typeof import('exceljs');

let excelJsModulePromise: Promise<ExcelJSModule> | null = null;

// exceljs is CommonJS: the bundler hands it over as the default export, while its
// typings describe the namespace itself. Accept either shape.
async function loadExcelJS(): Promise<ExcelJSModule> {
  if (!excelJsModulePromise) {
    excelJsModulePromise = import('exceljs').then(
      mod => (mod as ExcelJSModule & { default?: ExcelJSModule }).default ?? mod
    );
  }
  return excelJsModulePromise;
}

// ================== SCHEMA MAPPING ==================

async function loadSchemaMap(): Promise<Record<ImportType, ImportSchema>> {
  const schemas = await import('../schemas/excelSchemas');

  return {
    employees: schemas.EmployeeExcelSchema as ImportSchema,
    journal: schemas.JournalEntryExcelSchema as ImportSchema,
    inventory: schemas.InventoryItemExcelSchema as ImportSchema,
    assets: schemas.AssetExcelSchema as ImportSchema,
    accounts: schemas.AccountExcelSchema as ImportSchema,
    contacts: schemas.ContactExcelSchema as ImportSchema,
  };
}

// ================== EXCEL EXPORT ==================

export const exportToExcel = async (
  data: any[], 
  fileName: string, 
  sheetName: string = 'Sheet1',
  options?: {
    headerStyle?: boolean;
    autoFilter?: boolean;
    freezeHeader?: boolean;
  }
) => {
  const ExcelJS = await loadExcelJS();
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet(sheetName);

  if (data.length === 0) {
    throw new Error('No data to export');
  }

  // Define columns from first row
  const columns = Object.keys(data[0]).map(key => ({
    header: key,
    key: key,
    width: 20,
  }));

  worksheet.columns = columns;

  // Add rows
  worksheet.addRows(data);

  // Apply header styling
  if (options?.headerStyle !== false) {
    const headerRow = worksheet.getRow(1);
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1E88E5' }, // SALDO Primary color
    };
    headerRow.alignment = { vertical: 'middle', horizontal: 'center' };
    headerRow.height = 25;
  }

  // Apply auto-filter
  if (options?.autoFilter !== false) {
    worksheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: data.length + 1, column: columns.length },
    };
  }

  // Freeze header row
  if (options?.freezeHeader !== false) {
    worksheet.views = [{ state: 'frozen', ySplit: 1 }];
  }

  // Add borders to all cells
  worksheet.eachRow((row, rowNumber) => {
    row.eachCell((cell) => {
      cell.border = {
        top: { style: 'thin' },
        left: { style: 'thin' },
        bottom: { style: 'thin' },
        right: { style: 'thin' },
      };
    });
  });

  // Auto-fit columns
  worksheet.columns.forEach(column => {
    let maxLength = 0;
    column.eachCell!({ includeEmpty: true }, (cell) => {
      const cellLength = cell.value ? cell.value.toString().length : 10;
      if (cellLength > maxLength) {
        maxLength = cellLength;
      }
    });
    column.width = Math.min(Math.max(maxLength + 2, 10), 50);
  });

  // Generate buffer and download
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], { 
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' 
  });
  
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `${fileName}.xlsx`;
  link.click();
  
  URL.revokeObjectURL(link.href);
};

// ================== TEMPLATE GENERATION ==================

export const generateTemplate = (type: ImportType) => {
  let data: any[] = [];
  let fileName = '';

  switch (type) {
    case 'inventory':
      fileName = 'Inventory_Template';
      data = [
        { 
          sku: 'ITEM-001', 
          name: 'Пример товара', 
          unit: 'шт', 
          quantity: 10, 
          averageCost: 100, 
          salesPrice: 150,
          category: 'Общие',
          warehouse: 'Основной склад',
        }
      ];
      break;

    case 'assets':
      fileName = 'Assets_Template';
      data = [
        { 
          name: 'Офисный ноутбук', 
          serialNumber: 'SN-12345', 
          purchaseDate: '01.01.2023', 
          cost: 5000, 
          usefulLifeMonths: 60,
          category: 'Компьютерная техника',
          location: 'Офис',
          status: 'IN_USE',
        }
      ];
      break;

    case 'employees':
      fileName = 'Employees_Template';
      data = [
        {
          employeeNumber: 'EMP-001',
          fullName: 'Иванов Иван Иванович',
          position: 'Бухгалтер',
          department: 'Финансовый отдел',
          salary: 15000,
          joinedDate: '01.01.2023',
          email: 'ivanov@example.com',
          phone: '+99312345678',
          status: 'ACTIVE',
        }
      ];
      break;

    case 'journal':
      fileName = 'Journal_Template';
      data = [
        {
          date: '01.01.2024',
          debitAccount: '50',
          creditAccount: '51',
          amount: 10000,
          description: 'Снятие наличных с расчетного счета',
          reference: 'ПКО-001',
          documentRef: '',
        }
      ];
      break;

    case 'accounts':
      fileName = 'Accounts_Template';
      data = [
        {
          code: '50',
          name: 'Касса',
          type: 'ASSET',
          balance: 0,
          currency: 'TMT',
          description: 'Касса организации',
        }
      ];
      break;

    case 'contacts':
      fileName = 'Contacts_Template';
      data = [
        {
          name: 'ООО "Пример"',
          type: 'CUSTOMER',
          taxId: '1234567890',
          email: 'info@example.com',
          phone: '+99312345678',
          address: 'г. Ашхабад, ул. Примерная, 1',
          contactPerson: 'Петров П.П.',
        }
      ];
      break;
  }

  exportToExcel(data, fileName, 'Template');
};

// ================== EXCEL READING ==================

export const readExcelFile = async (file: File): Promise<any[]> => {
  const ExcelJS = await loadExcelJS();
  const arrayBuffer = await file.arrayBuffer();
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(arrayBuffer);

  const worksheet = workbook.worksheets[0];
  if (!worksheet) {
    throw new Error('Excel file is empty');
  }

  const rows: any[] = [];
  const headers: string[] = [];

  // Read header row
  const headerRow = worksheet.getRow(1);
  headerRow.eachCell((cell, colNumber) => {
    headers[colNumber - 1] = cell.value?.toString() || `Column${colNumber}`;
  });

  // Read data rows
  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return; // Skip header

    const rowData: any = {};
    row.eachCell((cell, colNumber) => {
      const header = headers[colNumber - 1];
      let value = cell.value;

      // Handle rich text
      if (value && typeof value === 'object' && 'richText' in value) {
        value = value.richText.map((rt: any) => rt.text).join('');
      }

      // Handle dates
      if (cell.type === (ExcelJS as any).ValueType?.Date && value instanceof Date) {
        rowData[header] = value;
      } else {
        rowData[header] = value;
      }
    });

    // Only add non-empty rows
    if (Object.keys(rowData).length > 0) {
      rows.push(rowData);
    }
  });

  return rows;
};

// ================== VALIDATED IMPORT ==================

/**
 * Импорт и валидация данных из Excel с подробными ошибками
 */
export async function importExcelWithValidation<T>(
  file: File,
  type: ImportType
): Promise<ExcelImportResult<T>> {
  try {
    const rawData = await readExcelFile(file);
    const schemaMap = await loadSchemaMap();
    const schema = schemaMap[type];

    if (!schema) {
      throw new Error(`Неизвестный тип импорта: ${type}`);
    }

    const validData: T[] = [];
    const errors: ExcelValidationError[] = [];

    rawData.forEach((row, index) => {
      const rowNumber = index + 2; // +2 because row 1 is header and Excel is 1-indexed

      // Pre-process dates
      const processedRow = preprocessRow(row, type);

      // Validate with Zod
      const result = schema.safeParse(processedRow);

      if (result.success === true) {
        validData.push(result.data as T);
      } else {
        // Extract detailed errors
        result.error.issues.forEach(issue => {
          errors.push({
            row: rowNumber,
            field: issue.path.join('.') || 'unknown',
            message: issue.message,
            value: issue.path.length > 0 
              ? getNestedValue(processedRow, issue.path as Array<string | number>) 
              : processedRow,
          });
        });
      }
    });

    return {
      success: errors.length === 0,
      data: validData,
      errors,
      totalRows: rawData.length,
      validRows: validData.length,
      invalidRows: rawData.length - validData.length,
    };

  } catch (error) {
    return {
      success: false,
      data: [],
      errors: [{
        row: 0,
        field: 'file',
        message: error instanceof Error ? error.message : 'Ошибка чтения файла',
        value: null,
      }],
      totalRows: 0,
      validRows: 0,
      invalidRows: 0,
    };
  }
}

// ================== HELPERS ==================

/**
 * Pre-process row data (e.g., convert dates, normalize types)
 */
function preprocessRow(row: any, type: ImportType): any {
  const processed = { ...row };

  // Date fields by type
  const dateFields: Record<ImportType, string[]> = {
    employees: ['joinedDate', 'terminationDate'],
    journal: ['date'],
    inventory: [],
    assets: ['purchaseDate'],
    accounts: [],
    contacts: [],
  };

  const fields = dateFields[type] || [];
  fields.forEach(field => {
    if (processed[field]) {
      try {
        processed[field] = parseExcelDate(processed[field]);
      } catch (err) {
        // Leave as is, Zod will catch the error
      }
    }
  });

  // Convert numeric strings to numbers
  Object.keys(processed).forEach(key => {
    const value = processed[key];
    if (typeof value === 'string' && value.trim() !== '') {
      const num = Number(value);
      if (!isNaN(num)) {
        processed[key] = num;
      }
    }
  });

  return processed;
}

function parseExcelDate(value: any): Date {
  if (value instanceof Date) {
    return value;
  }

  if (typeof value === 'string') {
    const parts = value.split(/[./]/);
    if (parts.length === 3) {
      const day = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
      const year = parseInt(parts[2], 10);
      return new Date(year, month, day);
    }

    const isoDate = new Date(value);
    if (!isNaN(isoDate.getTime())) {
      return isoDate;
    }
  }

  if (typeof value === 'number') {
    const excelEpoch = new Date(1900, 0, 1);
    const days = value - 2;
    return new Date(excelEpoch.getTime() + days * 24 * 60 * 60 * 1000);
  }

  throw new Error(`Некорректный формат даты: ${value}`);
}

/**
 * Get nested value from object by path
 */
function getNestedValue(obj: any, path: Array<string | number>): any {
  return path.reduce((current, key) => current?.[key], obj);
}

/**
 * Format validation errors for display
 */
export function formatValidationErrors(errors: ExcelValidationError[]): string {
  if (errors.length === 0) return '';

  const grouped = errors.reduce((acc, error) => {
    if (!acc[error.row]) acc[error.row] = [];
    acc[error.row].push(error);
    return acc;
  }, {} as Record<number, ExcelValidationError[]>);

  let message = `Найдено ошибок: ${errors.length}\n\n`;

  Object.entries(grouped).forEach(([row, rowErrors]) => {
    message += `Строка ${row}:\n`;
    rowErrors.forEach(err => {
      message += `  • ${err.field}: ${err.message}`;
      if (err.value !== null && err.value !== undefined) {
        message += ` (значение: "${err.value}")`;
      }
      message += '\n';
    });
    message += '\n';
  });

  return message;
}