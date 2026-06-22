import React, { useState, useMemo, useEffect } from 'react';
import { BillOfMaterials, Account, InventoryItem, Warehouse } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';
import { formatCurrency } from '../../../utils/formatters';
import { useAccounting } from '../../../context/AccountingContext';
import { Select } from '../../../components/primitives';

interface ProductionModalProps {
  bom: BillOfMaterials;
  accounts: Account[];
  inventory: InventoryItem[];
  onProduce: (bomId: string, quantity: number, sourceAccountId: string, targetAccountId: string, sourceWhId: string, targetWhId: string) => void;
  onCancel: () => void;
}

export const ProductionModal: React.FC<ProductionModalProps> = ({ bom, accounts, inventory, onProduce, onCancel }) => {
  const { t } = useLanguage();
  const { warehouses } = useAccounting();
  const [quantity, setQuantity] = useState(1);
  const [sourceAccountId, setSourceAccountId] = useState('');
  const [targetAccountId, setTargetAccountId] = useState('');
  const [sourceWhId, setSourceWhId] = useState('');
  const [targetWhId, setTargetWhId] = useState('');

  // Auto-select accounts and warehouses
  useEffect(() => {
    // Source (Кредит) — счёт запасов/сырья, с которого списываем материалы
    const rawMatAcc = accounts.find(a =>
      a.type === 'ASSET' && (
        a.name.toLowerCase().includes('запас') ||
        a.name.toLowerCase().includes('тмц') ||
        a.name.toLowerCase().includes('сырь') ||
        a.code.startsWith('14')
      )
    ) || accounts.find(a => a.type === 'ASSET');
    if (rawMatAcc) setSourceAccountId(rawMatAcc.id);

    // Target (Дебет) — счёт готовой продукции или тот же счёт запасов
    const finishedAcc = accounts.find(a =>
      a.type === 'ASSET' && (
        a.name.toLowerCase().includes('готов') ||
        a.code.startsWith('12')
      )
    ) || rawMatAcc;
    if (finishedAcc) setTargetAccountId(finishedAcc.id);

    if (warehouses.length > 0) {
      const def = warehouses.find(w => w.isDefault);
      setSourceWhId(def ? def.id : warehouses[0].id);
      const gpWh = warehouses.find(w => w.name.toLowerCase().includes('гп') || w.name.toLowerCase().includes('готов'));
      setTargetWhId(gpWh ? gpWh.id : (def ? def.id : warehouses[0].id));
    }
  }, [accounts, warehouses]);

  // Calculate max possible production based on raw materials
  const { totalCost, maxPossible, missingItem } = useMemo(() => {
    if (!sourceWhId) return { totalCost: 0, maxPossible: 0, missingItem: null };

    let cost = 0;
    let max = Infinity;
    let missing = null;

    for (const comp of bom.components) {
      const item = inventory.find(i => i.id === comp.inventoryItemId);
      if (item) {
        cost += item.averageCost * comp.quantity;
        const availableInWh = item.stockByLocation?.[sourceWhId] || 0;
        const possible = Math.floor(availableInWh / comp.quantity);
        if (possible < max) {
          max = possible;
          if (possible < quantity) missing = item.name;
        }
      }
    }
    return { totalCost: cost * quantity, maxPossible: max === Infinity ? 0 : max, missingItem: missing };
  }, [bom, inventory, quantity, sourceWhId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (quantity <= 0 || !sourceAccountId || !targetAccountId || !sourceWhId || !targetWhId) return;
    onProduce(bom.id, quantity, sourceAccountId, targetAccountId, sourceWhId, targetWhId);
  };

  const allAccounts = accounts.filter(a => a.type === 'ASSET' || a.type === 'EXPENSE' || a.type === 'LIABILITY');

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="bg-[var(--bg-sunken)]/50 p-3 rounded-lg border border-[var(--border-hair)] mb-2">
        <h4 className="font-bold text-[var(--text-1)]">{bom.name}</h4>
        <div className="text-sm text-[var(--text-2)] mt-1">
          {t('mfg.prod.available')} ({t('inventory.location')}): <span className="font-bold">{maxPossible} {t('common.unit')}</span>
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-[var(--text-2)] mb-1">
          {t('mfg.prod.qty_to_produce')}
        </label>
        <div className="flex items-center border border-[var(--border-hair)] rounded-lg overflow-hidden bg-[var(--bg-sunken)]">
          <button
            type="button"
            onClick={() => setQuantity(q => Math.max(1, q - 1))}
            className="px-4 py-3 text-xl text-[var(--text-2)] hover:text-[var(--text-1)] hover:bg-[var(--bg-surface)] transition-colors select-none"
          >−</button>
          <input
            type="number"
            min="1"
            value={quantity}
            onChange={e => setQuantity(Math.max(1, Number(e.target.value)))}
            className="flex-1 bg-transparent px-2 py-3 text-[var(--text-1)] outline-none font-mono text-lg text-center"
          />
          <button
            type="button"
            onClick={() => setQuantity(q => q + 1)}
            className="px-4 py-3 text-xl text-[var(--text-2)] hover:text-[var(--text-1)] hover:bg-[var(--bg-surface)] transition-colors select-none"
          >+</button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 border-b border-[var(--border-hair)] pb-4">
        <div>
          <label className="block text-xs font-bold text-[var(--text-2)] uppercase tracking-wider mb-2">
            {t('mfg.prod.write_off')}
          </label>
          <div className="space-y-2">
             <div className="text-xs text-[var(--text-2)]">{t('mfg.prod.source_wh')}:</div>
             <Select
                value={sourceWhId || '__none'}
                onValueChange={(value) => setSourceWhId(value === '__none' ? '' : value)}
                options={warehouses.map((w) => ({ value: w.id, label: w.name }))}
                triggerClassName="w-full bg-[var(--bg-sunken)] border-[var(--border-hair)] text-[var(--text-1)] text-sm"
              />
              <div className="text-xs text-[var(--text-2)]">{t('mfg.prod.write_off_acc')}:</div>
              <Select
                value={sourceAccountId || '__none'}
                onValueChange={(value) => setSourceAccountId(value === '__none' ? '' : value)}
                options={allAccounts.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` }))}
                triggerClassName="w-full bg-[var(--bg-sunken)] border-[var(--border-hair)] text-[var(--text-1)] text-xs"
              />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-[var(--text-2)] uppercase tracking-wider mb-2">
            {t('mfg.prod.receipt')}
          </label>
          <div className="space-y-2">
             <div className="text-xs text-[var(--text-2)]">{t('mfg.prod.target_wh')}:</div>
             <Select
                value={targetWhId || '__none'}
                onValueChange={(value) => setTargetWhId(value === '__none' ? '' : value)}
                options={warehouses.map((w) => ({ value: w.id, label: w.name }))}
                triggerClassName="w-full bg-[var(--bg-sunken)] border-[var(--border-hair)] text-[var(--text-1)] text-sm"
              />
              <div className="text-xs text-[var(--text-2)]">{t('mfg.prod.asset_acc')}:</div>
              <Select
                value={targetAccountId || '__none'}
                onValueChange={(value) => setTargetAccountId(value === '__none' ? '' : value)}
                options={allAccounts.map((a) => ({ value: a.id, label: `${a.code} — ${a.name}` }))}
                triggerClassName="w-full bg-[var(--bg-sunken)] border-[var(--border-hair)] text-[var(--text-1)] text-xs"
              />
          </div>
        </div>
      </div>

      <div className="flex justify-between items-center pt-4 mt-2">
        <div>
          <div className="text-xs text-[var(--text-2)]">{t('mfg.prod.est_cost')}</div>
          <div className="text-lg font-bold text-[var(--text-1)]">{formatCurrency(totalCost)}</div>
          {maxPossible < quantity && maxPossible >= 0 && (
            <div className="text-xs text-[var(--amber)] mt-1">⚠ На складе: {maxPossible} ед.</div>
          )}
        </div>
        <div className="flex space-x-3">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-lg text-sm font-medium text-[var(--text-2)] hover:text-[var(--text-1)] hover:bg-[var(--bg-sunken)] transition-colors"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg text-sm font-medium bg-[var(--iris)] text-white hover:bg-[var(--iris-hover,#4a5ae8)] transition-colors shadow-sm"
          >
            {t('mfg.prod.btn')}
          </button>
        </div>
      </div>
    </form>
  );
};