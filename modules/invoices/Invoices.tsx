import React, { useState } from 'react';
import { useAccounting } from '../../context/AccountingContext';
import { useLanguage } from '../../context/LanguageContext';
import { Invoice } from '../../types';
import { formatCurrency } from '../../utils/formatters';
import { useNotification } from '../../context/NotificationContext';
import { useSelectableIds } from '../../hooks/useSelectableIds';
import { useTransientTaskCue } from '../../hooks/useTransientTaskCue';
import { useDockTaskIntent } from '../../hooks/useDockTaskIntent';
import { INVOICE_DRAFTS_INTENT } from '../../utils/taskIntents';
import { Sheet } from '../../components/Sheet';
import { InvoiceForm } from './components/InvoiceForm';
import { InvoicePaper } from './components/InvoicePaper';
import { PaymentModal } from './components/PaymentModal';
import { Button } from '../../components/Button';
import { Icon } from '../../components/Icons';
import { BulkSelectionToolbar } from '../../components/BulkSelectionToolbar';
import { TableSkeleton } from '../../components/Skeletons';
import { Dialog } from '../../components/primitives/Dialog';
import { formatISODate } from '../../utils/dates';

type StatusFilter = 'ALL' | 'DRAFT' | 'POSTED' | 'PAID' | 'VOID';

export const Invoices: React.FC = () => {
  const { invoices, addInvoice, postInvoice, payInvoice, getInvoiceBalanceDue, voidInvoice, deleteInvoice, settings, accounts } = useAccounting();
  const { t } = useLanguage();
  const { notify } = useNotification();

  const taskIntent = useDockTaskIntent();
  const { trigger: triggerTaskHint } = useTransientTaskCue({ visibleMs: 5000, exitLeadMs: 300 });

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [confirmDialog, setConfirmDialog] = useState<{ open: boolean; message: string; action: (() => void) | null }>({ open: false, message: '', action: null });

  const openConfirm = (message: string, action: () => void) => {
    setConfirmDialog({ open: true, message, action });
  };

  const handleConfirm = () => {
    confirmDialog.action?.();
    setConfirmDialog({ open: false, message: '', action: null });
  };

  React.useEffect(() => {
    if (taskIntent === INVOICE_DRAFTS_INTENT) {
      setStatusFilter('DRAFT');
      triggerTaskHint();
    }
  }, [taskIntent, triggerTaskHint]);

  const {
    selectedIds,
    selectedCount,
    clearSelection,
    selectAll,
    toggleSelection,
    areAllSelected,
    isSelected,
  } = useSelectableIds();

  const TABS: { key: StatusFilter; label: string }[] = [
    { key: 'ALL',    label: t('common.all') },
    { key: 'DRAFT',  label: t('invoices.status.draft') },
    { key: 'POSTED', label: t('invoices.status.posted') },
    { key: 'PAID',   label: t('invoices.status.paid') },
    { key: 'VOID',   label: t('invoices.status.void') },
  ];

  const filtered = invoices.filter(inv => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      inv.customerName.toLowerCase().includes(q) ||
      inv.number.toLowerCase().includes(q);
    const matchesStatus = statusFilter === 'ALL' || inv.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const handleSave = (data: Omit<Invoice, 'id' | 'status'>) => {
    try {
      addInvoice(data); // отклоняет повтор номера
    } catch (e: any) {
      notify(e.message, 'error');
      return;
    }
    setIsModalOpen(false);
    notify(t('invoices.status.draft'), 'success');
  };

  const handlePost = (id: string) => {
    openConfirm(t('invoices.post_confirm'), () => {
      try {
        postInvoice(id);
        notify(t('invoices.status.posted'), 'success');
      } catch (e: any) {
        notify(e.message, 'error');
      }
    });
  };

  const handlePaymentConfirm = (data: { date: string; amount: number; accountId: string }) => {
    if (!selectedInvoice) return;
    try {
      const due = getInvoiceBalanceDue(selectedInvoice.id);
      payInvoice(selectedInvoice.id, data);
      const left = Math.max(0, Math.round((due - data.amount) * 100) / 100);
      notify(left > 0 ? t('payment.partial_success', { due: left.toFixed(2) }) : t('invoices.status.paid'), 'success');
      setIsPaymentModalOpen(false);
    } catch (e: any) {
      notify(e.message, 'error');
    }
  };

  const handleBulkPost = () => {
    const draftIds = filtered
      .filter(inv => selectedIds.includes(inv.id) && inv.status === 'DRAFT')
      .map(inv => inv.id);
    if (draftIds.length === 0) { notify(t('common.no_draft_invoices_selected'), 'warning'); return; }
    openConfirm(t('invoices.post_confirm'), () => {
      let count = 0;
      draftIds.forEach(id => { try { postInvoice(id); count++; } catch {} });
      clearSelection();
      notify(count > 0
        ? t('common.bulk_post_success').replace('{count}', String(count))
        : t('common.bulk_post_none'), count > 0 ? 'success' : 'warning');
    });
  };

  // Аннулирование сторнирует проводки счёта, поэтому о результате надо
  // сообщить — и показать причину, если счёт не нашёлся.
  const handleVoid = (id: string) => {
    openConfirm(t('invoices.confirm_void'), () => {
      try {
        voidInvoice(id);
        notify(t('invoices.voided'), 'success');
      } catch (e: any) {
        notify(e.message, 'error');
      }
    });
  };

  // Удаление отклоняется, пока у счёта есть действующие проводки.
  const handleDelete = (id: string) => {
    openConfirm(t('invoices.delete_confirm'), () => {
      try {
        deleteInvoice(id);
        notify(t('invoices.deleted'), 'success');
      } catch (e: any) {
        notify(e.message, 'error');
      }
    });
  };

  const handleBulkDelete = () => {
    const selectedInvoices = filtered.filter(inv => selectedIds.includes(inv.id));
    if (selectedInvoices.length === 0) {
      notify(t('common.no_invoices_selected'), 'warning');
      return;
    }
    openConfirm(t('invoices.delete_confirm'), () => {
      const blocked: string[] = [];
      selectedInvoices.forEach(inv => {
        try {
          deleteInvoice(inv.id);
        } catch {
          blocked.push(inv.number);
        }
      });
      clearSelection();
      if (blocked.length) {
        notify(`${t('error.document_has_entries')} (${blocked.join(', ')})`, 'error');
      } else {
        notify(t('invoices.deleted'), 'success');
      }
    });
  };

  const getStatusStyle = (status: string) => {
    switch (status) {
      case 'DRAFT':  return 'bg-[var(--bg-sunken)] text-[var(--text-2)]';
      case 'POSTED': return 'bg-[color:var(--iris)]/15 text-[var(--iris)]';
      case 'PAID':   return 'bg-[color:var(--mint)]/15 text-[var(--mint)]';
      case 'VOID':   return 'bg-[color:var(--coral)]/15 text-[var(--coral)] line-through';
      default:       return 'bg-[var(--bg-sunken)] text-[var(--text-2)]';
    }
  };

  return (
    <div className="p-4 md:p-6 space-y-6">
      {/* ── Header ── */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[var(--text-1)]">{t('invoices.title')}</h1>
          <p className="text-[var(--text-2)] text-sm">{t('invoices.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative hidden md:block">
            <Icon name="search" className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-3)] pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder={t('common.search')}
              className="pl-9 pr-3 py-2 rounded-lg bg-[var(--bg-sunken)] border border-[var(--border-hair)] text-sm text-[var(--text-1)] placeholder:text-[var(--text-3)] focus:outline-none focus:border-[var(--iris)] focus:ring-1 focus:ring-[var(--iris)] w-52 transition-colors"
            />
          </div>
          <button
            onClick={() => setIsModalOpen(true)}
            className="flex items-center px-4 py-2 rounded-lg font-medium transition-colors shadow-sm text-white bg-[var(--iris)] hover:opacity-90"
          >
            <Icon name="plus" className="w-5 h-5 mr-2" />
            <span className="hidden sm:inline">{t('invoices.new')}</span>
          </button>
        </div>
      </div>

      {/* ── Tabs ── */}
      <div className="flex space-x-1 border-b border-[var(--border-hair)]">
        {TABS.map(tab => (
          <button
            key={tab.key}
            onClick={() => setStatusFilter(tab.key)}
            className={`px-4 py-3 rounded-t-lg text-sm font-medium border-b-2 transition-colors ${
              statusFilter === tab.key
                ? 'bg-[color:var(--iris)]/15 text-[var(--iris)] border-[var(--iris)]'
                : 'text-[var(--text-2)] border-transparent hover:text-[var(--text-1)] hover:bg-[var(--bg-sunken)]'
            }`}
          >
            {tab.label}
            {tab.key !== 'ALL' && (
              <span className="ml-1.5 text-[10px] font-mono opacity-60">
                {invoices.filter(i => i.status === tab.key).length}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ── Bulk toolbar ── */}
      <BulkSelectionToolbar
        selectedCount={selectedCount}
        primaryActionLabel={t('common.post_drafts')}
        onPrimaryAction={handleBulkPost}
        secondaryActionLabel={t('invoices.bulk_delete')}
        onSecondaryAction={handleBulkDelete}
        tertiaryActionLabel={t('common.clear')}
        onTertiaryAction={clearSelection}
        selectedLabel={t('common.selected')}
        showInput={false}
      />

      {/* ── Table ── */}
      <div className="bg-[var(--bg-surface)] rounded-xl border border-[var(--border-hair)] shadow-sm overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-[var(--bg-sunken)]/50 border-b border-[var(--border-hair)]">
              <th className="py-3 px-4 w-10 text-center">
                <input
                  type="checkbox"
                  checked={areAllSelected(filtered.map(i => i.id))}
                  onChange={e => selectAll(filtered.map(i => i.id), e.target.checked)}
                  className="h-4 w-4 rounded border-[var(--border-hair)] text-[var(--iris)] focus:ring-[var(--iris)]"
                />
              </th>
              <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('invoices.table.number')}</th>
              <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('invoices.table.customer')}</th>
              <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('invoices.table.date')}</th>
              <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('invoices.table.due')}</th>
              <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] text-right">{t('invoices.table.total')}</th>
              <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] text-center">{t('common.status')}</th>
              <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] text-center">{t('common.actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-hair)] text-sm">
            {filtered.map(inv => (
              <tr
                key={inv.id}
                className={`transition-colors hover:bg-[var(--bg-sunken)]/30 cursor-pointer ${isSelected(inv.id) ? 'bg-[color:var(--iris)]/5' : ''}`}
                onClick={() => { setSelectedInvoice(inv); setIsPrintModalOpen(true); }}
              >
                <td className="py-3 px-4 text-center" onClick={e => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    checked={isSelected(inv.id)}
                    onChange={e => toggleSelection(inv.id, e.target.checked)}
                    className="h-4 w-4 rounded border-[var(--border-hair)] text-[var(--iris)] focus:ring-[var(--iris)]"
                  />
                </td>
                <td className="py-3 px-4 font-mono font-bold text-[var(--text-1)]">{inv.number}</td>
                <td className="py-3 px-4 text-[var(--text-1)] max-w-[180px] truncate">{inv.customerName}</td>
                <td className="py-3 px-4 text-[var(--text-2)]">{formatISODate(inv.date)}</td>
                <td className="py-3 px-4 text-[var(--text-2)]">{formatISODate(inv.dueDate)}</td>
                <td className="py-3 px-4 text-right font-mono font-bold text-[var(--text-1)]">{formatCurrency(inv.total)}</td>
                <td className="py-3 px-4 text-center">
                  <span className={`px-2 py-1 rounded text-xs font-bold ${getStatusStyle(inv.status)}`}>
                    {t(`invoices.status.${inv.status.toLowerCase()}` as any)}
                  </span>
                </td>
                <td className="py-3 px-4 text-center" onClick={e => e.stopPropagation()}>
                  <div className="flex justify-center items-center gap-2">
                    {inv.status === 'DRAFT' && (
                      <button
                        onClick={() => handlePost(inv.id)}
                        className="text-xs text-[var(--iris)] hover:underline font-medium"
                      >
                        {t('invoices.action.post')}
                      </button>
                    )}
                    {inv.status === 'POSTED' && (
                      <button
                        onClick={() => { setSelectedInvoice(inv); setIsPaymentModalOpen(true); }}
                        className="text-xs text-[var(--mint)] hover:underline font-medium"
                      >
                        {t('invoices.action.pay')}
                      </button>
                    )}
                    {!['VOID', 'PAID'].includes(inv.status) && (
                      <button
                        onClick={() => handleVoid(inv.id)}
                        className="text-[var(--text-3)] hover:text-[var(--coral)] transition-colors"
                        title={t('invoices.action.void')}
                      >
                        <Icon name="close" className="w-4 h-4" />
                      </button>
                    )}
                    {inv.status === 'VOID' && (
                      <button
                        onClick={() => handleDelete(inv.id)}
                        className="text-xs text-[var(--coral)] hover:underline font-medium"
                        title={t('invoices.action.delete')}
                      >
                        {t('invoices.action.delete')}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={8} className="py-12 text-center text-[var(--text-2)]">
                  {t('invoices.empty')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* ── Sheets ── */}
      <Sheet isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title={t('invoices.new')}>
        <InvoiceForm onSave={handleSave} onCancel={() => setIsModalOpen(false)} />
      </Sheet>

      <Sheet isOpen={isPaymentModalOpen} onClose={() => setIsPaymentModalOpen(false)} title={t('invoices.action.pay')}>
        {selectedInvoice && (
          <PaymentModal
            invoice={selectedInvoice}
            accounts={accounts}
            amountDue={getInvoiceBalanceDue(selectedInvoice.id)}
            onConfirm={handlePaymentConfirm}
            onCancel={() => setIsPaymentModalOpen(false)}
          />
        )}
      </Sheet>

      <Sheet isOpen={isPrintModalOpen} onClose={() => setIsPrintModalOpen(false)} title={t('common.view')} size="lg">
        {selectedInvoice && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-hair)] bg-[var(--bg-sunken)] px-4 py-3">
              <div>
                <p className="text-sm font-medium text-[var(--text-1)]">{selectedInvoice.number}</p>
                <p className="text-xs text-[var(--text-3)]">{selectedInvoice.customerName}</p>
              </div>
              <div className="flex gap-2">
                {selectedInvoice.status === 'DRAFT' && (
                  <Button size="sm" variant="ghost" icon="arrowRight" onClick={() => { handlePost(selectedInvoice.id); setIsPrintModalOpen(false); }}>
                    {t('invoices.action.post')}
                  </Button>
                )}
                {selectedInvoice.status === 'POSTED' && (
                  <Button size="sm" variant="ghost" icon="wallet" onClick={() => { setIsPrintModalOpen(false); setIsPaymentModalOpen(true); }}>
                    {t('invoices.action.pay')}
                  </Button>
                )}
                <Button onClick={() => window.print()} icon="document-text" variant="primary" size="sm">
                  {t('common.print')}
                </Button>
              </div>
            </div>
            <div className="overflow-auto rounded-2xl border border-[var(--border-hair)] bg-[var(--bg-surface)] p-4 shadow-glass">
              <div className="mx-auto w-fit shadow-lg">
                <InvoicePaper invoice={selectedInvoice} settings={settings} />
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
    </div>
  );
};
