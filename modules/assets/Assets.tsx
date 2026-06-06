import React, { useState, useEffect, useRef } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { useAccounting } from '../../context/AccountingContext';
import { Asset } from '../../types';
import { Icon } from '../../components/Icons';
import { formatCurrency } from '../../utils/formatters';
import { Modal } from '../../components/Modal';
import { AssetForm } from './components/AssetForm';
import { exportToExcel, generateTemplate, readExcelFile, importExcelWithValidation } from '../../utils/excel';
import { useNotification } from '../../context/NotificationContext';
import { AssetsDB } from '../../db/helpers';
import { TableSkeleton } from '../../components/Skeletons';
import { BulkSelectionToolbar } from '../../components/BulkSelectionToolbar';
import { useSelectableIds } from '../../hooks/useSelectableIds';

export const Assets: React.FC = () => {
  const { t } = useLanguage();
  const { addTransaction, accounts } = useAccounting();
  const { notify } = useNotification();
  
  const [assets, setAssets] = useState<Asset[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const {
    selectedIds: selectedAssetIds,
    selectedCount,
    clearSelection,
    selectAll,
    toggleSelection,
    isSelected,
    areAllSelected,
  } = useSelectableIds();

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Load from Dexie
  useEffect(() => {
    const loadAssets = async () => {
      try {
        const dbAssets = await AssetsDB.getAll();
        setAssets(dbAssets);
      } catch (error) {
        console.error('[Assets] Failed to load assets:', error);
        notify('Ошибка загрузки активов', 'error');
      } finally {
        setIsLoading(false);
      }
    };

    loadAssets();
  }, []);

  // Filter
  const filteredAssets = assets.filter(a => 
    a.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    a.serialNumber.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const totalBookValue = assets.reduce((sum, a) => sum + (a.cost - a.accumulatedDepreciation), 0);

  const handleAddAsset = async (data: Omit<Asset, 'id' | 'accumulatedDepreciation' | 'isFullyDepreciated'>, createTransaction: boolean, paymentAccountId?: string) => {
    try {
      const newAsset: Asset = {
        id: `ast_${Date.now()}_${Math.random().toString(36).slice(2)}`,
        ...data,
        accumulatedDepreciation: 0,
        isFullyDepreciated: false
      };

      await AssetsDB.add(newAsset);
      setAssets([newAsset, ...assets]);

      if (createTransaction && paymentAccountId) {
        // Logic: Credit Cash (Asset) -> Debit Fixed Asset (Asset)
        const fixedAssetAccount = accounts.find(a => a.name.includes('ОС') || a.name.includes('Assets') || a.code.startsWith('11')) || accounts.find(a => a.type === 'ASSET');
        
        if (fixedAssetAccount) {
          addTransaction({
            date: data.purchaseDate,
            description: `Asset Purchase: ${data.name}`,
            amount: data.cost,
            debitAccountId: fixedAssetAccount.id,
            creditAccountId: paymentAccountId,
            reference: `AST-${Date.now().toString().slice(-6)}`
          });
        }
      }

      setIsModalOpen(false);
      notify('Asset added', 'success');
    } catch (error) {
      console.error('[Assets] Failed to add asset:', error);
      notify('Ошибка добавления актива', 'error');
    }
  };

  const handleRunDepreciation = async (assetIds?: string[]) => {
    const targetAssets = assetIds?.length
      ? assets.filter((asset) => assetIds.includes(asset.id))
      : assets;

    // 1. Filter depreciable assets
    const depreciableAssets = targetAssets.filter(a => !a.isFullyDepreciated);
    
    if (depreciableAssets.length === 0) {
      alert('No assets to depreciate.');
      return;
    }

    if (!confirm(t('assets.depr.confirm'))) return;

    try {
      let totalDepreciationAmount = 0;
      const updatedAssets = assets.map(asset => {
        if (asset.isFullyDepreciated) return asset;
        if (assetIds?.length && !assetIds.includes(asset.id)) return asset;

        // Straight Line: Cost / Life
        const monthlyDepreciation = asset.cost / asset.usefulLifeMonths;
        
        // Check ceiling
        let amountToDepreciate = monthlyDepreciation;
        const remainingValue = asset.cost - asset.accumulatedDepreciation;
        
        if (remainingValue <= monthlyDepreciation) {
          amountToDepreciate = remainingValue;
        }

        totalDepreciationAmount += amountToDepreciate;

        return {
          ...asset,
          accumulatedDepreciation: asset.accumulatedDepreciation + amountToDepreciate,
          isFullyDepreciated: (asset.accumulatedDepreciation + amountToDepreciate) >= (asset.cost - 0.01) // Tolerance
        };
      });

      if (totalDepreciationAmount > 0) {
        // Create Accounting Entry
        const expenseAcc = accounts.find(a => a.type === 'EXPENSE' && (a.name.includes('Аморт') || a.name.includes('Depr'))) || accounts.find(a => a.type === 'EXPENSE');
        const assetAcc = accounts.find(a => a.type === 'ASSET' && (a.name.includes('ОС') || a.name.includes('Assets'))) || accounts.find(a => a.type === 'ASSET');

        if (expenseAcc && assetAcc) {
          addTransaction({
            date: new Date().toISOString().split('T')[0],
            description: `Depreciation (${new Date().toLocaleString('default', { month: 'long' })})`,
            amount: totalDepreciationAmount,
            debitAccountId: expenseAcc.id,
            creditAccountId: assetAcc.id,
            reference: `DEPR-${Date.now().toString().slice(-6)}`
          });
          
          // Update all assets in Dexie
          await Promise.all(
            updatedAssets.map(asset => AssetsDB.update(asset.id, {
              accumulatedDepreciation: asset.accumulatedDepreciation,
              isFullyDepreciated: asset.isFullyDepreciated
            }))
          );
          
          setAssets(updatedAssets);
          clearSelection();
          notify(`${t('assets.depr.success')} Total: ${formatCurrency(totalDepreciationAmount)}`, 'success');
        } else {
          alert('Error: Depreciation accounts not found.');
        }
      } else {
        alert('All assets fully depreciated.');
      }
    } catch (error) {
      console.error('[Assets] Failed to run depreciation:', error);
      notify('Ошибка начисления амортизации', 'error');
    }
  };

  // --- Excel Handlers ---

  const handleExport = () => {
    exportToExcel(assets, 'Assets_List_' + new Date().toISOString().split('T')[0]);
  };

  const handleDownloadTemplate = () => {
    generateTemplate('assets');
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const rawData = await readExcelFile(file);
      
      // Basic Validation
      const validAssets: Asset[] = [];
      let skipped = 0;

      for (const row of rawData as any[]) {
        if (row.name && row.cost) {
          validAssets.push({
            id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
            name: String(row.name),
            serialNumber: String(row.serialNumber || 'N/A'),
            purchaseDate: String(row.purchaseDate || new Date().toISOString().split('T')[0]),
            cost: Number(row.cost) || 0,
            usefulLifeMonths: Number(row.usefulLifeMonths) || 60,
            accumulatedDepreciation: 0,
            isFullyDepreciated: false
          });
        } else {
          skipped++;
        }
      }

      if (validAssets.length > 0) {
        if (confirm(`${t('common.import_success')} ${validAssets.length}. Skipped: ${skipped}.\nImport?`)) {
          // Add all assets to Dexie
          await Promise.all(validAssets.map(asset => AssetsDB.add(asset)));
          
          // Reload from database
          const updatedAssets = await AssetsDB.getAll();
          setAssets(updatedAssets);
          
          notify(`${t('common.import_success')}`, 'success');
        }
      } else {
        notify('No valid rows found.', 'error');
      }
    } catch (error) {
      console.error(error);
      notify('Error reading file', 'error');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  if (isLoading) {
    return (
      <div className="p-4 md:p-6 space-y-6">
        <div className="flex justify-between items-center">
          <div className="space-y-2">
            <div className="h-8 w-48 bg-light-border dark:bg-dark-border rounded animate-pulse" />
            <div className="h-4 w-64 bg-light-border dark:bg-dark-border rounded animate-pulse" />
          </div>
        </div>
        <TableSkeleton rows={8} columns={6} />
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-light-text dark:text-dark-text">{t('assets.title')}</h1>
          <p className="text-light-textSec dark:text-dark-textSec text-sm">{t('assets.subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2 items-center">
           <div className="relative">
              <input
                type="text"
                placeholder={t('common.search')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 pr-4 py-2 bg-light-card dark:bg-dark-card border border-light-border dark:border-dark-border rounded-lg text-sm text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary w-48 sm:w-64"
              />
              <div className="absolute left-3 top-2.5 text-light-textSec dark:text-dark-textSec">
                <Icon name="search" className="w-4 h-4" />
              </div>
          </div>
          
          {/* Excel Actions */}
          <div className="flex bg-light-bg dark:bg-dark-bg rounded-lg p-0.5 border border-light-border dark:border-dark-border">
             <button 
                onClick={handleExport}
                className="px-3 py-1.5 text-sm font-medium text-light-textSec dark:text-dark-textSec hover:bg-light-card dark:hover:bg-dark-card rounded-md transition-colors"
                title={t('common.export_excel')}
             >
               <Icon name="document-text" className="w-4 h-4" />
             </button>
             <button 
                onClick={handleDownloadTemplate}
                className="px-3 py-1.5 text-sm font-medium text-light-textSec dark:text-dark-textSec hover:bg-light-card dark:hover:bg-dark-card rounded-md transition-colors"
                title={t('common.download_template')}
             >
               <Icon name="plus" className="w-4 h-4 transform rotate-45" />
             </button>
             <label className="px-3 py-1.5 text-sm font-medium text-light-textSec dark:text-dark-textSec hover:bg-light-card dark:hover:bg-dark-card rounded-md transition-colors cursor-pointer">
               <Icon name="plus" className="w-4 h-4" />
               <input 
                 type="file" 
                 ref={fileInputRef}
                 accept=".xlsx, .xls" 
                 className="hidden" 
                 onChange={handleImport}
               />
             </label>
          </div>

          <button 
            onClick={() => handleRunDepreciation(selectedAssetIds.length > 0 ? selectedAssetIds : undefined)}
            className="flex items-center px-4 py-2 rounded-lg font-medium transition-colors shadow-sm text-white bg-[color:var(--iris)] hover:bg-[color:var(--iris)]/85 whitespace-nowrap"
          >
            <Icon name="calculator" className="w-5 h-5 mr-2" />
            <span className="hidden sm:inline">{t('assets.depreciation')}</span>
          </button>
          <button 
            onClick={() => setIsModalOpen(true)}
            className="flex items-center px-4 py-2 rounded-lg font-medium transition-colors shadow-sm text-white bg-primary hover:bg-[color:var(--iris)]/85 whitespace-nowrap"
          >
            <Icon name="plus" className="w-5 h-5 mr-2" />
            <span className="hidden sm:inline">{t('assets.add')}</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-light-card dark:bg-dark-card p-4 rounded-xl border border-light-border dark:border-dark-border shadow-sm">
          <div className="text-light-textSec dark:text-dark-textSec text-xs uppercase font-bold mb-1">{t('assets.count')}</div>
          <div className="text-2xl font-bold text-light-text dark:text-dark-text">{assets.length}</div>
        </div>
        <div className="bg-light-card dark:bg-dark-card p-4 rounded-xl border border-light-border dark:border-dark-border shadow-sm">
          <div className="text-light-textSec dark:text-dark-textSec text-xs uppercase font-bold mb-1">{t('assets.total_book_value')}</div>
          <div className="text-2xl font-bold text-light-text dark:text-dark-text">{formatCurrency(totalBookValue)}</div>
        </div>
      </div>

      {/* Assets Table */}
      {selectedAssetIds.length > 0 && (
        <BulkSelectionToolbar
          selectedCount={selectedCount}
          primaryActionLabel={t('common.depreciate_selected')}
          onPrimaryAction={() => handleRunDepreciation(selectedAssetIds)}
          secondaryActionLabel={t('common.clear')}
          onSecondaryAction={clearSelection}
          selectedLabel={t('common.selected')}
          showInput={false}
        />
      )}

      <div className="bg-light-card dark:bg-dark-card rounded-xl border border-light-border dark:border-dark-border shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-light-bg dark:bg-dark-bg/50 border-b border-light-border dark:border-dark-border text-light-textSec dark:text-dark-textSec text-xs uppercase">
                <th className="py-3 px-4 font-semibold text-center w-10">
                  <input
                    type="checkbox"
                    checked={areAllSelected(filteredAssets.map((asset) => asset.id))}
                    onChange={(event) => selectAll(filteredAssets.map((asset) => asset.id), event.target.checked)}
                    className="h-4 w-4 rounded border-light-border text-[var(--iris)] focus:ring-[var(--iris)]"
                    aria-label={t('common.select_all')}
                  />
                </th>
                <th className="py-3 px-4 font-semibold">{t('assets.table.name')}</th>
                <th className="py-3 px-4 font-semibold text-right">{t('assets.table.cost')}</th>
                <th className="py-3 px-4 font-semibold text-center">{t('assets.table.life')}</th>
                <th className="py-3 px-4 font-semibold text-right">{t('assets.table.accumulated')}</th>
                <th className="py-3 px-4 font-semibold text-right">{t('assets.table.book_value')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-border dark:divide-dark-border">
              {filteredAssets.map((asset) => (
                <tr key={asset.id} className="hover:bg-light-bg dark:hover:bg-dark-bg/30 transition-colors">
                  <td className="py-3 px-4 text-center align-top">
                    <input
                      type="checkbox"
                      checked={isSelected(asset.id)}
                      onChange={(event) => toggleSelection(asset.id, event.target.checked)}
                      className="h-4 w-4 rounded border-light-border text-[var(--iris)] focus:ring-[var(--iris)]"
                      aria-label={`Select asset ${asset.name}`}
                    />
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-medium text-light-text dark:text-dark-text">{asset.name}</div>
                    <div className="text-xs text-light-textSec dark:text-dark-textSec">{asset.serialNumber}</div>
                  </td>
                  <td className="py-3 px-4 text-right text-light-text dark:text-dark-text font-mono text-sm">
                    {formatCurrency(asset.cost)}
                  </td>
                  <td className="py-3 px-4 text-center text-light-text dark:text-dark-text font-mono text-sm">
                    {asset.usefulLifeMonths}
                  </td>
                  <td className="py-3 px-4 text-right text-[var(--amber)] dark:text-[var(--amber)] font-mono text-sm">
                    {formatCurrency(asset.accumulatedDepreciation)}
                  </td>
                  <td className="py-3 px-4 text-right font-bold font-mono text-light-text dark:text-dark-text">
                    {formatCurrency(asset.cost - asset.accumulatedDepreciation)}
                  </td>
                </tr>
              ))}
               {filteredAssets.length === 0 && (
                <tr><td colSpan={6} className="py-8 text-center text-light-textSec dark:text-dark-textSec">{t('assets.empty')}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={t('assets.add')}
      >
        <AssetForm 
          accounts={accounts}
          onSave={handleAddAsset} 
          onCancel={() => setIsModalOpen(false)}
        />
      </Modal>
    </div>
  );
};