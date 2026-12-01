import React, { useEffect, useState } from 'react';
import { useAccounting } from '../../context/AccountingContext';
import { useLanguage } from '../../context/LanguageContext';
import { Bill, PurchaseOrder } from '../../types';
import { formatCurrency } from '../../utils/formatters';
import { Icon } from '../../components/Icons';
import { Sheet } from '../../components/Sheet';
import { Button } from '../../components/Button';
import { BillForm } from './components/BillForm';
import { PurchaseOrderForm } from './components/PurchaseOrderForm';
import { PaymentModal } from '../invoices/components/PaymentModal';
import { BillPaper } from './components/BillPaper';
import { useNotification } from '../../context/NotificationContext';
import { BulkSelectionToolbar } from '../../components/BulkSelectionToolbar';
import { useSelectableIds } from '../../hooks/useSelectableIds';
import { Dialog } from '../../components/primitives/Dialog';
import { useTransientTaskCue } from '../../hooks/useTransientTaskCue';
import { useDockTaskIntent } from '../../hooks/useDockTaskIntent';
import { useTaskIntentLabel } from '../../hooks/useTaskIntentLabel';
import { TaskCueChip } from '../../components/layout/TaskCueChip';
import { BILLS_TO_PAY_INTENT, PO_TO_CONVERT_INTENT } from '../../utils/taskIntents';
import { formatISODate } from '../../utils/dates';

type MainTab = 'bills' | 'orders';
type BillStatus = 'ALL' | 'DRAFT' | 'POSTED' | 'PAID' | 'VOID';
type OrderStatus = 'ALL' | 'SENT' | 'CLOSED';

export const Purchases: React.FC = () => {
  const taskIntent = useDockTaskIntent();
  const taskHintLabel = useTaskIntentLabel(taskIntent);
  const {
    bills, purchaseOrders, addBill, postBill, payBill, getBillBalanceDue, voidBill, deleteBill,
    addPurchaseOrder, updatePurchaseOrder, convertPOtoBill, deletePurchaseOrder,
    contacts, accounts, settings,
  } = useAccounting();
  const { t } = useLanguage();
  const { notify } = useNotification();

  const [activeTab, setActiveTab] = useState<MainTab>('bills');
  const [billStatus, setBillStatus] = useState<BillStatus>('ALL');
  const [orderStatus, setOrderStatus] = useState<OrderStatus>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDialog, setConfirmDialog] = useState<{ open: boolean; message: string; action: (() => void) | null }>({ open: false, message: '', action: null });

  const openConfirm = (message: string, action: () => void) => {
    setConfirmDialog({ open: true, message, action });
  };

  const handleConfirm = () => {
    confirmDialog.action?.();
    setConfirmDialog({ open: false, message: '', action: null });
  };
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isPOModalOpen, setIsPOModalOpen] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [selectedBill, setSelectedBill] = useState<Bill | null>(null);

  const {
    isVisible: showTaskHint,
    isExiting: isTaskHintExiting,
    trigger: triggerTaskHint,
  } = useTransientTaskCue({ visibleMs: 5000, exitLeadMs: 300 });

  const {
    selectedIds: selectedPOIds,
    selectedCount,
    clearSelection,
    toggleSelection,
    isSelected,
    areAllSelected,
    selectAll,
  } = useSelectableIds();

  useEffect(() => {
    if (taskIntent === BILLS_TO_PAY_INTENT) {
      setActiveTab('bills');
      setBillStatus('POSTED');
      triggerTaskHint();
    }
    if (taskIntent === PO_TO_CONVERT_INTENT) {
      setActiveTab('orders');
      setOrderStatus('SENT');
      triggerTaskHint();
    }
  }, [taskIntent, triggerTaskHint]);

  const filteredBills = bills.filter(b => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      b.supplierName.toLowerCase().includes(q) ||
      b.number.toLowerCase().includes(q);
    const matchesStatus = billStatus === 'ALL' || b.status === billStatus;
    return matchesSearch && matchesStatus;
  });

  const filteredPOs = purchaseOrders.filter(p => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      p.supplierName.toLowerCase().includes(q) ||
      p.number.toLowerCase().includes(q);
    const matchesStatus = orderStatus === 'ALL' || p.status === orderStatus;
    return matchesSearch && matchesStatus;
  });

  const handleSaveBill = (data: Omit<Bill, 'id' | 'status'>) => {
    try {
      addBill(data); // отклоняет повтор номера
    } catch (e: any) {
      notify(e.message, 'error');
      return;
    }
    setIsModalOpen(false);
    notify(t('purchases.bill_created'), 'success');
  };

  const handleSavePO = (data: Omit<PurchaseOrder, 'id'>) => {
    try {
      addPurchaseOrder(data); // отклоняет повтор номера
    } catch (e: any) {
      notify(e.message, 'error');
      return;
    }
    setIsPOModalOpen(false);
    notify(t('purchases.po_created'), 'success');
  };

  const handlePost = (id: string) => {
    openConfirm(t('purchases.confirm_post'), () => {
      try {
        postBill(id);
        notify(t('purchases.bill_posted'), 'success');
      } catch (e: any) {
        notify(e.message, 'error');
      }
    });
  };

  const handleConvertPO = (id: string) => {
    openConfirm(t('purchases.confirm_convert'), () => {
      try {
        convertPOtoBill(id);
        notify(t('purchases.po_converted'), 'success');
        setActiveTab('bills');
      } catch (e: any) {
        notify(e.message, 'error');
      }
    });
  };

  const handleBulkDeletePOs = () => {
    if (selectedPOIds.length === 0) return;
    openConfirm(t('common.delete_confirm'), () => {
      selectedPOIds.forEach((id) => deletePurchaseOrder(id));
      clearSelection();
      notify(t('common.delete_success'), 'success');
    });
  };

  const handleVoidBill = (id: string) => {
    openConfirm(t('purchases.confirm_void'), () => {
      try {
        voidBill(id);
        notify(t('purchases.voided'), 'success');
      } catch (e: any) {
        notify(e.message, 'error');
      }
    });
  };

  // Удаление отклоняется, пока у счёта есть действующие проводки, поэтому
  // ошибку надо показать, а не проглотить.
  const handleDeleteBill = (id: string) => {
    openConfirm(t('purchases.delete_confirm'), () => {
      try {
        deleteBill(id);
        notify(t('purchases.deleted'), 'success');
      } catch (e: any) {
        notify(e.message, 'error');
      }
    });
  };

  const handleBulkDeleteBills = () => {
    const selectedBills = filteredBills.filter(b => selectedPOIds.includes(b.id));
    if (selectedBills.length === 0) {
      notify(t('common.no_invoices_selected'), 'warning');
      return;
    }
    openConfirm(t('purchases.delete_confirm'), () => {
      const blocked: string[] = [];
      selectedBills.forEach(b => {
        try {
          deleteBill(b.id);
        } catch {
          blocked.push(b.number);
        }
      });
      clearSelection();
      if (blocked.length) {
        notify(`${t('error.document_has_entries')} (${blocked.join(', ')})`, 'error');
      } else {
        notify(t('purchases.deleted'), 'success');
      }
    });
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
      const due = getBillBalanceDue(selectedBill.id);
      payBill(selectedBill.id, data);
      const left = Math.max(0, Math.round((due - data.amount) * 100) / 100);
      notify(left > 0 ? t('payment.partial_success', { due: left.toFixed(2) }) : t('purchases.payment_success'), 'success');
      setIsPaymentModalOpen(false);
    } catch (e: any) {
      notify(e.message, 'error');
    }
  };

  const executePrint = () => window.print();

  const getStatusStyle = (status: string) => {
    switch (status) {
      case 'DRAFT':  return 'bg-[color:rgba(119,128,160,0.14)] text-[var(--text-2)]';
      case 'POSTED': return 'bg-[color:rgba(255,159,67,0.14)] text-[var(--coral)]';
      case 'PAID':   return 'bg-[color:rgba(50,178,130,0.14)] text-[var(--mint)]';
      case 'SENT':   return 'bg-[color:rgba(91,107,255,0.14)] text-[var(--iris)]';
      case 'CLOSED': return 'bg-[color:rgba(119,128,160,0.18)] text-[var(--text-3)]';
      case 'VOID':   return 'bg-[color:var(--coral)]/15 text-[var(--coral)] line-through';
      default:       return 'bg-[color:rgba(119,128,160,0.14)] text-[var(--text-2)]';
    }
  };

  const getStatusLabel = (status: string) => {
    const map: Record<string, string> = {
      DRAFT: t('invoices.status.draft'),
      POSTED: t('invoices.status.posted'),
      PAID: t('invoices.status.paid'),
      SENT: t('purchases.status.sent') || 'Отправлен',
      CLOSED: t('purchases.status.closed') || 'Закрыт',
      VOID: t('invoices.status.void'),
    };
    return map[status] || status;
  };

  const billTabs: { key: BillStatus; label: string }[] = [
    { key: 'ALL',    label: t('common.all') },
    { key: 'DRAFT',  label: t('invoices.status.draft') },
    { key: 'POSTED', label: t('invoices.status.posted') },
    { key: 'PAID',   label: t('invoices.status.paid') },
    { key: 'VOID',   label: t('invoices.status.void') },
  ];

  const orderTabs: { key: OrderStatus; label: string }[] = [
    { key: 'ALL',    label: t('common.all') },
    { key: 'SENT',   label: t('purchases.status.sent') || 'Отправлен' },
    { key: 'CLOSED', label: t('purchases.status.closed') || 'Закрыт' },
  ];

  const billCounts: Record<BillStatus, number> = {
    ALL:    bills.length,
    DRAFT:  bills.filter(b => b.status === 'DRAFT').length,
    POSTED: bills.filter(b => b.status === 'POSTED').length,
    PAID:   bills.filter(b => b.status === 'PAID').length,
    VOID:   bills.filter(b => b.status === 'VOID').length,
  };

  const orderCounts: Record<OrderStatus, number> = {
    ALL:    purchaseOrders.length,
    SENT:   purchaseOrders.filter(p => p.status === 'SENT').length,
    CLOSED: purchaseOrders.filter(p => p.status === 'CLOSED').length,
  };

  return (
    <>
      <div className="p-4 md:p-6 space-y-6">
        {/* Заголовок */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[var(--text-1)]">{t('nav.purchases')}</h1>
            <p className="mt-1 text-sm text-[var(--text-2)]">
              {t('purchases.subtitle') || 'Счета поставщиков и заказы на закупку'}
            </p>
          </div>
          <button
            onClick={() => activeTab === 'bills' ? setIsModalOpen(true) : setIsPOModalOpen(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white bg-[var(--iris)] hover:bg-[var(--iris-hover,#4a5ae8)] transition-colors shadow-sm shrink-0"
          >
            <Icon name="plus" className="w-4 h-4" />
            <span className="hidden sm:inline">
              {activeTab === 'bills' ? t('purchases.add') : t('purchases.po.add')}
            </span>
          </button>
        </div>

        {/* Главные табы + поиск */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          {/* Главные табы Счета / Заказы */}
          <div className="flex border-b border-[var(--border-hair)]">
            {([
              { key: 'bills' as MainTab, label: t('purchases.tab.bills') },
              { key: 'orders' as MainTab, label: t('purchases.tab.orders') },
            ]).map(({ key, label }) => (
              <button
                key={key}
                onClick={() => setActiveTab(key)}
                className={`px-5 py-2 text-sm font-semibold border-b-2 transition-colors ${
                  activeTab === key
                    ? 'border-[var(--iris)] text-[var(--iris)]'
                    : 'border-transparent text-[var(--text-2)] hover:text-[var(--text-1)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {/* Поиск */}
          <div className="relative sm:ml-auto">
            <Icon name="search" className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-3)]" />
            <input
              type="text"
              placeholder={t('common.search')}
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="pl-9 pr-3 py-2 rounded-lg border border-[var(--border-hair)] bg-[var(--bg-canvas)] text-sm text-[var(--text-1)] placeholder:text-[var(--text-3)] focus:outline-none focus:border-[var(--iris)] transition-colors w-full sm:w-60"
            />
          </div>
        </div>

        {/* Статус-фильтры */}
        <div className="flex items-center gap-2 flex-wrap">
          {showTaskHint && taskHintLabel && (
            <TaskCueChip
              label={taskHintLabel}
              isExiting={isTaskHintExiting}
            />
          )}
          {activeTab === 'bills'
            ? billTabs.map(({ key, label }) => (
                <button
                  key={key}
                  onClick={() => setBillStatus(key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                    billStatus === key
                      ? 'bg-[color:rgba(91,107,255,0.15)] text-[var(--iris)]'
                      : 'bg-[var(--bg-sunken)] text-[var(--text-2)] hover:text-[var(--text-1)]'
                  }`}
                >
                  {label}
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                    billStatus === key ? 'bg-[var(--iris)] text-white' : 'bg-[var(--bg-canvas)] text-[var(--text-3)]'
                  }`}>{billCounts[key]}</span>
                </button>
              ))
            : orderTabs.map(({ key, label }) => (
                <button
                  key={key}
                  onClick={() => setOrderStatus(key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                    orderStatus === key
                      ? 'bg-[color:rgba(91,107,255,0.15)] text-[var(--iris)]'
                      : 'bg-[var(--bg-sunken)] text-[var(--text-2)] hover:text-[var(--text-1)]'
                  }`}
                >
                  {label}
                  <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                    orderStatus === key ? 'bg-[var(--iris)] text-white' : 'bg-[var(--bg-canvas)] text-[var(--text-3)]'
                  }`}>{orderCounts[key]}</span>
                </button>
              ))
          }
        </div>

        {/* BulkSelectionToolbar */}
        {activeTab === 'bills' ? (
          <BulkSelectionToolbar
            selectedCount={selectedCount}
            primaryActionLabel={t('purchases.bulk_delete')}
            onPrimaryAction={handleBulkDeleteBills}
            secondaryActionLabel={t('common.clear')}
            onSecondaryAction={clearSelection}
            selectedLabel={t('common.selected')}
            showInput={false}
          />
        ) : (
          <BulkSelectionToolbar
            selectedCount={selectedCount}
            primaryActionLabel={t('common.delete_selected')}
            onPrimaryAction={handleBulkDeletePOs}
            secondaryActionLabel={t('common.clear')}
            onSecondaryAction={clearSelection}
            selectedLabel={t('common.selected')}
            showInput={false}
          />
        )}

        {/* Таблица */}
        <div className="bg-[var(--bg-surface)] rounded-xl border border-[var(--border-hair)] shadow-sm overflow-hidden">
          {activeTab === 'bills' ? (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--border-hair)]">
                  <th className="py-3 px-4 w-8">
                    <input
                      type="checkbox"
                      checked={areAllSelected(filteredBills.map(b => b.id))}
                      onChange={e => {
                        if (e.target.checked) selectAll(filteredBills.map(b => b.id));
                        else clearSelection();
                      }}
                      className="h-3.5 w-3.5 rounded"
                    />
                  </th>
                  <th className="py-3 px-4 text-left text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('invoices.table.number')}</th>
                  <th className="py-3 px-4 text-left text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('invoices.table.supplier') || 'Поставщик'}</th>
                  <th className="py-3 px-4 text-left text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] hidden md:table-cell">{t('invoices.table.date')}</th>
                  <th className="py-3 px-4 text-left text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] hidden md:table-cell">{t('invoices.table.due')}</th>
                  <th className="py-3 px-4 text-right text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('invoices.table.total')}</th>
                  <th className="py-3 px-4 text-center text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('invoices.table.status')}</th>
                  <th className="py-3 px-4 text-right text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('invoices.table.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredBills.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-16 text-center text-sm text-[var(--text-3)]">{t('purchases.empty')}</td>
                  </tr>
                ) : filteredBills.map(bill => (
                  <tr
                    key={bill.id}
                    onClick={() => { setSelectedBill(bill); setIsPrintModalOpen(true); }}
                    className={`border-b border-[var(--border-hair)] last:border-0 hover:bg-[var(--bg-sunken)]/30 transition-colors cursor-pointer ${isSelected(bill.id) ? 'bg-[color:var(--iris)]/5' : ''}`}
                  >
                    <td className="py-3 px-4" onClick={e => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={isSelected(bill.id)}
                        onChange={e => toggleSelection(bill.id, e.target.checked)}
                        className="h-3.5 w-3.5 rounded"
                      />
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[var(--text-2)]">{bill.number}</td>
                    <td className="py-3 px-4 font-medium text-[var(--text-1)]">{bill.supplierName}</td>
                    <td className="py-3 px-4 text-[var(--text-2)] hidden md:table-cell">{formatISODate(bill.date)}</td>
                    <td className="py-3 px-4 text-[var(--text-2)] hidden md:table-cell">{formatISODate(bill.dueDate)}</td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-[var(--text-1)]">{formatCurrency(bill.total)}</td>
                    <td className="py-3 px-4 text-center">
                      <span className={`px-2 py-1 rounded text-xs font-bold ${getStatusStyle(bill.status)}`}>
                        {getStatusLabel(bill.status)}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1" onClick={e => e.stopPropagation()}>
                        {bill.status === 'DRAFT' && (
                          <button
                            onClick={() => handlePost(bill.id)}
                            className="px-2 py-1 text-xs rounded font-semibold bg-[color:rgba(255,159,67,0.12)] text-[var(--coral)] hover:bg-[color:rgba(255,159,67,0.22)] transition-colors"
                          >
                            {t('purchases.post')}
                          </button>
                        )}
                        {bill.status === 'POSTED' && (
                          <button
                            onClick={() => handlePaymentClick(bill)}
                            className="px-2 py-1 text-xs rounded font-semibold bg-[color:rgba(50,178,130,0.12)] text-[var(--mint)] hover:bg-[color:rgba(50,178,130,0.22)] transition-colors"
                          >
                            {t('purchases.pay')}
                          </button>
                        )}
                        {/* Аннулирование доступно до оплаты — как у счетов
                            покупателям. Оно сторнирует проводки счёта. */}
                        {(bill.status === 'DRAFT' || bill.status === 'POSTED') && (
                          <button
                            onClick={() => handleVoidBill(bill.id)}
                            className="p-1.5 text-[var(--text-3)] hover:text-[var(--coral)] transition-colors"
                            title={t('purchases.void')}
                          >
                            <Icon name="close" className="w-4 h-4" />
                          </button>
                        )}
                        {/* Удаляется только аннулированный счёт: у остальных
                            остались бы проводки без документа. */}
                        {bill.status === 'VOID' && (
                          <button
                            onClick={() => handleDeleteBill(bill.id)}
                            className="px-2 py-1 text-xs rounded font-semibold text-[var(--coral)] hover:underline"
                            title={t('purchases.delete_bill')}
                          >
                            {t('purchases.delete_bill')}
                          </button>
                        )}
                        <button
                          onClick={() => handlePrintClick(bill)}
                          className="p-1.5 text-[var(--text-3)] hover:text-[var(--iris)] hover:bg-[var(--bg-sunken)] rounded transition-colors"
                          title={t('common.view')}
                        >
                          <Icon name="document-text" className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--border-hair)]">
                  <th className="py-3 px-4 w-8">
                    <input
                      type="checkbox"
                      checked={areAllSelected(filteredPOs.map(p => p.id))}
                      onChange={e => {
                        if (e.target.checked) selectAll(filteredPOs.map(p => p.id));
                        else clearSelection();
                      }}
                      className="h-3.5 w-3.5 rounded"
                    />
                  </th>
                  <th className="py-3 px-4 text-left text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('invoices.table.number')}</th>
                  <th className="py-3 px-4 text-left text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('invoices.table.supplier') || 'Поставщик'}</th>
                  <th className="py-3 px-4 text-left text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] hidden md:table-cell">{t('purchases.expected_date') || 'Ожид. дата'}</th>
                  <th className="py-3 px-4 text-right text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('invoices.table.total')}</th>
                  <th className="py-3 px-4 text-center text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('invoices.table.status')}</th>
                  <th className="py-3 px-4 text-right text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('invoices.table.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredPOs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-16 text-center text-sm text-[var(--text-3)]">{t('purchases.empty')}</td>
                  </tr>
                ) : filteredPOs.map(po => (
                  <tr
                    key={po.id}
                    className="border-b border-[var(--border-hair)] last:border-0 hover:bg-[var(--bg-sunken)]/30 transition-colors"
                  >
                    <td className="py-3 px-4">
                      <input
                        type="checkbox"
                        checked={isSelected(po.id)}
                        onChange={e => toggleSelection(po.id, e.target.checked)}
                        className="h-3.5 w-3.5 rounded"
                      />
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[var(--text-2)]">{po.number}</td>
                    <td className="py-3 px-4 font-medium text-[var(--text-1)]">{po.supplierName}</td>
                    <td className="py-3 px-4 text-[var(--text-2)] hidden md:table-cell">{formatISODate(po.expectedDate)}</td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-[var(--text-1)]">{formatCurrency(po.total)}</td>
                    <td className="py-3 px-4 text-center">
                      <span className={`px-2 py-1 rounded text-xs font-bold ${getStatusStyle(po.status)}`}>
                        {getStatusLabel(po.status)}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1">
                        {po.status === 'SENT' && (
                          <button
                            onClick={() => handleConvertPO(po.id)}
                            className="px-2 py-1 text-xs rounded font-semibold bg-[color:rgba(91,107,255,0.12)] text-[var(--iris)] hover:bg-[color:rgba(91,107,255,0.22)] transition-colors"
                          >
                            {t('purchases.convert')}
                          </button>
                        )}
                        {po.status === 'CLOSED' && (
                          <button
                            onClick={() => updatePurchaseOrder(po.id, { status: 'SENT' })}
                            className="px-2 py-1 text-xs rounded font-semibold bg-[color:rgba(255,159,67,0.12)] text-[var(--amber)] hover:bg-[color:rgba(255,159,67,0.22)] transition-colors"
                          >
                            Переоткрыть
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Модальные окна */}
      <Sheet isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title={t('purchases.add')}>
        <BillForm
          onSave={handleSaveBill}
          onCancel={() => setIsModalOpen(false)}
          contacts={contacts}
          accounts={accounts}
        />
      </Sheet>
      <Sheet isOpen={isPOModalOpen} onClose={() => setIsPOModalOpen(false)} title={t('purchases.po.add')}>
        <PurchaseOrderForm
          onSave={handleSavePO}
          onCancel={() => setIsPOModalOpen(false)}
          contacts={contacts}
        />
      </Sheet>
      <Sheet isOpen={isPaymentModalOpen} onClose={() => setIsPaymentModalOpen(false)} title={t('purchases.pay_bill')}>
        {selectedBill && (
          <PaymentModal
            invoice={selectedBill as any}
            accounts={accounts}
            amountDue={getBillBalanceDue(selectedBill.id)}
            onConfirm={handlePaymentConfirm}
            onCancel={() => setIsPaymentModalOpen(false)}
            type="OUTGOING"
          />
        )}
      </Sheet>
      <Sheet isOpen={isPrintModalOpen} onClose={() => setIsPrintModalOpen(false)} title={t('common.view')} size="lg">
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

      <Dialog
        open={confirmDialog.open}
        onOpenChange={(open) => setConfirmDialog(prev => ({ ...prev, open }))}
        title={t('common.confirm')}
        description={confirmDialog.message}
      >
        <div className="flex justify-end gap-3">
          <Button variant="ghost" onClick={() => setConfirmDialog(prev => ({ ...prev, open: false }))}>
            {t('common.cancel')}
          </Button>
          <Button variant="primary" onClick={handleConfirm}>
            {t('common.confirm')}
          </Button>
        </div>
      </Dialog>
    </>
  );
};
