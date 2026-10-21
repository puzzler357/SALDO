import React from 'react';
import { Invoice, SystemSettings } from '../../../types';
import { formatCurrency } from '../../../utils/formatters';
import { formatISODate } from '../../../utils/dates';

interface InvoicePaperProps {
  invoice: Invoice;
  settings: SystemSettings;
}

export const InvoicePaper: React.FC<InvoicePaperProps> = ({ invoice, settings }) => {
  const issueDate = formatISODate(invoice.date, 'ru-RU');
  const dueDate   = formatISODate(invoice.dueDate, 'ru-RU');

  const hasBankDetails =
    settings.bankName || settings.bankCode || settings.swift ||
    settings.accountNumber || settings.currencyAccountNumber ||
    settings.correspondentAccount || settings.bankAddress;

  return (
    <div className="relative mx-auto min-h-[297mm] max-w-[210mm] bg-white p-8 text-sm text-black" id="invoice-print-area">

      {/* ── Header ── */}
      <div className="mb-6 flex items-start justify-between border-b-2 border-black pb-4">
        <div>
          <h1 className="text-3xl font-extrabold uppercase tracking-wider">Счет на оплату</h1>
          <div className="mt-1 text-black/60">#{invoice.number} &nbsp;•&nbsp; от {issueDate}</div>
        </div>
        <div className="text-right">
          <div className="text-base font-bold">{settings.companyName || 'Название компании'}</div>
          {settings.taxId && <div className="text-xs text-black/55">ИНН: {settings.taxId}</div>}
        </div>
      </div>

      {/* ── Parties ── */}
      <div className="mb-6 grid grid-cols-2 gap-6">
        {/* Seller */}
        <div className="rounded border border-black/12 bg-black/[0.03] p-3">
          <div className="mb-1 text-[10px] font-bold uppercase tracking-widest text-black/45">Поставщик</div>
          <div className="font-semibold">{settings.companyName || '—'}</div>
          {settings.taxId       && <div className="text-xs text-black/70 mt-0.5">ИНН: {settings.taxId}</div>}
          {settings.legalAddress && <div className="text-xs text-black/70 mt-0.5">Юр. адрес: {settings.legalAddress}</div>}
          {settings.physicalAddress && <div className="text-xs text-black/70 mt-0.5">Физ. адрес: {settings.physicalAddress}</div>}
          {settings.phone       && <div className="text-xs text-black/70 mt-0.5">Тел.: {settings.phone}</div>}
          {settings.email       && <div className="text-xs text-black/70 mt-0.5">Email: {settings.email}</div>}
        </div>

        {/* Buyer */}
        <div className="rounded border border-black/12 bg-black/[0.03] p-3">
          <div className="mb-1 text-[10px] font-bold uppercase tracking-widest text-black/45">Плательщик</div>
          <div className="font-semibold">{invoice.customerName}</div>
          <div className="text-xs text-black/70 mt-2">Срок оплаты: <span className="font-medium text-black">{dueDate}</span></div>
        </div>
      </div>

      {/* ── Items Table ── */}
      <table className="w-full mb-6 border-collapse text-sm">
        <thead>
          <tr className="border-b border-black/20 bg-black/5">
            <th className="py-2 px-3 text-left text-[10px] font-bold uppercase tracking-wide">№</th>
            <th className="py-2 px-3 text-left text-[10px] font-bold uppercase tracking-wide">Наименование товара / услуги</th>
            <th className="py-2 px-3 text-right text-[10px] font-bold uppercase tracking-wide">Кол-во</th>
            <th className="py-2 px-3 text-right text-[10px] font-bold uppercase tracking-wide">Цена</th>
            <th className="py-2 px-3 text-right text-[10px] font-bold uppercase tracking-wide">Сумма</th>
          </tr>
        </thead>
        <tbody>
          {invoice.items.map((item, idx) => (
            <tr key={item.id} className="border-b border-black/10">
              <td className="w-8 py-2.5 px-3 text-black/50">{idx + 1}</td>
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
            <span className="font-medium">{formatCurrency(invoice.subtotal)}</span>
          </div>
          {invoice.taxAmount > 0 && (
            <div className="flex justify-between py-1.5 border-b border-black/10">
              <span className="text-black/70">Налог ({invoice.taxRate || 0}%):</span>
              <span className="font-medium">{formatCurrency(invoice.taxAmount)}</span>
            </div>
          )}
          <div className="flex justify-between pt-2 mt-1 border-t-2 border-black text-base font-extrabold">
            <span>ВСЕГО К ОПЛАТЕ:</span>
            <span>{formatCurrency(invoice.total)}</span>
          </div>
        </div>
      </div>

      {/* ── Bank Details ── */}
      {hasBankDetails && (
        <div className="mb-8 rounded border border-black/15 p-3">
          <div className="mb-2 text-[10px] font-bold uppercase tracking-widest text-black/45">Банковские реквизиты</div>
          <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs">
            {settings.bankName         && <Row label="Банк" value={settings.bankName} />}
            {settings.bankCode         && <Row label="Код банка (МФО/БИК)" value={settings.bankCode} mono />}
            {settings.swift            && <Row label="SWIFT / BIC" value={settings.swift} mono />}
            {settings.bankAddress      && <Row label="Адрес банка" value={settings.bankAddress} />}
            {settings.accountNumber    && <Row label="Расчётный счёт" value={settings.accountNumber} mono />}
            {settings.currencyAccountNumber && <Row label="Валютный счёт" value={settings.currencyAccountNumber} mono />}
            {settings.correspondentAccount  && <Row label="Корр. счёт" value={settings.correspondentAccount} mono />}
          </div>
        </div>
      )}

      {/* ── Signatures ── */}
      <div className="mt-auto grid grid-cols-2 gap-12 pt-10">
        <div className="border-t border-black/40 pt-2 text-center text-[10px] uppercase tracking-widest text-black/55">
          Руководитель (Подпись)
        </div>
        <div className="border-t border-black/40 pt-2 text-center text-[10px] uppercase tracking-widest text-black/55">
          Бухгалтер (Подпись)
        </div>
      </div>

      {/* ── Footer (print only) ── */}
      <div className="absolute bottom-0 left-0 hidden w-full pb-6 text-center text-[10px] text-black/35 print:block">
        Сгенерировано в системе SALDO • {new Date().toLocaleString('ru-RU')}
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
