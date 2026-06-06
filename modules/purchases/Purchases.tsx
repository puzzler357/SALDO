import React, { useEffect, useState } from 'react';
import { useAccounting } from '../../context/AccountingContext';
import { useLanguage } from '../../context/LanguageContext';
import { Bill, PurchaseOrder } from '../../types';
import { formatCurrency } from '../../utils/formatters';
import { Icon } from '../../components/Icons';
import { Sheet } from '../../components/Sheet';
import { Input } from '../../components/Input';
import { Button, IconButton } from '../../components/Button';
import { BillForm } from './components/BillForm';
import { PurchaseOrderForm } from './components/PurchaseOrderForm';
import { PaymentModal } from '../invoices/components/PaymentModal';
import { BillPaper } from './components/BillPaper';
import { useNotification } from '../../context/NotificationContext';
import { SupplyChainGraph } from './components/SupplyChainGraph';
import { BulkSelectionToolbar } from '../../components/BulkSelectionToolbar';
import { useSelectableIds } from '../../hooks/useSelectableIds';
import { useTransientTaskCue } from '../../hooks/useTransientTaskCue';
import { useDockTaskIntent } from '../../hooks/useDockTaskIntent';
import { useTaskIntentLabel } from '../../hooks/useTaskIntentLabel';
import { TaskCueChip } from '../../components/layout/TaskCueChip';
import { BILLS_TO_PAY_INTENT, PO_TO_CONVERT_INTENT } from '../../utils/taskIntents';
import { AppShell } from '../../components/layout/AppShell';
import NavRail from '../../components/layout/NavRail';
import HeaderRail from '../../components/layout/HeaderRail';
import TasksDock from '../../components/layout/TasksDock';
import { EntityList } from '../../components/layout/EntityList';
import { DetailCanvas } from '../../components/layout/DetailCanvas';
import InspectorPanel from '../../components/layout/InspectorPanel';

export const Purchases: React.FC = () => {
  const taskIntent = useDockTaskIntent();
  const taskHintLabel = useTaskIntentLabel(taskIntent);
  const { bills, purchaseOrders, addBill, postBill, payBill, addPurchaseOrder, convertPOtoBill, deletePurchaseOrder, contacts, accounts, settings } = useAccounting();
  const { t } = useLanguage();
  const { notify } = useNotification();
  
  const [activeTab, setActiveTab] = useState<'bills' | 'orders'>('bills');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isPOModalOpen, setIsPOModalOpen] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [selectedBill, setSelectedBill] = useState<Bill | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showGraph, setShowGraph] = useState(false);
  const [billsStatusFilter, setBillsStatusFilter] = useState<'ALL' | 'POSTED'>('ALL');
  const [ordersStatusFilter, setOrdersStatusFilter] = useState<'ALL' | 'SENT'>('ALL');
  const {
    isVisible: showTaskHint,
    isExiting: isTaskHintExiting,
    trigger: triggerTaskHint,
  } = useTransientTaskCue({ visibleMs: 5000, exitLeadMs: 300 });
  const {
    selectedIds: selectedPOIds,
    selectedCount,
    clearSelection,
    selectAll,
    toggleSelection,
    removeSelection,
    isSelected,
    areAllSelected,
  } = useSelectableIds();

  useEffect(() => {
    if (taskIntent === BILLS_TO_PAY_INTENT) {
      setActiveTab('bills');
      setBillsStatusFilter('POSTED');
      setOrdersStatusFilter('ALL');
      triggerTaskHint();
    }

    if (taskIntent === PO_TO_CONVERT_INTENT) {
      setActiveTab('orders');
      setOrdersStatusFilter('SENT');
      setBillsStatusFilter('ALL');
      triggerTaskHint();
    }
  }, [taskIntent, triggerTaskHint]);

  const filteredBills = bills.filter(b => {
    const matchesSearch =
      b.supplierName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      b.number.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = billsStatusFilter === 'ALL' || b.status === billsStatusFilter;
    return matchesSearch && matchesStatus;
  });

  const filteredPOs = purchaseOrders.filter(p => {
    const matchesSearch =
      p.supplierName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.number.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = ordersStatusFilter === 'ALL' || p.status === ordersStatusFilter;
    return matchesSearch && matchesStatus;
  });

  const handleSaveBill = (data: Omit<Bill, 'id' | 'status'>) => {
    addBill(data);
    setIsModalOpen(false);
    notify(t('purchases.bill_created'), 'success');
  };

  const handleSavePO = (data: Omit<PurchaseOrder, 'id'>) => {
    addPurchaseOrder(data);
    setIsPOModalOpen(false);
    notify(t('purchases.po_created'), 'success');
  };

  const handlePost = (id: string) => {
    if (confirm(t('purchases.confirm_post'))) {
      try {
        postBill(id);
        notify(t('purchases.bill_posted'), 'success');
      } catch (e: any) {
        notify(e.message, 'error');
      }
    }
  };

  const handleConvertPO = (id: string) => {
    if (confirm(t('purchases.confirm_convert'))) {
      try {
        convertPOtoBill(id);
        notify(t('purchases.po_converted'), 'success');
        setActiveTab('bills');
      } catch (e: any) {
        notify(e.message, 'error');
      }
    }
  };

  const handleBulkDeletePOs = () => {
    if (selectedPOIds.length === 0) return;
    if (!confirm(t('common.delete_confirm'))) return;

    selectedPOIds.forEach((id) => deletePurchaseOrder(id));
    clearSelection();
    notify(t('common.delete_success'), 'success');
  };

  const handlePaymentClick = (bill: Bill) => {
    setSelectedBill(bill);
    setIsPaymentModalOpen(true);
  };

  const handlePrintClick = (bill: Bill) => {
    setSelectedBill(bill);
    setIsPrintModalOpen(true);
  };

  const handlePaymentConfirm = (data: { date: string; amount: number; accountId: string }) => {
    if (!selectedBill) return;
    try {
      payBill(selectedBill.id, data);
      notify(t('purchases.payment_success'), 'success');
      setIsPaymentModalOpen(false);
    } catch (e: any) {
      notify(e.message, 'error');
    }
  };

  const executePrint = () => {
    window.print();
  };

  const getStatusStyle = (status: string) => {
    switch (status) {
      case 'DRAFT': return 'bg-[color:rgba(119,128,160,0.14)] text-[var(--text-2)]';
      case 'POSTED': return 'bg-[color:rgba(255,159,67,0.14)] text-[var(--coral)]';
      case 'PAID': return 'bg-[color:rgba(50,178,130,0.14)] text-[var(--mint)]';
      case 'SENT': return 'bg-[color:rgba(91,107,255,0.14)] text-[var(--iris)]';
      case 'CLOSED': return 'bg-[color:rgba(119,128,160,0.18)] text-[var(--text-3)] line-through';
      default: return 'bg-[color:rgba(119,128,160,0.14)] text-[var(--text-2)]';
    }
  };

  return (
    <AppShell>
      <NavRail activeModule="purchases" />
      <HeaderRail title={t('purchases.title')} />
      <TasksDock module="purchases" />
      <div className="flex flex-1 min-h-0">
        <EntityList
          title={activeTab === 'bills' ? t('purchases.tab.bills') : t('purchases.tab.orders')}
          count={activeTab === 'bills' ? filteredBills.length : filteredPOs.length}
          onCreate={activeTab === 'bills' ? () => setIsModalOpen(true) : () => setIsPOModalOpen(true)}
          searchValue={searchQuery}
          onSearch={setSearchQuery}
          filters={activeTab === 'bills' ? [t('common.all'), 'POSTED'] : [t('common.all'), 'SENT']}
          selectedFilter={activeTab === 'bills' ? billsStatusFilter : ordersStatusFilter}
          onFilter={activeTab === 'bills' ? setBillsStatusFilter : setOrdersStatusFilter}
          items={activeTab === 'bills' ? filteredBills : filteredPOs}
          selectedId={activeTab === 'bills' ? undefined : selectedPOIds[0]}
          onSelect={activeTab === 'bills' ? setSelectedBill : (id) => toggleSelection(id, !isSelected(id))}
          density="regular"
          renderItem={(item) => (
            activeTab === 'bills' ? (
              <div className="flex items-center gap-2 w-full">
                <span className="font-mono text-xs text-[var(--text-2)]">{item.number}</span>
                <span className="font-medium text-[var(--text-1)]">{item.supplierName}</span>
                <span className="text-xs text-[var(--text-3)]">{new Date(item.dueDate).toLocaleDateString()}</span>
                <span className="font-bold text-right">{formatCurrency(item.total)}</span>
                <span className={`px-2 py-1 rounded text-xs font-bold ${getStatusStyle(item.status)}`}>{item.status}</span>
              </div>
            ) : (
              <div className="flex items-center gap-2 w-full">
                <input type="checkbox" checked={isSelected(item.id)} onChange={() => toggleSelection(item.id, !isSelected(item.id))} />
                <span className="font-mono text-xs text-[var(--text-2)]">{item.number}</span>
                <span className="font-medium text-[var(--text-1)]">{item.supplierName}</span>
                <span className="text-xs text-[var(--text-3)]">{new Date(item.expectedDate).toLocaleDateString()}</span>
                <span className="font-bold text-right">{formatCurrency(item.total)}</span>
                <span className={`px-2 py-1 rounded text-xs font-bold ${getStatusStyle(item.status)}`}>{item.status}</span>
              </div>
            )
          )}
        />
        <DetailCanvas>
          {/* Детализация выбранного счета/заказа, BillPaper, действия, история */}
          {selectedBill ? (
            <BillPaper bill={selectedBill} settings={settings} />
          ) : (
            <div className="flex flex-col items-center justify-center h-full text-[var(--text-2)]">{t('purchases.select_bill')}</div>
          )}
        </DetailCanvas>
        <InspectorPanel>
          {/* Метаданные, вложения, история изменений, CoPilotCard — TODO */}
        </InspectorPanel>
      </div>

      {/* Sheets (модальные окна) */}
      <Sheet
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={t('purchases.add')}
      >
        <BillForm 
          onSave={handleSaveBill} 
          onCancel={() => setIsModalOpen(false)} 
          contacts={contacts}
          accounts={accounts}
        />
      </Sheet>
      <Sheet
        isOpen={isPOModalOpen}
        onClose={() => setIsPOModalOpen(false)}
        title={t('purchases.po.add')}
      >
        <PurchaseOrderForm 
          onSave={handleSavePO} 
          onCancel={() => setIsPOModalOpen(false)} 
          contacts={contacts}
        />
      </Sheet>
      <Sheet
        isOpen={isPaymentModalOpen}
        onClose={() => setIsPaymentModalOpen(false)}
        title={t('purchases.pay_bill')}
      >
        {selectedBill && (
           <PaymentModal
            invoice={selectedBill as any} 
            accounts={accounts}
            onConfirm={handlePaymentConfirm}
            onCancel={() => setIsPaymentModalOpen(false)}
            type="OUTGOING"
          />
        )}
      </Sheet>
      <Sheet
        isOpen={isPrintModalOpen}
        onClose={() => setIsPrintModalOpen(false)}
        title={t('common.view')}
        size="lg"
      >
        {selectedBill && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-hair)] bg-[var(--bg-sunken)] px-4 py-3">
              <div>
                <p className="text-sm font-medium text-[var(--text-1)]">{selectedBill.number}</p>
                <p className="text-xs text-[var(--text-3)]">{selectedBill.supplierName}</p>
              </div>
              <Button onClick={executePrint} icon="document-text" variant="primary">
                {t('common.print')}
              </Button>
            </div>
            <div className="overflow-auto rounded-2xl border border-[var(--border-hair)] bg-[var(--bg-surface)] p-4 shadow-glass">
              <div className="mx-auto w-fit shadow-lg">
                <BillPaper bill={selectedBill} settings={settings} />
              </div>
            </div>
          </div>
        )}
      </Sheet>
    </AppShell>
  );
};

