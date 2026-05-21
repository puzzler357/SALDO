import React, { useState } from 'react';
import { Invoice, Account } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';
import { formatCurrency } from '../../../utils/formatters';

interface PaymentModalProps {
  invoice: Invoice; // Also serves for Bill type currently due to shape similarity
  accounts: Account[];
  onConfirm: (data: { date: string; amount: number; accountId: string }) => void;
  onCancel: () => void;
  type?: 'INCOMING' | 'OUTGOING';
}

export const PaymentModal: React.FC<PaymentModalProps> = ({ invoice, accounts, onConfirm, onCancel, type = 'INCOMING' }) => {
  const { t } = useLanguage();
  const [amount, setAmount] = useState(invoice.total.toString());
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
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
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className={`p-4 rounded-lg border mb-4 ${isIncoming ? 'bg-blue-50 dark:bg-blue-900/20 border-blue-100 dark:border-blue-900/30' : 'bg-orange-50 dark:bg-orange-900/20 border-orange-100 dark:border-orange-900/30'}`}>
        <div className={`text-sm mb-1 ${isIncoming ? 'text-blue-800 dark:text-blue-300' : 'text-orange-800 dark:text-orange-300'}`}>
          {isIncoming ? 'Оплата по счету' : 'Оплата поставщику'}
        </div>
        <div className={`font-bold text-lg mb-1 ${isIncoming ? 'text-blue-900 dark:text-blue-100' : 'text-orange-900 dark:text-orange-100'}`}>
          {invoice.number}
        </div>
        <div className={`text-sm ${isIncoming ? 'text-blue-700 dark:text-blue-400' : 'text-orange-700 dark:text-orange-400'}`}>
          {isIncoming ? 'Клиент' : 'Поставщик'}: {invoice.customerName || (invoice as any).supplierName}
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
          Дата {isIncoming ? 'поступления' : 'платежа'}
        </label>
        <input
          type="date"
          required
          value={date}
          onChange={e => setDate(e.target.value)}
          className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary"
        />
      </div>

      <div>
        <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
          {isIncoming ? 'Счет зачисления (Дебет)' : 'Счет списания (Кредит)'}
        </label>
        <select
          required
          value={accountId}
          onChange={e => setAccountId(e.target.value)}
          className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary"
        >
          <option value="">Выберите кассу или банк...</option>
          {cashAccounts.map(acc => (
            <option key={acc.id} value={acc.id}>
              {acc.name} ({formatCurrency(acc.balance)})
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
          Сумма {isIncoming ? 'оплаты' : 'платежа'} (TMT)
        </label>
        <input
          type="number"
          min="0.01"
          step="0.01"
          required
          value={amount}
          onChange={e => setAmount(e.target.value)}
          className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary font-mono text-lg font-bold"
        />
      </div>

      <div className="flex justify-end space-x-3 pt-4 border-t border-light-border dark:border-dark-border mt-6">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 rounded-lg text-sm font-medium text-light-textSec dark:text-dark-textSec hover:text-light-text dark:hover:text-dark-text hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
        >
          Отмена
        </button>
        <button
          type="submit"
          className={`px-4 py-2 rounded-lg text-sm font-medium text-white transition-colors shadow-sm ${isIncoming ? 'bg-green-600 hover:bg-green-700' : 'bg-red-600 hover:bg-red-700'}`}
        >
          {isIncoming ? 'Принять оплату' : 'Оплатить'}
        </button>
      </div>
    </form>
  );
};