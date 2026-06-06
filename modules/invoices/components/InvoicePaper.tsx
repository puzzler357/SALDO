import React from 'react';
import { Invoice, SystemSettings } from '../../../types';
import { formatCurrency } from '../../../utils/formatters';

interface InvoicePaperProps {
  invoice: Invoice;
  settings: SystemSettings;
}

export const InvoicePaper: React.FC<InvoicePaperProps> = ({ invoice, settings }) => {
  const issueDate = new Date(invoice.date).toLocaleDateString();
  const dueDate = new Date(invoice.dueDate).toLocaleDateString();

  return (
    <div className="relative mx-auto min-h-[297mm] max-w-[210mm] bg-white p-8 text-sm text-black" id="invoice-print-area">
      {/* Header */}
      <div className="mb-8 flex items-start justify-between border-b-2 border-black/80 pb-4">
        <div>
          <h1 className="mb-1 text-3xl font-bold uppercase tracking-wider">СЧЕТ НА ОПЛАТУ</h1>
          <div className="text-black/65">#{invoice.number}</div>
        </div>
        <div className="text-right">
          <h2 className="font-bold text-lg">{settings.companyName || 'Название Компании'}</h2>
          <p className="text-xs text-black/55">ИНН: {settings.taxId || '---'}</p>
          <p className="text-xs text-black/55">Дата: {issueDate}</p>
        </div>
      </div>

      {/* Bill To */}
      <div className="mb-8">
        <div className="mb-1 text-xs font-bold uppercase text-black/55">Плательщик:</div>
        <div className="text-lg font-medium">{invoice.customerName}</div>
        <div className="mt-1 text-black/65">
          Срок оплаты до: {dueDate}
        </div>
      </div>

      {/* Items Table */}
      <table className="w-full mb-8 border-collapse">
        <thead>
          <tr className="border-b border-black/20 bg-black/5">
            <th className="py-2 px-4 text-left font-bold text-xs uppercase">№</th>
            <th className="py-2 px-4 text-left font-bold text-xs uppercase">Наименование товара / услуги</th>
            <th className="py-2 px-4 text-right font-bold text-xs uppercase">Кол-во</th>
            <th className="py-2 px-4 text-right font-bold text-xs uppercase">Цена</th>
            <th className="py-2 px-4 text-right font-bold text-xs uppercase">Сумма</th>
          </tr>
        </thead>
        <tbody>
          {invoice.items.map((item, index) => (
            <tr key={item.id} className="border-b border-black/10">
              <td className="w-10 py-3 px-4 text-black/55">{index + 1}</td>
              <td className="py-3 px-4">{item.description}</td>
              <td className="py-3 px-4 text-right">{item.quantity}</td>
              <td className="py-3 px-4 text-right">{formatCurrency(item.unitPrice)}</td>
              <td className="py-3 px-4 text-right font-medium">{formatCurrency(item.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* Totals */}
      <div className="flex justify-end mb-12">
        <div className="w-1/2">
          <div className="flex justify-between border-b border-black/15 py-2">
            <span className="font-medium">Итого без налогов:</span>
            <span>{formatCurrency(invoice.subtotal)}</span>
          </div>
          {invoice.taxAmount > 0 && (
            <div className="flex justify-between border-b border-black/15 py-2">
              <span className="font-medium">Налог ({invoice.taxRate || 0}%):</span>
              <span>{formatCurrency(invoice.taxAmount)}</span>
            </div>
          )}
          <div className="mt-2 flex justify-between border-t border-black pt-2 text-xl font-bold">
            <span>ВСЕГО К ОПЛАТЕ:</span>
            <span>{formatCurrency(invoice.total)}</span>
          </div>
        </div>
      </div>

      {/* Signatures */}
      <div className="grid grid-cols-2 gap-12 mt-auto pt-12">
        <div>
          <div className="w-full border-t border-black/50 pt-2 text-center text-xs uppercase tracking-wider">
            Руководитель (Подпись)
          </div>
        </div>
        <div>
          <div className="w-full border-t border-black/50 pt-2 text-center text-xs uppercase tracking-wider">
            Бухгалтер (Подпись)
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="absolute bottom-0 left-0 hidden w-full pb-8 text-center text-xs text-black/40 print:block">
        Сгенерировано в системе GAS • {new Date().toLocaleString()}
      </div>
    </div>
  );
};