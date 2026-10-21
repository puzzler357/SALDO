import { Account, Transaction, InventoryItem, Invoice } from '../types';
import { formatCurrency, formatDate } from './formatters';
import { todayISO } from './dates';

// Export template configuration
export interface ExportTemplate {
  id: string;
  name: string;
  type: 'excel' | 'pdf' | 'csv' | 'json';
  module: 'accounting' | 'inventory' | 'invoices' | 'reports';
  columns: ExportColumn[];
  filters?: ExportFilter[];
  formatting?: ExportFormatting;
  schedule?: ExportSchedule;
}

export interface ExportColumn {
  key: string;
  header: string;
  width?: number;
  format?: 'currency' | 'date' | 'number' | 'text' | 'percentage';
  formula?: string;
}

export interface ExportFilter {
  field: string;
  operator: 'equals' | 'contains' | 'greater' | 'less' | 'between';
  value: any;
}

export interface ExportFormatting {
  fontSize?: number;
  fontFamily?: string;
  headerColor?: string;
  rowColors?: string[];
  borders?: boolean;
}

export interface ExportSchedule {
  frequency: 'daily' | 'weekly' | 'monthly';
  time: string;
  email?: string;
}

// Template storage
const TEMPLATE_STORAGE_KEY = 'export_templates';

export class TemplateManager {
  static getTemplates(): ExportTemplate[] {
    const stored = localStorage.getItem(TEMPLATE_STORAGE_KEY);
    return stored ? JSON.parse(stored) : this.getDefaultTemplates();
  }

  static saveTemplate(template: ExportTemplate): void {
    const templates = this.getTemplates();
    const existing = templates.findIndex((t) => t.id === template.id);
    
    if (existing >= 0) {
      templates[existing] = template;
    } else {
      templates.push(template);
    }
    
    localStorage.setItem(TEMPLATE_STORAGE_KEY, JSON.stringify(templates));
  }

  static deleteTemplate(id: string): void {
    const templates = this.getTemplates().filter((t) => t.id !== id);
    localStorage.setItem(TEMPLATE_STORAGE_KEY, JSON.stringify(templates));
  }

  static getDefaultTemplates(): ExportTemplate[] {
    return [
      {
        id: 'balance-sheet',
        name: 'Balance Sheet',
        type: 'excel',
        module: 'reports',
        columns: [
          { key: 'account', header: 'Account', width: 200 },
          { key: 'debit', header: 'Debit', width: 120, format: 'currency' },
          { key: 'credit', header: 'Credit', width: 120, format: 'currency' },
          { key: 'balance', header: 'Balance', width: 120, format: 'currency' },
        ],
      },
      {
        id: 'inventory-report',
        name: 'Inventory Report',
        type: 'excel',
        module: 'inventory',
        columns: [
          { key: 'sku', header: 'SKU', width: 100 },
          { key: 'name', header: 'Name', width: 200 },
          { key: 'quantity', header: 'Qty', width: 80, format: 'number' },
          { key: 'cost', header: 'Cost', width: 100, format: 'currency' },
          { key: 'value', header: 'Total Value', width: 120, format: 'currency', formula: 'C{row}*D{row}' },
        ],
      },
      {
        id: 'sales-report',
        name: 'Sales Report',
        type: 'excel',
        module: 'invoices',
        columns: [
          { key: 'date', header: 'Date', width: 100, format: 'date' },
          { key: 'invoice', header: 'Invoice #', width: 120 },
          { key: 'customer', header: 'Customer', width: 180 },
          { key: 'amount', header: 'Amount', width: 120, format: 'currency' },
          { key: 'status', header: 'Status', width: 100 },
        ],
      },
    ];
  }
}

// PDF Export using Print API
export function exportToPDF(
  title: string,
  content: HTMLElement,
  filename: string = 'export.pdf'
): void {
  // Create a print-friendly version
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('Please allow popups to export PDF');
    return;
  }

  const styles = `
    <style>
      @media print {
        @page { margin: 1cm; }
        body { font-family: Arial, sans-serif; font-size: 10pt; }
        h1 { font-size: 18pt; margin-bottom: 20px; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
        th, td { border: 1px solid #333; padding: 8px; text-align: left; }
        th { background-color: #f0f0f0; font-weight: bold; }
        .no-print { display: none; }
        .page-break { page-break-after: always; }
      }
    </style>
  `;

  printWindow.document.write(`
    <!DOCTYPE html>
    <html>
      <head>
        <title>${title}</title>
        ${styles}
      </head>
      <body>
        <h1>${title}</h1>
        ${content.innerHTML}
        <script>
          window.onload = function() {
            window.print();
            setTimeout(() => window.close(), 500);
          };
        </script>
      </body>
    </html>
  `);
  
  printWindow.document.close();
}

// Enhanced Excel Export with Templates
export async function exportToExcelWithTemplate(
  template: ExportTemplate,
  data: any[],
  filename?: string
): Promise<void> {
  const { utils, write } = await import('xlsx');
  const ws_data: any[][] = [];

  // Add headers
  const headers = template.columns.map((col) => col.header);
  ws_data.push(headers);

  // Add data rows
  data.forEach((item, index) => {
    const row = template.columns.map((col) => {
      let value = item[col.key];

      // Apply formatting
      if (col.format === 'currency' && typeof value === 'number') {
        return value;
      } else if (col.format === 'date' && value) {
        return new Date(value);
      } else if (col.formula) {
        // Replace {row} placeholder with actual row number (1-indexed, +1 for header)
        return { f: col.formula.replace(/\{row\}/g, String(index + 2)) };
      }

      return value ?? '';
    });
    ws_data.push(row);
  });

  // Create workbook
  const wb = utils.book_new();
  const ws = utils.aoa_to_sheet(ws_data);

  // Set column widths
  ws['!cols'] = template.columns.map((col) => ({ wch: (col.width || 100) / 10 }));

  // Add worksheet to workbook
  utils.book_append_sheet(wb, ws, template.name);

  // Generate filename
  const fname = filename || `${template.name}_${todayISO()}.xlsx`;

  // Write file
  const wbout = write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([wbout], { type: 'application/octet-stream' });
  
  // Download
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fname;
  a.click();
  URL.revokeObjectURL(url);
}

// Export Accounts to Excel
export function exportAccountsToExcel(accounts: Account[]): void {
  const template: ExportTemplate = {
    id: 'accounts',
    name: 'Chart of Accounts',
    type: 'excel',
    module: 'accounting',
    columns: [
      { key: 'code', header: 'Code', width: 100 },
      { key: 'name', header: 'Name', width: 250 },
      { key: 'type', header: 'Type', width: 120 },
      { key: 'balance', header: 'Balance', width: 150, format: 'currency' },
      { key: 'currency', header: 'Currency', width: 80 },
    ],
  };

  exportToExcelWithTemplate(template, accounts);
}

// Export Transactions to Excel
export function exportTransactionsToExcel(
  transactions: Transaction[],
  accounts: Account[]
): void {
  const data = transactions.map((tx) => {
    const debitAcc = accounts.find((a) => a.id === tx.debitAccountId);
    const creditAcc = accounts.find((a) => a.id === tx.creditAccountId);

    return {
      date: tx.date,
      reference: tx.reference || '-',
      description: tx.description,
      debitAccount: debitAcc?.name || tx.debitAccountId,
      creditAccount: creditAcc?.name || tx.creditAccountId,
      amount: tx.amount,
      status: tx.isReconciled ? 'RECONCILED' : 'ACTIVE',
    };
  });

  const template: ExportTemplate = {
    id: 'transactions',
    name: 'General Ledger',
    type: 'excel',
    module: 'accounting',
    columns: [
      { key: 'date', header: 'Date', width: 110, format: 'date' },
      { key: 'reference', header: 'Reference', width: 120 },
      { key: 'description', header: 'Description', width: 250 },
      { key: 'debitAccount', header: 'Debit Account', width: 180 },
      { key: 'creditAccount', header: 'Credit Account', width: 180 },
      { key: 'amount', header: 'Amount', width: 130, format: 'currency' },
      { key: 'status', header: 'Status', width: 100 },
    ],
  };

  exportToExcelWithTemplate(template, data);
}

// Export Inventory to Excel
export function exportInventoryToExcel(items: InventoryItem[]): void {
  const data = items.map((item) => ({
    sku: item.sku,
    name: item.name,
    category: item.category || '-',
    quantity: item.quantity,
    unit: item.unit,
    cost: item.averageCost,
    price: item.salesPrice,
    value: item.quantity * item.averageCost,
  }));

  const template: ExportTemplate = {
    id: 'inventory',
    name: 'Inventory List',
    type: 'excel',
    module: 'inventory',
    columns: [
      { key: 'sku', header: 'SKU', width: 120 },
      { key: 'name', header: 'Name', width: 250 },
      { key: 'category', header: 'Category', width: 150 },
      { key: 'quantity', header: 'Quantity', width: 100, format: 'number' },
      { key: 'unit', header: 'Unit', width: 80 },
      { key: 'cost', header: 'Avg Cost', width: 120, format: 'currency' },
      { key: 'price', header: 'Sales Price', width: 120, format: 'currency' },
      { key: 'value', header: 'Total Value', width: 140, format: 'currency' },
    ],
  };

  exportToExcelWithTemplate(template, data);
}

// Export to CSV
export function exportToCSV(data: any[], columns: ExportColumn[], filename: string): void {
  const headers = columns.map((col) => col.header);
  const rows = data.map((item) =>
    columns.map((col) => {
      let value = item[col.key];
      
      // Format value
      if (col.format === 'currency' && typeof value === 'number') {
        value = formatCurrency(value);
      } else if (col.format === 'date' && value) {
        value = formatDate(new Date(value));
      }
      
      // Escape commas and quotes
      value = String(value ?? '').replace(/"/g, '""');
      return value.includes(',') ? `"${value}"` : value;
    })
  );

  const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// Export to JSON
export function exportToJSON(data: any[], filename: string): void {
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// Print Balance Sheet
export function printBalanceSheet(accounts: Account[], companyName: string): void {
  const assets = accounts.filter((a) => a.type === 'ASSET');
  const liabilities = accounts.filter((a) => a.type === 'LIABILITY');
  const equity = accounts.filter((a) => a.type === 'EQUITY');

  const totalAssets = assets.reduce((sum, a) => sum + a.balance, 0);
  const totalLiabilities = liabilities.reduce((sum, a) => sum + a.balance, 0);
  const totalEquity = equity.reduce((sum, a) => sum + a.balance, 0);

  const html = `
    <div style="font-family: Arial, sans-serif; padding: 20px;">
      <h1 style="text-align: center;">${companyName}</h1>
      <h2 style="text-align: center;">Balance Sheet</h2>
      <p style="text-align: center;">As of ${formatDate(new Date())}</p>

      <table style="width: 100%; margin-top: 30px; border-collapse: collapse;">
        <thead>
          <tr>
            <th style="border-bottom: 2px solid #000; padding: 10px; text-align: left;">Assets</th>
            <th style="border-bottom: 2px solid #000; padding: 10px; text-align: right;">Amount</th>
          </tr>
        </thead>
        <tbody>
          ${assets.map((a) => `
            <tr>
              <td style="padding: 5px 10px;">${a.name}</td>
              <td style="padding: 5px 10px; text-align: right;">${formatCurrency(a.balance)}</td>
            </tr>
          `).join('')}
          <tr style="border-top: 1px solid #000; font-weight: bold;">
            <td style="padding: 10px;">Total Assets</td>
            <td style="padding: 10px; text-align: right;">${formatCurrency(totalAssets)}</td>
          </tr>
        </tbody>
      </table>

      <table style="width: 100%; margin-top: 30px; border-collapse: collapse;">
        <thead>
          <tr>
            <th style="border-bottom: 2px solid #000; padding: 10px; text-align: left;">Liabilities & Equity</th>
            <th style="border-bottom: 2px solid #000; padding: 10px; text-align: right;">Amount</th>
          </tr>
        </thead>
        <tbody>
          ${liabilities.map((a) => `
            <tr>
              <td style="padding: 5px 10px;">${a.name}</td>
              <td style="padding: 5px 10px; text-align: right;">${formatCurrency(a.balance)}</td>
            </tr>
          `).join('')}
          <tr style="border-top: 1px solid #ccc; font-weight: bold;">
            <td style="padding: 10px;">Total Liabilities</td>
            <td style="padding: 10px; text-align: right;">${formatCurrency(totalLiabilities)}</td>
          </tr>
          <tr style="height: 20px;"></tr>
          ${equity.map((a) => `
            <tr>
              <td style="padding: 5px 10px;">${a.name}</td>
              <td style="padding: 5px 10px; text-align: right;">${formatCurrency(a.balance)}</td>
            </tr>
          `).join('')}
          <tr style="border-top: 1px solid #ccc; font-weight: bold;">
            <td style="padding: 10px;">Total Equity</td>
            <td style="padding: 10px; text-align: right;">${formatCurrency(totalEquity)}</td>
          </tr>
          <tr style="border-top: 2px solid #000; font-weight: bold;">
            <td style="padding: 10px;">Total Liabilities & Equity</td>
            <td style="padding: 10px; text-align: right;">${formatCurrency(totalLiabilities + totalEquity)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  `;

  const container = document.createElement('div');
  container.innerHTML = html;
  exportToPDF('Balance Sheet', container, 'balance-sheet.pdf');
}
