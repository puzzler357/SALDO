import React, { useState, useEffect } from 'react';
import { InvoiceItem } from '../../../types';
import { formatCurrency } from '../../../utils/formatters';
import { Icon } from '../../../components/Icons';
import { useLanguage } from '../../../context/LanguageContext';

interface POSCartProps {
  items: InvoiceItem[];
  onUpdateQty: (id: string, delta: number) => void;
  onClear: () => void;
  onCheckout: (tendered: number, method: 'CASH' | 'CARD') => void;
  taxRate: number;
}

export const POSCart: React.FC<POSCartProps> = ({ items, onUpdateQty, onClear, onCheckout, taxRate }) => {
  const { t } = useLanguage();
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [tendered, setTendered] = useState('');
  const [method, setMethod] = useState<'CASH' | 'CARD'>('CASH');

  const subtotal = items.reduce((sum, i) => sum + i.total, 0);
  const tax = subtotal * (taxRate / 100);
  const total = subtotal + tax;
  const change = Math.max(0, (Number(tendered) || 0) - total);

  // Keyboard shortcuts for numpad
  const handleNumClick = (val: string) => {
    if (val === 'back') setTendered(prev => prev.slice(0, -1));
    else if (val === 'clear') setTendered('');
    else setTendered(prev => prev + val);
  };

  const handleConfirm = () => {
    onCheckout(Number(tendered), method);
    setIsCheckoutOpen(false);
    setTendered('');
  };

  if (isCheckoutOpen) {
    return (
      <div className="flex-1 flex flex-col bg-light-card dark:bg-dark-card p-6 h-full relative">
        <button onClick={() => setIsCheckoutOpen(false)} className="absolute top-4 left-4 text-light-textSec dark:text-dark-textSec hover:text-light-text dark:hover:text-dark-text">
          <Icon name="arrowRight" className="w-6 h-6 transform rotate-180" />
        </button>
        
        <div className="text-center mb-8 mt-4">
          <h2 className="text-2xl font-bold text-light-text dark:text-white mb-2">{t('pos.total')}</h2>
          <div className="text-5xl font-mono font-bold text-primary dark:text-[var(--mint)]">{formatCurrency(total)}</div>
        </div>

        <div className="bg-light-hover dark:bg-dark-hover p-1 rounded-xl flex mb-6">
          <button 
            onClick={() => setMethod('CASH')}
            className={`flex-1 py-3 rounded-lg font-bold text-sm transition-colors ${method === 'CASH' ? 'bg-primary dark:bg-[var(--iris)] text-white dark:text-white shadow-sm' : 'text-light-textSec dark:text-dark-textSec hover:text-light-text dark:hover:text-dark-text'}`}
          >
            {t('pos.cash')}
          </button>
          <button 
            onClick={() => setMethod('CARD')}
            className={`flex-1 py-3 rounded-lg font-bold text-sm transition-colors ${method === 'CARD' ? 'bg-[color:var(--amber)] dark:bg-[color:var(--amber)] text-white shadow-sm' : 'text-light-textSec dark:text-dark-textSec hover:text-light-text dark:hover:text-dark-text'}`}
          >
            {t('pos.card')}
          </button>
        </div>

        {method === 'CASH' && (
          <div className="flex-1 flex flex-col">
            <div className="flex justify-between items-end mb-2 px-2">
              <span className="text-light-textSec dark:text-dark-textSec">{t('pos.tendered')}</span>
              <span className="text-3xl font-mono text-light-text dark:text-white border-b-2 border-light-border dark:border-dark-border min-w-[100px] text-right">
                {tendered ? formatCurrency(Number(tendered)).replace('TMT', '') : '0.00'}
              </span>
            </div>
            
            <div className="grid grid-cols-3 gap-3 flex-1 mb-4">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, '.', 0, 'back'].map((key) => (
                <button
                  key={key}
                  onClick={() => handleNumClick(String(key))}
                  className={`rounded-xl text-xl font-bold transition-all active:scale-95 shadow-sm ${
                    key === 'back' 
                      ? 'bg-[color:var(--coral)]/15 text-[var(--coral)] hover:bg-[color:var(--coral)]/25 dark:bg-[color:var(--coral)]/30 dark:text-[var(--coral)] dark:hover:bg-[color:var(--coral)]/45' 
                      : 'bg-light-card text-light-text hover:bg-light-hover dark:bg-dark-surface dark:text-dark-text dark:hover:bg-dark-border'
                  }`}
                >
                  {key === 'back' ? '⌫' : key}
                </button>
              ))}
            </div>

            <div className="flex justify-between items-center mb-4 px-2">
              <span className="text-lg font-bold text-light-textSec dark:text-dark-textSec">{t('pos.change')}</span>
              <span className="text-3xl font-mono text-light-text dark:text-white">{formatCurrency(change)}</span>
            </div>
          </div>
        )}

        <button
          onClick={handleConfirm}
          disabled={method === 'CASH' && Number(tendered) < total}
          className="w-full py-4 bg-[color:var(--mint)] hover:bg-[color:var(--mint)]/85 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold rounded-xl text-xl shadow-lg shadow-[0_14px_36px_rgba(92,214,166,0.20)] dark:shadow-[0_14px_36px_rgba(92,214,166,0.24)] transition-all active:scale-95"
        >
          {t('pos.confirm')}
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="p-4 border-b border-light-border dark:border-dark-border flex justify-between items-center bg-light-card dark:bg-dark-card">
        <h2 className="font-bold text-light-text dark:text-white text-lg flex items-center">
          <Icon name="scan" className="w-5 h-5 mr-2 text-primary dark:text-[var(--iris)]" />
          {t('pos.current_sale')}
        </h2>
        <button onClick={onClear} className="text-[var(--coral)] hover:text-[color:var(--coral)]/80 dark:text-[var(--coral)] dark:hover:text-[color:var(--coral)]/80 text-sm">
          {t('pos.clear')}
        </button>
      </div>

      {/* Items */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {items.map(item => (
          <div key={item.inventoryItemId} className="bg-light-hover dark:bg-dark-surface p-3 rounded-xl flex justify-between items-center group border border-transparent dark:border-dark-border">
            <div className="flex-1">
              <div className="text-light-text dark:text-white font-medium mb-1">{item.description}</div>
              <div className="text-xs text-light-textSec dark:text-dark-textSec font-mono">
                {formatCurrency(item.unitPrice)} x {item.quantity}
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="mr-2 font-mono font-bold text-primary dark:text-[var(--iris)]">
                {formatCurrency(item.total)}
              </div>
              <div className="flex flex-col gap-1">
                <button onClick={() => onUpdateQty(item.inventoryItemId, 1)} className="p-1 bg-light-border hover:bg-light-hover dark:bg-dark-border dark:hover:bg-dark-hover rounded text-light-text dark:text-dark-text text-xs">
                  <Icon name="plus" className="w-3 h-3" />
                </button>
                <button onClick={() => onUpdateQty(item.inventoryItemId, -1)} className="p-1 bg-light-border hover:bg-light-hover dark:bg-dark-border dark:hover:bg-dark-hover rounded text-light-text dark:text-dark-text text-xs">
                  <span className="w-3 h-3 flex items-center justify-center font-bold">-</span>
                </button>
              </div>
            </div>
          </div>
        ))}
        {items.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-light-textSec dark:text-dark-textSec opacity-50">
            <Icon name="scan" className="w-16 h-16 mb-4" />
            <p>{t('pos.scan_hint')}</p>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="p-4 bg-white dark:bg-dark-surface border-t border-light-border dark:border-dark-border">
        <div className="space-y-2 mb-4 text-sm">
          <div className="flex justify-between text-light-textSec dark:text-dark-textSec">
            <span>{t('pos.subtotal')}</span>
            <span>{formatCurrency(subtotal)}</span>
          </div>
          <div className="flex justify-between text-light-textSec dark:text-dark-textSec">
            <span>{t('pos.tax')} ({taxRate}%)</span>
            <span>{formatCurrency(tax)}</span>
          </div>
          <div className="flex justify-between text-light-text dark:text-white font-bold text-xl pt-2 border-t border-light-border dark:border-dark-border">
            <span>{t('pos.total')}</span>
            <span className="text-primary dark:text-[var(--mint)]">{formatCurrency(total)}</span>
          </div>
        </div>
        
        <button
          onClick={() => setIsCheckoutOpen(true)}
          disabled={items.length === 0}
          className="w-full py-4 rounded-xl bg-primary dark:bg-[var(--iris)] text-white font-bold text-lg shadow-lg shadow-blue-500/20 dark:shadow-[0_16px_42px_rgba(91,107,255,0.35)] transition-all hover:brightness-105 disabled:opacity-50 disabled:cursor-not-allowed active:scale-95"
        >
          {t('pos.checkout')}
        </button>
      </div>
    </div>
  );
};