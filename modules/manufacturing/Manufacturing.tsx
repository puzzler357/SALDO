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

  const getProductName = (id: string) => inventory.find(i => i.id === id)?.name || 'Unknown Item';

  const getStatusColor = (status: WorkOrderStatus) => {
    switch (status) {
      case 'PLANNED': return 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400';
      case 'IN_PROGRESS': return 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300';
      case 'COMPLETED': return 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300';
      case 'CANCELLED': return 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300';
      default: return 'bg-gray-100';
    }
  };

  if (isLoading) {
    return (
      <div className="p-4 md:p-6 space-y-6">
        <div className="flex justify-between items-center">
          <div className="space-y-2">
            <div className="h-8 w-48 bg-gray-200 dark:bg-gray-700 rounded animate-pulse" />
            <div className="h-4 w-64 bg-gray-200 dark:bg-gray-700 rounded animate-pulse" />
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
              className="flex items-center px-4 py-2 rounded-lg font-medium transition-colors shadow-sm text-white bg-primary-500 hover:bg-primary-600"
            >
              <Icon name="plus" className="w-5 h-5 mr-2" />
              <span className="hidden sm:inline">{t('mfg.new_bom')}</span>
            </button>
          )}
          {activeTab === 'wo' && (
            <button 
              onClick={() => setIsWOModalOpen(true)}
              className="flex items-center px-4 py-2 rounded-lg font-medium transition-colors shadow-sm text-white bg-primary-500 hover:bg-primary-600"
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
            activeTab === 'wo' ? 'bg-blue-100 text-blue-700 border-b-2 border-blue-600' : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'
          }`}
        >
          {t('mfg.tab.wo')}
        </button>
        <button
          onClick={() => setActiveTab('run')}
          className={`px-4 py-3 rounded-t-lg text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'run' ? 'bg-blue-100 text-blue-700 border-b-2 border-blue-600' : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'
          }`}
        >
          {t('mfg.tab.run')}
        </button>
        <button
          onClick={() => setActiveTab('bom')}
          className={`px-4 py-3 rounded-t-lg text-sm font-medium border-b-2 transition-colors ${
            activeTab === 'bom' ? 'bg-blue-100 text-blue-700 border-b-2 border-blue-600' : 'text-gray-500 hover:text-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800'
          }`}
        >
          {t('mfg.tab.bom')}
        </button>
      </div>

      {activeTab === 'wo' && (
        <div className="bg-light-card dark:bg-dark-card rounded-xl border border-light-border dark:border-dark-border shadow-sm overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 dark:bg-gray-800/50 text-xs uppercase text-light-textSec dark:text-dark-textSec border-b border-light-border dark:border-dark-border">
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
                <tr key={wo.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/30">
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
                        <button onClick={() => handleWorkOrderAction(wo)} className="text-blue-600 hover:underline">{t('mfg.wo.start')}</button>
                      )}
                      {wo.status === 'IN_PROGRESS' && (
                        <button onClick={() => handleWorkOrderAction(wo)} className="text-green-600 hover:underline font-bold">{t('mfg.produce')}</button>
                      )}
                      {wo.status === 'COMPLETED' && (
                        <span className="text-green-500 text-xs">Done {wo.producedDate}</span>
                      )}
                      {(wo.status === 'PLANNED' || wo.status === 'IN_PROGRESS') && (
                        <button onClick={() => deleteWorkOrder(wo.id)} className="text-red-500 hover:text-red-700 ml-2" title={t('common.delete')}><Icon name="trash" className="w-4 h-4" /></button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {workOrders.length === 0 && (
                <tr><td colSpan={6} className="py-8 text-center text-gray-500">{t('mfg.no_active_orders')}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'bom' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {boms.map(bom => (
            <div key={bom.id} className="bg-light-card dark:bg-dark-card p-6 rounded-xl border border-light-border dark:border-dark-border shadow-sm flex flex-col">
              <div className="flex justify-between items-start mb-4">
                <div>
                  <h3 className="text-lg font-bold text-light-text dark:text-dark-text">{bom.name}</h3>
                  <div className="text-sm text-light-textSec dark:text-dark-textSec mt-1">
                    Product: {getProductName(bom.finishedGoodId)}
                  </div>
                </div>
                <div className="bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300 px-2 py-1 rounded text-xs font-bold">
                  {bom.components.length} {t('mfg.bom.components').toLowerCase().slice(0, 4)}.
                </div>
              </div>

              <div className="flex-1 space-y-2 mb-4">
                <div className="text-xs font-bold uppercase text-gray-500">{t('mfg.bom.components')}:</div>
                {bom.components.map((c, i) => (
                  <div key={i} className="flex justify-between text-sm border-b border-dashed border-gray-200 dark:border-gray-700 py-1 last:border-0">
                    <span className="text-light-text dark:text-dark-text">{getProductName(c.inventoryItemId)}</span>
                    <span className="font-mono text-gray-600 dark:text-gray-400">{c.quantity}</span>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2 mt-auto pt-4 border-t border-light-border dark:border-dark-border">
                <button
                  onClick={() => setProductionBOM(bom)}
                  className="w-full py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg font-medium transition-colors flex items-center justify-center"
                >
                  <Icon name="hammer" className="w-4 h-4 mr-2" />
                  {t('mfg.produce')}
                </button>
                <button
                  onClick={() => { if(confirm(t('common.delete_confirm'))) deleteBOM(bom.id); }}
                  className="p-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors"
                >
                  <Icon name="trash" className="w-5 h-5" />
                </button>
              </div>
            </div>
          ))}
          {boms.length === 0 && (
            <div className="col-span-full py-12 text-center text-gray-500">
              {t('mfg.empty.bom')}
            </div>
          )}
        </div>
      )}

      {activeTab === 'run' && (
        <div className="text-center py-12 text-gray-500">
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