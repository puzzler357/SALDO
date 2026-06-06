import React from 'react';
import { Bill, SystemSettings } from '../../../types';
import { formatCurrency } from '../../../utils/formatters';

interface BillPaperProps {
  bill: Bill;
  settings: SystemSettings;
}

export const BillPaper: React.FC<BillPaperProps> = ({ bill, settings }) => {
  const subtotal = bill.subtotal || bill.items.reduce((sum, i) => sum + i.total, 0);
  const tax = bill.taxAmount || 0;

  return (
    <div className="bg-white text-black p-8 max-w-[210mm] mx-auto min-h-[297mm] relative text-sm" id="bill-print-area">
      {/* Header */}
      <div className="flex justify-between items-start mb-8 border-b-2 border-black/80 pb-4">
        <div>
          <h1 className="text-3xl font-bold uppercase tracking-wider mb-1">СЧЕТ ПОСТАВЩИКА</h1>
          <div className="text-black/70">Вх. № {bill.number}</div>
        </div>
        <div className="text-right">
          <h2 className="font-bold text-lg">{settings.companyName || 'Наша Компания'}</h2>
          <p className="text-black/60 text-xs">Дата: {new Date(bill.date).toLocaleDateString()}</p>
          <p className="text-black/60 text-xs">Срок оплаты: {new Date(bill.dueDate).toLocaleDateString()}</p>
        </div>
      </div>

      {/* Supplier Info */}
      <div className="mb-8 p-4 border border-black/20 rounded-lg bg-black/[0.03]">
        <div className="text-xs text-black/60 uppercase font-bold mb-1">Поставщик:</div>
        <div className="text-lg font-medium">{bill.supplierName}</div>
      </div>

      {/* Items Table */}
      <table className="w-full mb-8 border-collapse">
        <thead>
          <tr className="bg-black/[0.06] border-b border-black/20">
            <th className="py-2 px-4 text-left font-bold text-xs uppercase">№</th>
            <th className="py-2 px-4 text-left font-bold text-xs uppercase">Тип</th>
            <th className="py-2 px-4 text-left font-bold text-xs uppercase">Описание</th>
            <th className="py-2 px-4 text-right font-bold text-xs uppercase">Кол-во</th>
            <th className="py-2 px-4 text-right font-bold text-xs uppercase">Цена</th>
            <th className="py-2 px-4 text-right font-bold text-xs uppercase">Сумма</th>
          </tr>
        </thead>
        <tbody>
          {bill.items.map((item, index) => (
            <tr key={item.id} className="border-b border-black/15">
              <td className="py-3 px-4 text-black/60 w-10">{index + 1}</td>
              <td className="py-3 px-4 text-xs uppercase text-black/60">
                {item.type === 'PRODUCT' ? 'Товар' : 'Услуга'}
              </td>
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
          <div className="flex justify-between py-2 border-b border-black/15">
            <span className="font-medium">Итого без налогов:</span>
            <span>{formatCurrency(subtotal)}</span>
          </div>
          {tax > 0 && (
            <div className="flex justify-between py-2 border-b border-black/15">
              <span className="font-medium">Входящий НДС ({bill.taxRate || 0}%):</span>
              <span>{formatCurrency(tax)}</span>
            </div>
          )}
          <div className="flex justify-between py-2 text-xl font-bold mt-2 border-t-2 border-black">
            <span>ИТОГО К ОПЛАТЕ:</span>
            <span>{formatCurrency(bill.total)}</span>
          </div>
        </div>
      </div>

      {/* Notes */}
      {bill.notes && (
        <div className="mb-8">
          <div className="text-xs font-bold uppercase text-black/60">Примечания:</div>
          <div className="text-sm italic">{bill.notes}</div>
        </div>
      )}

      {/* Signatures */}
      <div className="grid grid-cols-2 gap-12 mt-auto pt-12">
        <div>
          <div className="border-t border-black/40 w-full pt-2 text-xs text-center uppercase tracking-wider">
            Принял (Склад / Ответственный)
          </div>
        </div>
        <div>
          <div className="border-t border-black/40 w-full pt-2 text-xs text-center uppercase tracking-wider">
            Утвердил (Бухгалтер)
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="absolute bottom-0 left-0 w-full text-center text-xs text-black/40 pb-8 print:block hidden">
        Документ системы GAS • {new Date().toLocaleString()}
      </div>
    </div>
  );
};