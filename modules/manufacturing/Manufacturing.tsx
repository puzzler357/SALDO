import React, { useState, useEffect } from 'react';
import { useAccounting } from '../../context/AccountingContext';
import { useLanguage } from '../../context/LanguageContext';
import { Icon } from '../../components/Icons';
import { Modal } from '../../components/Modal';
import { BOMForm } from './components/BOMForm';
import { ProductionModal } from './components/ProductionModal';
import { WorkOrderForm } from './components/WorkOrderForm';
import { BillOfMaterials, InventoryItem, WorkOrder, WorkOrderStatus } from '../../types';
import { useNotification } from '../../context/NotificationContext';
import { InventoryDB } from '../../db/helpers';
import { TableSkeleton } from '../../components/Skeletons';
import { BulkSelectionToolbar } from '../../components/BulkSelectionToolbar';
import { useSelectableIds } from '../../hooks/useSelectableIds';

export const Manufacturing: React.FC = () => {
  const { boms, addBOM, deleteBOM, produceItem, accounts, workOrders, addWorkOrder, updateWorkOrder, deleteWorkOrder } = useAccounting();
  const { t } = useLanguage();
  const { notify } = useNotification();
  const [activeTab, setActiveTab] = useState<'run' | 'bom' | 'wo'>('wo');
  
  const [isBOMModalOpen, setIsBOMModalOpen] = useState(false);
  const [isWOModalOpen, setIsWOModalOpen] = useState(false);
  
  const [productionBOM, setProductionBOM] = useState<BillOfMaterials | null>(null);
  const [activeWO, setActiveWO] = useState<WorkOrder | null>(null);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const {
    selectedIds: selectedWorkOrderIds,
    selectedCount: selectedWorkOrderCount,
    clearSelection: clearWorkOrderSelection,
    selectAll: selectAllWorkOrders,
    toggleSelection: toggleWorkOrderSelection,
    removeSelection: removeWorkOrderSelection,
    isSelected: isWorkOrderSelected,
    areAllSelected: areAllWorkOrdersSelected,
  } = useSelectableIds();
  const {
    selectedIds: selectedBomIds,
    selectedCount: selectedBomCount,
    clearSelection: clearBomSelection,
    toggleSelection: toggleBomSelection,
    removeSelection: removeBomSelection,
    isSelected: isBomSelected,
  } = useSelectableIds();

  useEffect(() => {
    const loadInventory = async () => {
      try {
        const items = await InventoryDB.getAll();
        setInventory(items);
      } catch (error) {
        console.error('[Manufacturing] Failed to load inventory:', error);
      } finally {
        setIsLoading(false);
      }
    };
    loadInventory();
  }, [boms]);

  const handleSaveBOM = (data: Omit<BillOfMaterials, 'id'>) => {
    addBOM(data);
    setIsBOMModalOpen(false);
    notify(t('common.save'), 'success');
  };

  const handleSaveWO = (data: Omit<WorkOrder, 'id'>) => {
    addWorkOrder(data);
    setIsWOModalOpen(false);
    notify(t('common.save'), 'success');
  };

  const handleProduce = async (bomId: string, qty: number, srcAccountId: string, tgtAccountId: string, srcWhId: string, tgtWhId: string) => {
    try {
      produceItem(bomId, qty, srcAccountId, tgtAccountId, srcWhId, tgtWhId, activeWO?.id);
      setProductionBOM(null);
      setActiveWO(null);
      notify(t('pos.success'), 'success');
      
      // Reload inventory from Dexie
      const items = await InventoryDB.getAll();
      setInventory(items);
    } catch (e: any) {
      notify(e.message, 'error');
    }
  };

  const handleWorkOrderAction = (wo: WorkOrder) => {
    if (wo.status === 'PLANNED') {
      updateWorkOrder(wo.id, { status: 'IN_PROGRESS' });
      notify('Status: IN PROGRESS', 'info');
    } else if (wo.status === 'IN_PROGRESS') {
      const bom = boms.find(b => b.id === wo.bomId);
      if (bom) {
        setProductionBOM(bom);
        setActiveWO(wo);
      } else {
        notify('Error: BOM not found', 'error');
      }
    }
  };

  const handleBulkDeleteWorkOrders = () => {
    if (selectedWorkOrderIds.length === 0) return;
    if (!confirm(t('common.delete_confirm'))) return;

    selectedWorkOrderIds.forEach((id) => deleteWorkOrder(id));
    clearWorkOrderSelection();
    notify(t('common.delete_success'), 'success');
  };

  const handleBulkDeleteBoms = () => {
    if (selectedBomIds.length === 0) return;
    if (!confirm(t('common.delete_confirm'))) return;

    selectedBomIds.forEach((id) => deleteBOM(id));
    clearBomSelection();
    notify(t('common.delete_success'), 'success');
  };

  const getProductName = (id: string) => inventory.find(i => i.id === id)?.name || 'Unknown Item';

  const getStatusColor = (status: WorkOrderStatus) => {
    switch (status) {
      case 'PLANNED': return 'bg-light-bg text-light-textSec dark:bg-dark-bg dark:text-dark-textSec';
      case 'IN_PROGRESS': return 'bg-[color:var(--iris)]/15 text-[var(--iris)] dark:bg-[color:var(--iris)]/30 dark:text-[var(--iris)]';
      case 'COMPLETED': return 'bg-[color:var(--mint)]/15 text-[var(--mint)] dark:bg-[color:var(--mint)]/30 dark:text-[var(--mint)]';
      case 'CANCELLED': return 'bg-[color:var(--coral)]/15 text-[var(--coral)] dark:bg-[color:var(--coral)]/30 dark:text-[var(--coral)]';
      default: return 'bg-light-bg dark:bg-dark-bg';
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
          <h1 className="text-2xl font-bold text-light-text dark:text-dark-text">{t('mfg.title')}</h1>
          <p className="text-light-textSec dark:text-dark-textSec text-sm">{t('mfg.subtitle')}</p>
        </div>
        <div className="flex gap-2">
          {activeTab === 'bom' && (
            <button 
              onClick={() => setIsBOMModalOpen(true)}
              className="flex items-center px-4 py-2 rounded-lg font-medium transition-colors shadow-sm text-white bg-primary hover:bg-[color:var(--iris)]/85"
            >
              <Icon name="plus" className="w-5 h-5 mr-2" />
              <span className="hidden sm:inline">{t('mfg.new_bom')}</span>
            </button>
          )}
          {activeTab === 'wo' && (
            <button 
              onClick={() => setIsWOModalOpen(true)}
              className="flex items-center px-4 py-2 rounded-lg font-medium transition-colors shadow-sm text-white bg-primary hover:bg-[color:var(--iris)]/85"
            >
              <Icon name="plus" className="w-5 h-5 mr-2" />
              <span className="hidden sm:inline">{t('mfg.new_wo')}</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex space-x-2 border-b border-light-border dark:border-dark-border">
        <button
          onClick={() => setActiveTab('wo')}
          className={`px-4 py-3 rounded-t-lg text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'wo' ? 'bg-[color:var(--iris)]/15 text-[var(--iris)] border-b-2 border-[color:var(--iris)]' : 'text-light-textSec dark:text-dark-textSec hover:text-light-text dark:hover:text-dark-text hover:bg-light-bg dark:hover:bg-dark-bg'
          }`}
        >
          {t('mfg.tab.wo')}
        </button>
        <button
          onClick={() => setActiveTab('run')}
          className={`px-4 py-3 rounded-t-lg text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'run' ? 'bg-[color:var(--iris)]/15 text-[var(--iris)] border-b-2 border-[color:var(--iris)]' : 'text-light-textSec dark:text-dark-textSec hover:text-light-text dark:hover:text-dark-text hover:bg-light-bg dark:hover:bg-dark-bg'
          }`}
        >
          {t('mfg.tab.run')}
        </button>
        <button
          onClick={() => setActiveTab('bom')}
          className={`px-4 py-3 rounded-t-lg text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'bom' ? 'bg-[color:var(--iris)]/15 text-[var(--iris)] border-b-2 border-[color:var(--iris)]' : 'text-light-textSec dark:text-dark-textSec hover:text-light-text dark:hover:text-dark-text hover:bg-light-bg dark:hover:bg-dark-bg'
          }`}
        >
          {t('mfg.tab.bom')}
        </button>
      </div>

      {activeTab === 'wo' && (
        <div className="space-y-3">
          <BulkSelectionToolbar
            selectedCount={selectedWorkOrderCount}
            primaryActionLabel={t('common.delete_selected')}
            onPrimaryAction={handleBulkDeleteWorkOrders}
            secondaryActionLabel={t('common.clear')}
            onSecondaryAction={clearWorkOrderSelection}
            selectedLabel={t('common.selected')}
            showInput={false}
          />

          <div className="bg-light-card dark:bg-dark-card rounded-xl border border-light-border dark:border-dark-border shadow-sm overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-light-bg dark:bg-dark-bg/50 text-xs uppercase text-light-textSec dark:text-dark-textSec border-b border-light-border dark:border-dark-border">
                <th className="py-3 px-4 text-center w-10">
                  <input
                    type="checkbox"
                    checked={areAllWorkOrdersSelected(workOrders.map((wo) => wo.id))}
                    onChange={(event) => selectAllWorkOrders(workOrders.map((wo) => wo.id), event.target.checked)}
                    className="h-4 w-4 rounded border-light-border text-[var(--iris)] focus:ring-[var(--iris)]"
                    aria-label={t('common.select_all')}
                  />
                </th>
                <th className="py-3 px-4">{t('invoices.table.number')}</th>
                <th className="py-3 px-4">{t('mfg.table.product_recipe')}</th>
                <th className="py-3 px-4 text-center">{t('common.quantity')}</th>
                <th className="py-3 px-4">{t('mfg.table.due')}</th>
                <th className="py-3 px-4 text-center">{t('common.status')}</th>
                <th className="py-3 px-4 text-center">{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-border dark:divide-dark-border text-sm">
              {workOrders.map(wo => (
                <tr key={wo.id} className="hover:bg-light-bg dark:hover:bg-dark-bg/30 transition-colors">
                  <td className="py-3 px-4 text-center align-top">
                    <input
                      type="checkbox"
                      checked={isWorkOrderSelected(wo.id)}
                      onChange={(event) => toggleWorkOrderSelection(wo.id, event.target.checked)}
                      className="h-4 w-4 rounded border-light-border text-[var(--iris)] focus:ring-[var(--iris)]"
                      aria-label={`Select work order ${wo.number}`}
                    />
                  </td>
                  <td className="py-3 px-4 font-mono text-light-text dark:text-dark-text font-bold">{wo.number}</td>
                  <td className="py-3 px-4 text-light-text dark:text-dark-text">{wo.bomName}</td>
                  <td className="py-3 px-4 text-center">{wo.quantity}</td>
                  <td className="py-3 px-4 text-light-textSec dark:text-dark-textSec">{new Date(wo.dueDate).toLocaleDateString()}</td>
                  <td className="py-3 px-4 text-center">
                    <span className={`px-2 py-1 rounded text-xs font-bold ${getStatusColor(wo.status)}`}>
                      {wo.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-center">
                    <div className="flex justify-center gap-2">
                      {wo.status === 'PLANNED' && (
                        <button onClick={() => handleWorkOrderAction(wo)} className="text-[var(--iris)] hover:underline">{t('mfg.wo.start')}</button>
                      )}
                      {wo.status === 'IN_PROGRESS' && (
                        <button onClick={() => handleWorkOrderAction(wo)} className="text-[var(--mint)] hover:underline font-bold">{t('mfg.produce')}</button>
                      )}
                      {wo.status === 'COMPLETED' && (
                        <span className="text-[var(--mint)] text-xs">Done {wo.producedDate}</span>
                      )}
                      {(wo.status === 'PLANNED' || wo.status === 'IN_PROGRESS') && (
                        <button
                          onClick={() => {
                            deleteWorkOrder(wo.id);
                            removeWorkOrderSelection(wo.id);
                          }}
                          className="text-[var(--coral)] hover:text-[color:var(--coral)]/80 ml-2"
                          title={t('common.delete')}
                        >
                          <Icon name="trash" className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {workOrders.length === 0 && (
                <tr><td colSpan={7} className="py-8 text-center text-light-textSec dark:text-dark-textSec">{t('mfg.no_active_orders')}</td></tr>
              )}
            </tbody>
          </table>
          </div>
        </div>
      )}

      {activeTab === 'bom' && (
        <div className="space-y-3">
          <BulkSelectionToolbar
            selectedCount={selectedBomCount}
            primaryActionLabel={t('common.delete_selected')}
            onPrimaryAction={handleBulkDeleteBoms}
            secondaryActionLabel={t('common.clear')}
            onSecondaryAction={clearBomSelection}
            selectedLabel={t('common.selected')}
            showInput={false}
          />

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {boms.map(bom => (
            <div key={bom.id} className="bg-light-card dark:bg-dark-card p-6 rounded-xl border border-light-border dark:border-dark-border shadow-sm flex flex-col">
              <label className="mb-3 inline-flex items-center gap-2 text-xs font-medium text-light-textSec dark:text-dark-textSec">
                <input
                  type="checkbox"
                  checked={isBomSelected(bom.id)}
                  onChange={(event) => toggleBomSelection(bom.id, event.target.checked)}
                  className="h-4 w-4 rounded border-light-border text-[var(--iris)] focus:ring-[var(--iris)]"
                  aria-label={`Select BOM ${bom.name}`}
                />
                <span>{t('common.select')}</span>
              </label>

              <div className="flex justify-between items-start mb-4">
                <div>
                  <h3 className="text-lg font-bold text-light-text dark:text-dark-text">{bom.name}</h3>
                  <div className="text-sm text-light-textSec dark:text-dark-textSec mt-1">
                    Product: {getProductName(bom.finishedGoodId)}
                  </div>
                </div>
                <div className="bg-[color:var(--iris)]/12 dark:bg-[color:var(--iris)]/20 text-[var(--iris)] dark:text-[var(--iris)] px-2 py-1 rounded text-xs font-bold">
                  {bom.components.length} {t('mfg.bom.components').toLowerCase().slice(0, 4)}.
                </div>
              </div>

              <div className="flex-1 space-y-2 mb-4">
                <div className="text-xs font-bold uppercase text-light-textSec dark:text-dark-textSec">{t('mfg.bom.components')}:</div>
                {bom.components.map((c, i) => (
                  <div key={i} className="flex justify-between text-sm border-b border-dashed border-light-border dark:border-dark-border py-1 last:border-0">
                    <span className="text-light-text dark:text-dark-text">{getProductName(c.inventoryItemId)}</span>
                    <span className="font-mono text-light-textSec dark:text-dark-textSec">{c.quantity}</span>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2 mt-auto pt-4 border-t border-light-border dark:border-dark-border">
                <button
                  onClick={() => setProductionBOM(bom)}
                  className="w-full py-2 bg-[color:var(--mint)] hover:bg-[color:var(--mint)]/85 text-white rounded-lg font-medium transition-colors flex items-center justify-center"
                >
                  <Icon name="hammer" className="w-4 h-4 mr-2" />
                  {t('mfg.produce')}
                </button>
                <button
                  onClick={() => {
                    if (confirm(t('common.delete_confirm'))) {
                      deleteBOM(bom.id);
                      removeBomSelection(bom.id);
                    }
                  }}
                  className="p-2 text-[var(--coral)] hover:bg-[color:var(--coral)]/12 dark:hover:bg-[color:var(--coral)]/20 rounded-lg transition-colors"
                >
                  <Icon name="trash" className="w-5 h-5" />
                </button>
              </div>
            </div>
          ))}
          {boms.length === 0 && (
            <div className="col-span-full py-12 text-center text-light-textSec dark:text-dark-textSec">
              {t('mfg.empty.bom')}
            </div>
          )}
          </div>
        </div>
      )}

      {activeTab === 'run' && (
        <div className="text-center py-12 text-light-textSec dark:text-dark-textSec">
          {t('mfg.empty.instruction')}
        </div>
      )}

      <Modal
        isOpen={isBOMModalOpen}
        onClose={() => setIsBOMModalOpen(false)}
        title={t('mfg.new_bom')}
      >
        <BOMForm onSave={handleSaveBOM} onCancel={() => setIsBOMModalOpen(false)} />
      </Modal>

      <Modal
        isOpen={isWOModalOpen}
        onClose={() => setIsWOModalOpen(false)}
        title={t('mfg.new_wo')}
      >
        <WorkOrderForm boms={boms} onSave={handleSaveWO} onCancel={() => setIsWOModalOpen(false)} />
      </Modal>

      <Modal
        isOpen={!!productionBOM}
        onClose={() => { setProductionBOM(null); setActiveWO(null); }}
        title={activeWO ? `${t('mfg.produce')} ${activeWO.number}` : t('mfg.produce')}
      >
        {productionBOM && (
          <ProductionModal 
            bom={productionBOM} 
            accounts={accounts} 
            inventory={inventory}
            onProduce={handleProduce} 
            onCancel={() => { setProductionBOM(null); setActiveWO(null); }} 
          />
        )}
      </Modal>
    </div>
  );
};