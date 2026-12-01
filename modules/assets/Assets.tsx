import React, { useState, useEffect, useRef } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { useAccounting } from '../../context/AccountingContext';
import { findDepreciationExpenseAccount, findFixedAssetAccount } from '../../utils/accounts';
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
import { Dialog } from '../../components/primitives/Dialog';
import { newId } from '../../utils/id';
import { currentMonthKey, monthEnd, monthKey, monthLabel, todayISO } from '../../utils/dates';
import { parseDate } from '../../utils/importTable';

export const Assets: React.FC = () => {
  const { t } = useLanguage();
  const { addTransaction, accounts, assertOpenPeriod, settings } = useAccounting();
  /** Месяц, за который начисляется амортизация, `YYYY-MM`. */
  const [deprPeriod, setDeprPeriod] = useState(currentMonthKey());
  const { notify } = useNotification();
  
  const [assets, setAssets] = useState<Asset[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<Asset | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{ open: boolean; title: string; description: string; confirmLabel: string; action: (() => void) | null }>({ open: false, title: '', description: '', confirmLabel: '', action: null });
  const openConfirm = (title: string, description: string, confirmLabel: string, action: () => void) => setConfirmDialog({ open: true, title, description, confirmLabel, action });
  const handleConfirm = () => { confirmDialog.action?.(); setConfirmDialog({ open: false, title: '', description: '', confirmLabel: '', action: null }); };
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
      // Проводка покупки датируется датой покупки — до сохранения ОС, чтобы
      // в закрытом периоде не осталось ОС без проводки.
      if (createTransaction && paymentAccountId) assertOpenPeriod(data.purchaseDate);
      // Счёт ОС ищется до сохранения: иначе ОС осталось бы без проводки.
      const fixedAssetAccount = createTransaction && paymentAccountId ? findFixedAssetAccount(accounts) : undefined;
      if (createTransaction && paymentAccountId) {
        if (!fixedAssetAccount) throw new Error(t('assets.error.no_fixed_asset_account'));
        if (fixedAssetAccount.id === paymentAccountId) throw new Error(t('assets.error.same_account'));
      }
      const newAsset: Asset = {
        id: newId('ast'),
        ...data,
        accumulatedDepreciation: 0,
        isFullyDepreciated: false
      };

      await AssetsDB.add(newAsset);
      setAssets([newAsset, ...assets]);

      if (createTransaction && paymentAccountId) {
        // Дт Основные средства — Кт касса/банк
        if (fixedAssetAccount) {
          addTransaction({
            date: data.purchaseDate,
            description: `Покупка ОС: ${data.name}`,
            amount: data.cost,
            debitAccountId: fixedAssetAccount.id,
            creditAccountId: paymentAccountId,
            reference: `AST-${Date.now().toString().slice(-6)}`
          });
        }
      }

      setIsModalOpen(false);
      notify('Asset added', 'success');
    } catch (error: any) {
      console.error('[Assets] Failed to add asset:', error);
      notify(error?.message || 'Ошибка добавления актива', 'error');
    }
  };

  const handleDeleteAsset = (id: string) => {
    openConfirm(t('common.delete'), t('common.delete_confirm'), t('common.delete'), async () => {
      try {
        await AssetsDB.delete(id);
        setAssets(current => current.filter(a => a.id !== id));
        notify('ОС удалено', 'success');
      } catch (error) {
        notify('Ошибка удаления ОС', 'error');
      }
    });
  };

  const handleUpdateAsset = async (data: Omit<Asset, 'id' | 'accumulatedDepreciation' | 'isFullyDepreciated'>) => {
    if (!editingAsset) return;
    try {
      await AssetsDB.update(editingAsset.id, data);
      setAssets(current => current.map(a => a.id === editingAsset.id ? { ...editingAsset, ...data } : a));
      setEditingAsset(null);
      notify('ОС обновлено', 'success');
    } catch (error) {
      notify('Ошибка обновления ОС', 'error');
    }
  };

  /**
   * Амортизация начисляется за выбранный месяц, а не «за сегодня».
   *
   * Раньше проводка всегда датировалась днём нажатия: декабрьскую амортизацию,
   * начисленную 3 января, нельзя было отнести к декабрю, а повторное нажатие в
   * том же месяце начисляло её второй раз. Теперь у каждого ОС запоминается
   * последний начисленный месяц, ОС начинает амортизироваться со следующего
   * месяца после покупки, а проводка за прошлый месяц датируется его последним
   * днём.
   */
  const handleRunDepreciation = (assetIds?: string[]) => {
    const period = deprPeriod;
    const current = currentMonthKey();
    if (!/^\d{4}-\d{2}$/.test(period)) {
      notify('Выберите месяц начисления амортизации', 'warning');
      return;
    }
    if (period > current) {
      notify('Нельзя начислить амортизацию за будущий месяц', 'warning');
      return;
    }
    const entryDate = period === current ? todayISO() : monthEnd(period);
    try {
      assertOpenPeriod(entryDate);
    } catch (error: any) {
      notify(error.message, 'error');
      return;
    }

    const targetAssets = assetIds?.length
      ? assets.filter((asset) => assetIds.includes(asset.id))
      : assets;

    const alreadyDone = (asset: Asset) => Boolean(asset.lastDepreciationPeriod && asset.lastDepreciationPeriod >= period);
    // Дата покупки могла быть сохранена старым импортом не в `YYYY-MM-DD`.
    const purchased = (asset: Asset) => parseDate(asset.purchaseDate);
    const notStarted = (asset: Asset) => {
      const date = purchased(asset);
      return date !== null && monthKey(date) >= period;
    };
    const isDue = (asset: Asset) => !asset.isFullyDepreciated && !alreadyDone(asset) && !notStarted(asset);

    const depreciableAssets = targetAssets.filter(isDue);
    const doneCount = targetAssets.filter(a => !a.isFullyDepreciated && alreadyDone(a)).length;
    const newCount = targetAssets.filter(a => !a.isFullyDepreciated && !alreadyDone(a) && notStarted(a)).length;
    const periodName = monthLabel(period);

    const skipped = [
      doneCount > 0 ? `уже начислено за этот или более поздний месяц — ${doneCount}` : '',
      newCount > 0 ? `куплены в этом месяце или позже, амортизация начнётся со следующего — ${newCount}` : '',
    ].filter(Boolean).join('; ');

    if (depreciableAssets.length === 0) {
      notify(`Нет ОС для амортизации за ${periodName}${skipped ? ` (${skipped})` : ''}`, 'warning');
      return;
    }

    const label =
      `Начислить амортизацию за ${periodName} для ${depreciableAssets.length} ОС` +
      `${assetIds?.length ? ' из выбранных' : ''}? Проводка будет датирована ${entryDate.split('-').reverse().join('.')}.` +
      (skipped ? ` Пропускаются: ${skipped}.` : '');

    openConfirm(t('assets.depreciation'), label, 'Начислить', async () => {
    try {
      let totalDepreciationAmount = 0;
      const dueIds = new Set(depreciableAssets.map(asset => asset.id));
      const updatedAssets = assets.map(asset => {
        if (!dueIds.has(asset.id)) return asset;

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
          isFullyDepreciated: (asset.accumulatedDepreciation + amountToDepreciate) >= (asset.cost - 0.01), // Tolerance
          lastDepreciationPeriod: period
        };
      });

      if (totalDepreciationAmount > 0) {
        // Create Accounting Entry
        const expenseAcc = findDepreciationExpenseAccount(accounts, settings.accountMapping.defaultDepreciationExpense);
        const assetAcc = findFixedAssetAccount(accounts);
        if (!expenseAcc || !assetAcc) {
          notify(t('assets.error.depreciation_accounts'), 'error');
          return;
        }

        if (expenseAcc && assetAcc) {
          addTransaction({
            date: entryDate,
            description: `Амортизация за ${periodName}`,
            amount: Math.round(totalDepreciationAmount * 100) / 100,
            debitAccountId: expenseAcc.id,
            creditAccountId: assetAcc.id,
            reference: `DEPR-${period}`
          });
          
          // Update all assets in Dexie
          await Promise.all(
            updatedAssets
              .filter(asset => dueIds.has(asset.id))
              .map(asset => AssetsDB.update(asset.id, {
                accumulatedDepreciation: asset.accumulatedDepreciation,
                isFullyDepreciated: asset.isFullyDepreciated,
                lastDepreciationPeriod: asset.lastDepreciationPeriod
              }))
          );
          
          setAssets(updatedAssets);
          clearSelection();
          notify(`${t('assets.depr.success')} Total: ${formatCurrency(totalDepreciationAmount)}`, 'success');
        } else {
          notify('Счета амортизации не найдены', 'error');
        }
      } else {
        notify('Все активы полностью амортизированы', 'warning');
      }
    } catch (error: any) {
      console.error('[Assets] Failed to run depreciation:', error);
      notify(error?.message || 'Ошибка начисления амортизации', 'error');
    }
    });
  };

  // --- Excel Handlers ---

  const handleExport = () => {
    exportToExcel(assets, 'Assets_List_' + todayISO());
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
            id: newId('ast'),
            name: String(row.name),
            serialNumber: String(row.serialNumber || 'N/A'),
            // Ячейка-дата Excel приходит объектом Date: String() превращал её
            // в «Fri Jan 01 2027 05:00:00 GMT+0500 …».
            purchaseDate: parseDate(row.purchaseDate) || todayISO(),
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
            <div className="h-8 w-48 bg-[var(--border-hair)] rounded animate-pulse" />
            <div className="h-4 w-64 bg-[var(--border-hair)] rounded animate-pulse" />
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
          <h1 className="text-2xl font-bold text-[var(--text-1)]">{t('assets.title')}</h1>
          <p className="text-[var(--text-2)] text-sm">{t('assets.subtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2 items-center">
           <div className="relative">
              <input
                type="text"
                placeholder={t('common.search')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 pr-4 py-2 bg-[var(--bg-surface)] border border-[var(--border-hair)] rounded-lg text-sm text-[var(--text-1)] outline-none focus:ring-2 focus:ring-[var(--iris)] w-48 sm:w-64"
              />
              <div className="absolute left-3 top-2.5 text-[var(--text-2)]">
                <Icon name="search" className="w-4 h-4" />
              </div>
          </div>
          
          {/* Excel Actions */}
          <div className="flex bg-[var(--bg-sunken)] rounded-lg p-0.5 border border-[var(--border-hair)]">
             <button 
                onClick={handleExport}
                className="px-3 py-1.5 text-sm font-medium text-[var(--text-2)] hover:bg-[var(--bg-sunken)] rounded-md transition-colors"
                title={t('common.export_excel')}
             >
               <Icon name="document-text" className="w-4 h-4" />
             </button>
             <button 
                onClick={handleDownloadTemplate}
                className="px-3 py-1.5 text-sm font-medium text-[var(--text-2)] hover:bg-[var(--bg-sunken)] rounded-md transition-colors"
                title={t('common.download_template')}
             >
               <Icon name="plus" className="w-4 h-4 transform rotate-45" />
             </button>
             <label className="px-3 py-1.5 text-sm font-medium text-[var(--text-2)] hover:bg-[var(--bg-sunken)] rounded-md transition-colors cursor-pointer">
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

          <input
            type="month"
            value={deprPeriod}
            max={currentMonthKey()}
            onChange={(e) => setDeprPeriod(e.target.value)}
            title="Месяц начисления амортизации"
            aria-label="Месяц начисления амортизации"
            className="px-3 py-2 bg-[var(--bg-surface)] border border-[var(--border-hair)] rounded-lg text-sm text-[var(--text-1)] outline-none focus:ring-2 focus:ring-[var(--iris)]"
          />
          <button 
            onClick={() => handleRunDepreciation(selectedAssetIds.length > 0 ? selectedAssetIds : undefined)}
            className="flex items-center px-4 py-2 rounded-lg font-medium transition-colors shadow-sm text-white bg-[color:var(--iris)] hover:bg-[var(--iris-hover,#4a5ae8)] whitespace-nowrap"
          >
            <Icon name="calculator" className="w-5 h-5 mr-2" />
            <span className="hidden sm:inline">{t('assets.depreciation')}</span>
          </button>
          <button 
            onClick={() => setIsModalOpen(true)}
            className="flex items-center px-4 py-2 rounded-lg font-medium transition-colors shadow-sm text-white bg-[var(--iris)] hover:bg-[var(--iris-hover,#4a5ae8)] whitespace-nowrap"
          >
            <Icon name="plus" className="w-5 h-5 mr-2" />
            <span className="hidden sm:inline">{t('assets.add')}</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-[var(--bg-surface)] p-4 rounded-xl border border-[var(--border-hair)] shadow-sm">
          <div className="text-[var(--text-2)] text-xs uppercase font-bold mb-1">{t('assets.count')}</div>
          <div className="text-2xl font-bold text-[var(--text-1)]">{assets.length}</div>
        </div>
        <div className="bg-[var(--bg-surface)] p-4 rounded-xl border border-[var(--border-hair)] shadow-sm">
          <div className="text-[var(--text-2)] text-xs uppercase font-bold mb-1">{t('assets.total_book_value')}</div>
          <div className="text-2xl font-bold text-[var(--text-1)]">{formatCurrency(totalBookValue)}</div>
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

      <div className="bg-[var(--bg-surface)] rounded-xl border border-[var(--border-hair)] shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[var(--bg-sunken)]/50 border-b border-[var(--border-hair)] text-[var(--text-2)] text-xs uppercase">
                <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] text-center w-10">
                  <input
                    type="checkbox"
                    checked={areAllSelected(filteredAssets.map((asset) => asset.id))}
                    onChange={(event) => selectAll(filteredAssets.map((asset) => asset.id), event.target.checked)}
                    className="h-4 w-4 rounded border-[var(--border-hair)] text-[var(--iris)] focus:ring-[var(--iris)]"
                    aria-label={t('common.select_all')}
                  />
                </th>
                <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('assets.table.name')}</th>
                <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] text-right">{t('assets.table.cost')}</th>
                <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] text-center">{t('assets.table.life')}</th>
                <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] text-right">{t('assets.table.accumulated')}</th>
                <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] text-right">{t('assets.table.book_value')}</th>
                <th className="py-3 px-4 w-20"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hair)]">
              {filteredAssets.map((asset) => (
                <tr key={asset.id} className="group hover:bg-[var(--bg-sunken)]/30 transition-colors">
                  <td className="py-3 px-4 text-center align-top">
                    <input
                      type="checkbox"
                      checked={isSelected(asset.id)}
                      onChange={(event) => toggleSelection(asset.id, event.target.checked)}
                      className="h-4 w-4 rounded border-[var(--border-hair)] text-[var(--iris)] focus:ring-[var(--iris)]"
                      aria-label={`Select asset ${asset.name}`}
                    />
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-medium text-[var(--text-1)]">{asset.name}</div>
                    <div className="text-xs text-[var(--text-2)]">{asset.serialNumber}</div>
                  </td>
                  <td className="py-3 px-4 text-right text-[var(--text-1)] font-mono text-sm">
                    {formatCurrency(asset.cost)}
                  </td>
                  <td className="py-3 px-4 text-center text-[var(--text-1)] font-mono text-sm">
                    {asset.usefulLifeMonths}
                  </td>
                  <td className="py-3 px-4 text-right text-[var(--amber)] font-mono text-sm">
                    {formatCurrency(asset.accumulatedDepreciation)}
                  </td>
                  <td className="py-3 px-4 text-right font-bold font-mono text-[var(--text-1)]">
                    {formatCurrency(asset.cost - asset.accumulatedDepreciation)}
                  </td>
                  <td className="py-3 px-4" onClick={e => e.stopPropagation()}>
                    <div className="flex items-center justify-end gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button
                        onClick={() => setEditingAsset(asset)}
                        className="p-1.5 rounded text-[var(--text-3)] hover:text-[var(--iris)] hover:bg-[var(--bg-sunken)] transition-colors"
                        title="Редактировать"
                      >
                        <Icon name="pencil" className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDeleteAsset(asset.id)}
                        className="p-1.5 rounded text-[var(--text-3)] hover:text-[var(--coral)] hover:bg-[var(--bg-sunken)] transition-colors"
                        title="Удалить"
                      >
                        <Icon name="trash" className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
               {filteredAssets.length === 0 && (
                <tr><td colSpan={6} className="py-8 text-center text-[var(--text-2)]">{t('assets.empty')}</td></tr>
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

      <Modal
        isOpen={!!editingAsset}
        onClose={() => setEditingAsset(null)}
        title={`Редактировать: ${editingAsset?.name ?? ''}`}
      >
        {editingAsset && (
          <AssetForm
            accounts={accounts}
            initialData={editingAsset}
            onSave={handleUpdateAsset}
            onCancel={() => setEditingAsset(null)}
          />
        )}
      </Modal>

      <Dialog
        open={confirmDialog.open}
        onOpenChange={(open) => !open && setConfirmDialog({ open: false, title: '', description: '', confirmLabel: '', action: null })}
        title={confirmDialog.title}
        description={confirmDialog.description}
      >
        <div className="flex justify-end gap-3 mt-2">
          <button
            onClick={() => setConfirmDialog({ open: false, title: '', description: '', confirmLabel: '', action: null })}
            className="px-4 py-2 rounded-lg text-sm font-medium text-[var(--text-2)] hover:bg-[var(--bg-sunken)] transition-colors"
          >
            {t('common.cancel')}
          </button>
          <button
            onClick={handleConfirm}
            className="px-4 py-2 rounded-lg text-sm font-medium bg-[var(--iris)] text-white hover:opacity-90 transition-opacity"
          >
            {confirmDialog.confirmLabel}
          </button>
        </div>
      </Dialog>
    </div>
  );
};