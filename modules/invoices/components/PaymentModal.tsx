import React, { useState } from 'react';
import { Invoice, Account } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';
import { formatCurrency } from '../../../utils/formatters';
import { Field } from '../../../components/Field';
import { Input } from '../../../components/Input';
import { Button } from '../../../components/Button';
import { todayISO } from '../../../utils/dates';

interface PaymentModalProps {
  invoice: Invoice; // Also serves for Bill type currently due to shape similarity
  accounts: Account[];
  onConfirm: (data: { date: string; amount: number; accountId: string }) => void;
  onCancel: () => void;
  type?: 'INCOMING' | 'OUTGOING';
  /** Остаток к оплате; по умолчанию — весь итог документа. */
  amountDue?: number;
}

export const PaymentModal: React.FC<PaymentModalProps> = ({ invoice, accounts, onConfirm, onCancel, type = 'INCOMING', amountDue }) => {
  const { t } = useLanguage();
  const due = amountDue ?? invoice.total;
  const [amount, setAmount] = useState(due.toFixed(2));
  const [date, setDate] = useState(todayISO());
  const [accountId, setAccountId] = useState('');

  // Filter for Cash/Bank accounts (Assets)
  const cashAccounts = accounts.filter(a => a.type === 'ASSET' && (
    a.name.toLowerCase().includes('касса') || 
    a.name.toLowerCase().includes('банк') || 
    a.name.toLowerCase().includes('cash') || 
    a.name.toLowerCase().includes('bank') ||
    a.code.startsWith('10') // Common prefix for cash/bank
  ));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!amount || !accountId) return;
    
    onConfirm({
      date,
      amount: Number(amount),
      accountId
    });
  };

  const isIncoming = type === 'INCOMING';

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className={`mb-4 rounded-xl border p-4 ${isIncoming ? 'border-[color:rgba(91,107,255,0.22)] bg-[color:rgba(91,107,255,0.12)]' : 'border-[color:rgba(255,89,116,0.2)] bg-[color:rgba(255,159,67,0.12)]'}`}>
        <div className={`mb-1 text-sm ${isIncoming ? 'text-[var(--iris)]' : 'text-[var(--coral)]'}`}>
          {isIncoming ? 'Оплата по счету' : 'Оплата поставщику'}
        </div>
        <div className="mb-1 text-lg font-bold text-[var(--text-1)]">
          {invoice.number}
        </div>
        <div className="text-sm text-[var(--text-2)]">
          {isIncoming ? 'Клиент' : 'Поставщик'}: {invoice.customerName || (invoice as any).supplierName}
        </div>
        <div className="mt-2 flex justify-between text-sm text-[var(--text-2)]">
          <span>{t('payment.balance_due')}</span>
          <span className="font-mono font-semibold text-[var(--text-1)]">
            {formatCurrency(due)}{due < invoice.total ? ` / ${formatCurrency(invoice.total)}` : ''}
          </span>
        </div>
      </div>

      <Field label={`Дата ${isIncoming ? 'поступления' : 'платежа'}`} required>
        <Input
          type="date"
          required
          value={date}
          onChange={e => setDate(e.target.value)}
        />
      </Field>

      <Field label={isIncoming ? 'Счет зачисления (Дебет)' : 'Счет списания (Кредит)'} required>
        <select
          required
          value={accountId}
          onChange={e => setAccountId(e.target.value)}
          className="h-12 w-full rounded-xl border border-[var(--border-hair)] bg-[var(--bg-sunken)] px-4 text-sm text-[var(--text-1)] outline-none transition-[border-color,box-shadow] focus:border-[var(--iris)] focus:shadow-[0_0_0_4px_rgba(91,107,255,0.12)]"
        >
          <option value="">Выберите кассу или банк...</option>
          {cashAccounts.map(acc => (
            <option key={acc.id} value={acc.id}>
              {acc.name} ({formatCurrency(acc.balance)})
            </option>
          ))}
        </select>
      </Field>

      <Field label={`Сумма ${isIncoming ? 'оплаты' : 'платежа'} (TMT)`} required>
        <Input
          type="number"
          min="0.01"
          max={due.toFixed(2)}
          step="0.01"
          required
          value={amount}
          onChange={e => setAmount(e.target.value)}
          inputClassName="font-mono text-lg font-bold"
        />
      </Field>

      <div className="mt-6 flex justify-end space-x-3 border-t border-[var(--border-hair)] pt-4">
        <Button
          type="button"
          onClick={onCancel}
          variant="ghost"
        >
          Отмена
        </Button>
        <Button
          type="submit"
          variant={isIncoming ? 'primary' : 'ai'}
        >
          {isIncoming ? 'Принять оплату' : 'Оплатить'}
        </Button>
      </div>
    </form>
  );
};