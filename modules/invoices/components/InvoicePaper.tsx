import React from 'react';
import { Invoice, SystemSettings } from '../../../types';
import { formatCurrency } from '../../../utils/formatters';

interface InvoicePaperProps {
  invoice: Invoice;
  settings: SystemSettings;
}

export const InvoicePaper: React.FC<InvoicePaperProps> = ({ invoice, settings }) => {
  return (
    <div className="bg-white text-black p-8 max-w-[210mm] mx-auto min-h-[297mm] relative text-sm" id="invoice-print-area">
      {/* Header */}
      <div className="flex justify-between items-start mb-8 border-b-2 border-gray-800 pb-4">
        <div>
          <h1 className="text-3xl font-bold uppercase tracking-wider mb-1">СЧЕТ НА ОПЛАТУ</h1>
          <div className="text-gray-600">#{invoice.number}</div>
        </div>
        <div className="text-right">
          <h2 className="font-bold text-lg">{settings.companyName || 'Название Компании'}</h2>
          <p className="text-gray-500 text-xs">ИНН: {settings.taxId || '---'}</p>
          <p className="text-gray-500 text-xs">Дата: {new Date(invoice.date).toLocaleDateString()}</p>
        </div>
      </div>

      {/* Bill To */}
      <div className="mb-8">
        <div className="text-xs text-gray-500 uppercase font-bold mb-1">Плательщик:</div>
        <div className="text-lg font-medium">{invoice.customerName}</div>
        <div className="text-gray-600 mt-1">
          Срок оплаты до: {new Date(invoice.dueDate).toLocaleDateString()}
        </div>
      </div>

      {/* Items Table */}
      <table className="w-full mb-8 border-collapse">
        <thead>
          <tr className="bg-gray-100 border-b border-gray-300">
            <th className="py-2 px-4 text-left font-bold text-xs uppercase">№</th>
            <th className="py-2 px-4 text-left font-bold text-xs uppercase">Наименование товара / услуги</th>
            <th className="py-2 px-4 text-right font-bold text-xs uppercase">Кол-во</th>
            <th className="py-2 px-4 text-right font-bold text-xs uppercase">Цена</th>
            <th className="py-2 px-4 text-right font-bold text-xs uppercase">Сумма</th>
          </tr>
        </thead>
        <tbody>
          {invoice.items.map((item, index) => (
            <tr key={item.id} className="border-b border-gray-200">
              <td className="py-3 px-4 text-gray-500 w-10">{index + 1}</td>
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
          <div className="flex justify-between py-2 border-b border-gray-200">
            <span className="font-medium">Итого без налогов:</span>
            <span>{formatCurrency(invoice.subtotal)}</span>
          </div>
          {invoice.taxAmount > 0 && (
            <div className="flex justify-between py-2 border-b border-gray-200">
              <span className="font-medium">Налог ({invoice.taxRate || 0}%):</span>
              <span>{formatCurrency(invoice.taxAmount)}</span>
            </div>
          )}
          <div className="flex justify-between py-2 text-xl font-bold mt-2">
            <span>ВСЕГО К ОПЛАТЕ:</span>
            <span>{formatCurrency(invoice.total)}</span>
          </div>
        </div>
      </div>

      {/* Signatures */}
      <div className="grid grid-cols-2 gap-12 mt-auto pt-12">
        <div>
          <div className="border-t border-gray-400 w-full pt-2 text-xs text-center uppercase tracking-wider">
            Руководитель (Подпись)
          </div>
        </div>
        <div>
          <div className="border-t border-gray-400 w-full pt-2 text-xs text-center uppercase tracking-wider">
            Бухгалтер (Подпись)
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="absolute bottom-0 left-0 w-full text-center text-xs text-gray-400 pb-8 print:block hidden">
        Сгенерировано в системе GAS • {new Date().toLocaleString()}
      </div>
    </div>
  );
};