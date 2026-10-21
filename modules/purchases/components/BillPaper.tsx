import React from 'react';
import { Bill, SystemSettings } from '../../../types';
import { formatCurrency } from '../../../utils/formatters';
import { formatISODate } from '../../../utils/dates';

interface BillPaperProps {
  bill: Bill;
  settings: SystemSettings;
}

export const BillPaper: React.FC<BillPaperProps> = ({ bill, settings }) => {
  const subtotal  = bill.subtotal || bill.items.reduce((sum, i) => sum + i.total, 0);
  const tax       = bill.taxAmount || 0;
  const issueDate = formatISODate(bill.date, 'ru-RU');
  const dueDate   = formatISODate(bill.dueDate, 'ru-RU');

  const hasBankDetails =
    settings.bankName || settings.bankCode || settings.swift ||
    settings.accountNumber || settings.currencyAccountNumber ||
    settings.correspondentAccount || settings.bankAddress;

  return (
    <div className="bg-white text-black p-8 max-w-[210mm] mx-auto min-h-[297mm] relative text-sm" id="bill-print-area">

      {/* ── Header ── */}
      <div className="flex justify-between items-start mb-6 border-b-2 border-black pb-4">
        <div>
          <h1 className="text-3xl font-extrabold uppercase tracking-wider mb-1">Счет поставщика</h1>
          <div className="text-black/60">Вх. № {bill.number} &nbsp;•&nbsp; от {issueDate}</div>
        </div>
        <div className="text-right">
          <div className="font-bold text-base">{settings.companyName || 'Наша компания'}</div>
          {settings.taxId && <div className="text-xs text-black/55">ИНН: {settings.taxId}</div>}
          <div className="text-xs text-black/55">Срок оплаты: {dueDate}</div>
        </div>
      </div>

      {/* ── Parties ── */}
      <div className="mb-6 grid grid-cols-2 gap-6">
        {/* Our company */}
        <div className="rounded border border-black/12 bg-black/[0.03] p-3">
          <div className="mb-1 text-[10px] font-bold uppercase tracking-widest text-black/45">Получатель</div>
          <div className="font-semibold">{settings.companyName || '—'}</div>
          {settings.taxId        && <div className="text-xs text-black/70 mt-0.5">ИНН: {settings.taxId}</div>}
          {settings.legalAddress && <div className="text-xs text-black/70 mt-0.5">Юр. адрес: {settings.legalAddress}</div>}
          {settings.physicalAddress && <div className="text-xs text-black/70 mt-0.5">Физ. адрес: {settings.physicalAddress}</div>}
          {settings.phone        && <div className="text-xs text-black/70 mt-0.5">Тел.: {settings.phone}</div>}
          {settings.email        && <div className="text-xs text-black/70 mt-0.5">Email: {settings.email}</div>}
        </div>

        {/* Supplier */}
        <div className="rounded border border-black/12 bg-black/[0.03] p-3">
          <div className="mb-1 text-[10px] font-bold uppercase tracking-widest text-black/45">Поставщик</div>
          <div className="font-semibold">{bill.supplierName}</div>
        </div>
      </div>

      {/* ── Items Table ── */}
      <table className="w-full mb-6 border-collapse text-sm">
        <thead>
          <tr className="bg-black/[0.05] border-b border-black/20">
            <th className="py-2 px-3 text-left text-[10px] font-bold uppercase tracking-wide">№</th>
            <th className="py-2 px-3 text-left text-[10px] font-bold uppercase tracking-wide">Тип</th>
            <th className="py-2 px-3 text-left text-[10px] font-bold uppercase tracking-wide">Описание</th>
            <th className="py-2 px-3 text-right text-[10px] font-bold uppercase tracking-wide">Кол-во</th>
            <th className="py-2 px-3 text-right text-[10px] font-bold uppercase tracking-wide">Цена</th>
            <th className="py-2 px-3 text-right text-[10px] font-bold uppercase tracking-wide">Сумма</th>
          </tr>
        </thead>
        <tbody>
          {bill.items.map((item, idx) => (
            <tr key={item.id} className="border-b border-black/10">
              <td className="py-2.5 px-3 text-black/50 w-8">{idx + 1}</td>
              <td className="py-2.5 px-3 text-xs text-black/55 uppercase">
                {item.type === 'PRODUCT' ? 'Товар' : 'Услуга'}
              </td>
              <td className="py-2.5 px-3">{item.description}</td>
              <td className="py-2.5 px-3 text-right">{item.quantity}</td>
              <td className="py-2.5 px-3 text-right">{formatCurrency(item.unitPrice)}</td>
              <td className="py-2.5 px-3 text-right font-medium">{formatCurrency(item.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {/* ── Totals ── */}
      <div className="flex justify-end mb-8">
        <div className="w-64">
          <div className="flex justify-between py-1.5 border-b border-black/10">
            <span className="text-black/70">Итого без налогов:</span>
            <span className="font-medium">{formatCurrency(subtotal)}</span>
          </div>
          {tax > 0 && (
            <div className="flex justify-between py-1.5 border-b border-black/10">
              <span className="text-black/70">Входящий НДС ({bill.taxRate || 0}%):</span>
              <span className="font-medium">{formatCurrency(tax)}</span>
            </div>
          )}
          <div className="flex justify-between pt-2 mt-1 border-t-2 border-black text-base font-extrabold">
            <span>ИТОГО К ОПЛАТЕ:</span>
            <span>{formatCurrency(bill.total)}</span>
          </div>
        </div>
      </div>

      {/* ── Bank Details ── */}
      {hasBankDetails && (
        <div className="mb-8 rounded border border-black/15 p-3">
          <div className="mb-2 text-[10px] font-bold uppercase tracking-widest text-black/45">Банковские реквизиты получателя</div>
          <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs">
            {settings.bankName              && <Row label="Банк" value={settings.bankName} />}
            {settings.bankCode              && <Row label="Код банка (МФО/БИК)" value={settings.bankCode} mono />}
            {settings.swift                 && <Row label="SWIFT / BIC" value={settings.swift} mono />}
            {settings.bankAddress           && <Row label="Адрес банка" value={settings.bankAddress} />}
            {settings.accountNumber         && <Row label="Расчётный счёт" value={settings.accountNumber} mono />}
            {settings.currencyAccountNumber && <Row label="Валютный счёт" value={settings.currencyAccountNumber} mono />}
            {settings.correspondentAccount  && <Row label="Корр. счёт" value={settings.correspondentAccount} mono />}
          </div>
        </div>
      )}

      {/* ── Notes ── */}
      {bill.notes && (
        <div className="mb-6">
          <div className="text-[10px] font-bold uppercase tracking-widest text-black/45 mb-1">Примечания</div>
          <div className="text-sm italic text-black/70">{bill.notes}</div>
        </div>
      )}

      {/* ── Signatures ── */}
      <div className="mt-auto grid grid-cols-2 gap-12 pt-10">
        <div className="border-t border-black/40 pt-2 text-center text-[10px] uppercase tracking-widest text-black/55">
          Принял (Склад / Ответственный)
        </div>
        <div className="border-t border-black/40 pt-2 text-center text-[10px] uppercase tracking-widest text-black/55">
          Утвердил (Бухгалтер)
        </div>
      </div>

      {/* ── Footer (print only) ── */}
      <div className="absolute bottom-0 left-0 hidden w-full pb-6 text-center text-[10px] text-black/35 print:block">
        Документ системы SALDO • {new Date().toLocaleString('ru-RU')}
      </div>
    </div>
  );
};

const Row: React.FC<{ label: string; value: string; mono?: boolean }> = ({ label, value, mono }) => (
  <div className="flex gap-1">
    <span className="text-black/50 shrink-0">{label}:</span>
    <span className={mono ? 'font-mono' : ''}>{value}</span>
  </div>
);
