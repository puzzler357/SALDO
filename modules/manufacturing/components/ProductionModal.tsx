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
    const invAcc = accounts.find(a => a.type === 'ASSET' && (a.code.startsWith('12') || a.name.includes('Sklad') || a.name.includes('Inventory')));
    if (invAcc) {
      setSourceAccountId(invAcc.id);
      setTargetAccountId(invAcc.id);
    }
    if (warehouses.length > 0) {
      const def = warehouses.find(w => w.isDefault);
      setSourceWhId(def ? def.id : warehouses[0].id);
      setTargetWhId(def ? def.id : warehouses[0].id);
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
    if (quantity > maxPossible) {
      alert(`Not enough raw materials. Max possible: ${maxPossible}`);
      return;
    }
    onProduce(bom.id, quantity, sourceAccountId, targetAccountId, sourceWhId, targetWhId);
  };

  const inventoryAccounts = accounts.filter(a => a.type === 'ASSET');

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="bg-light-bg dark:bg-dark-bg/50 p-3 rounded-lg border border-light-border dark:border-dark-border mb-2">
        <h4 className="font-bold text-light-text dark:text-dark-text">{bom.name}</h4>
        <div className="text-sm text-light-textSec dark:text-dark-textSec mt-1">
          {t('mfg.prod.available')} ({t('inventory.location')}): <span className="font-bold">{maxPossible} {t('common.unit')}</span>
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
          {t('mfg.prod.qty_to_produce')}
        </label>
        <input
          type="number"
          min="1"
          max={maxPossible}
          value={quantity}
          onChange={e => setQuantity(Number(e.target.value))}
          className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary font-mono text-lg"
        />
      </div>

      <div className="grid grid-cols-2 gap-4 border-b border-light-border dark:border-dark-border pb-4">
        <div>
          <label className="block text-xs font-bold text-light-textSec dark:text-dark-textSec uppercase tracking-wider mb-2">
            {t('mfg.prod.write_off')}
          </label>
          <div className="space-y-2">
             <div className="text-xs text-light-textSec dark:text-dark-textSec">{t('mfg.prod.source_wh')}:</div>
             <Select
                value={sourceWhId || '__none'}
                onValueChange={(value) => setSourceWhId(value === '__none' ? '' : value)}
                options={warehouses.map((w) => ({ value: w.id, label: w.name }))}
                triggerClassName="w-full bg-light-bg dark:bg-dark-bg border-light-border dark:border-dark-border text-light-text dark:text-dark-text text-sm"
              />
              <div className="text-xs text-light-textSec dark:text-dark-textSec">{t('mfg.prod.write_off_acc')}:</div>
              <Select
                value={sourceAccountId || '__none'}
                onValueChange={(value) => setSourceAccountId(value === '__none' ? '' : value)}
                options={inventoryAccounts.map((a) => ({ value: a.id, label: `${a.code} - ${a.name}` }))}
                triggerClassName="w-full bg-light-bg dark:bg-dark-bg border-light-border dark:border-dark-border text-light-text dark:text-dark-text text-xs"
              />
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold text-light-textSec dark:text-dark-textSec uppercase tracking-wider mb-2">
            {t('mfg.prod.receipt')}
          </label>
          <div className="space-y-2">
             <div className="text-xs text-light-textSec dark:text-dark-textSec">{t('mfg.prod.target_wh')}:</div>
             <Select
                value={targetWhId || '__none'}
                onValueChange={(value) => setTargetWhId(value === '__none' ? '' : value)}
                options={warehouses.map((w) => ({ value: w.id, label: w.name }))}
                triggerClassName="w-full bg-light-bg dark:bg-dark-bg border-light-border dark:border-dark-border text-light-text dark:text-dark-text text-sm"
              />
              <div className="text-xs text-light-textSec dark:text-dark-textSec">{t('mfg.prod.asset_acc')}:</div>
              <Select
                value={targetAccountId || '__none'}
                onValueChange={(value) => setTargetAccountId(value === '__none' ? '' : value)}
                options={inventoryAccounts.map((a) => ({ value: a.id, label: `${a.code} - ${a.name}` }))}
                triggerClassName="w-full bg-light-bg dark:bg-dark-bg border-light-border dark:border-dark-border text-light-text dark:text-dark-text text-xs"
              />
          </div>
        </div>
      </div>

      <div className="flex justify-between items-center pt-4 mt-2">
        <div>
          <div className="text-xs text-light-textSec dark:text-dark-textSec">{t('mfg.prod.est_cost')}</div>
          <div className="text-lg font-bold text-light-text dark:text-dark-text">{formatCurrency(totalCost)}</div>
        </div>
        <div className="flex space-x-3">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-lg text-sm font-medium text-light-textSec dark:text-dark-textSec hover:text-light-text dark:hover:text-dark-text hover:bg-light-bg dark:hover:bg-dark-bg transition-colors"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            disabled={quantity > maxPossible}
            className="px-4 py-2 rounded-lg text-sm font-medium bg-primary text-white hover:bg-[color:var(--iris)]/85 transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {t('mfg.prod.btn')}
          </button>
        </div>
      </div>
    </form>
  );
};