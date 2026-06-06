
import React, { useEffect, useState } from 'react';
import { useAccounting } from '../../context/AccountingContext';
import { useLanguage } from '../../context/LanguageContext';
import { Invoice } from '../../types';
import { formatCurrency } from '../../utils/formatters';
import { useNotification } from '../../context/NotificationContext';
import { useSelectableIds } from '../../hooks/useSelectableIds';
import { useTransientTaskCue } from '../../hooks/useTransientTaskCue';
import { useDockTaskIntent } from '../../hooks/useDockTaskIntent';
import { useTaskIntentLabel } from '../../hooks/useTaskIntentLabel';
import { INVOICE_DRAFTS_INTENT } from '../../utils/taskIntents';
import { AppShell } from '../../components/layout/AppShell';
import { NavRail } from '../../components/layout/NavRail';
import { HeaderRail } from '../../components/layout/HeaderRail';
import { TasksDock } from '../../components/layout/TasksDock';
import { EntityList } from '../../components/layout/EntityList';
import { DetailCanvas } from '../../components/layout/DetailCanvas';
import { InspectorPanel } from '../../components/layout/InspectorPanel';
import { Sheet } from '../../components/Sheet';
import { InvoiceForm } from './components/InvoiceForm';
import { InvoicePaper } from './components/InvoicePaper';
import { PaymentModal } from './components/PaymentModal';
import { Button } from '../../components/Button';
import { Icon } from '../../components/Icons';
import { TaskCueChip } from '../../components/layout/TaskCueChip';


export const Invoices: React.FC = () => {
  // Workspace state
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(false);

  // Horizon context
  const taskIntent = useDockTaskIntent();
  const taskHintLabel = useTaskIntentLabel(taskIntent);
  const { invoices, addInvoice, postInvoice, payInvoice, voidInvoice, settings, accounts } = useAccounting();
  const { t } = useLanguage();
  const { notify } = useNotification();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'DRAFT'>('ALL');
  const {
    isVisible: showTaskHint,
    isExiting: isTaskHintExiting,
    trigger: triggerTaskHint,
  } = useTransientTaskCue({ visibleMs: 5000, exitLeadMs: 300 });
  const {
    selectedIds: selectedInvoiceIds,
    selectedCount,
    clearSelection,
    selectAll,
    toggleSelection,
    areAllSelected,
    isSelected,
  } = useSelectableIds();


  useEffect(() => {
    if (taskIntent === INVOICE_DRAFTS_INTENT) {
      setStatusFilter('DRAFT');
      triggerTaskHint();
    }
  }, [taskIntent, triggerTaskHint]);


  const filteredInvoices = invoices.filter(inv => {
    const matchesSearch =
      inv.customerName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      inv.number.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = statusFilter === 'ALL' || inv.status === statusFilter;
    return matchesSearch && matchesStatus;
  });


  const handleSaveInvoice = (data: Omit<Invoice, 'id' | 'status'>) => {
    addInvoice(data);
    setIsModalOpen(false);
    notify(t('invoices.status.draft'), 'success');
  };


  const handlePost = (id: string) => {
    if (confirm(t('invoices.post_confirm'))) {
      try {
        postInvoice(id);
        notify(t('invoices.status.posted'), 'success');
      } catch (e: any) {
        notify(e.message, 'error');
      }
    }
  };


  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const handlePaymentClick = (invoice: Invoice) => {
    setSelectedInvoice(invoice);
    setIsPaymentModalOpen(true);
  };

  const handlePaymentConfirm = (data: { date: string; amount: number; accountId: string }) => {
    if (!selectedInvoice) return;
    try {
      payInvoice(selectedInvoice.id, data);
      notify(t('invoices.status.paid'), 'success');
      setIsPaymentModalOpen(false);
    } catch (e: any) {
      notify(e.message, 'error');
    }
  };

  const handlePrint = (invoice: Invoice) => {
    setSelectedInvoice(invoice);
    setIsPrintModalOpen(true);
  };

  const handleBulkPostDrafts = () => {
    if (selectedInvoiceIds.length === 0) return;

    const draftIds = filteredInvoices
      .filter((invoice) => selectedInvoiceIds.includes(invoice.id) && invoice.status === 'DRAFT')
      .map((invoice) => invoice.id);

    if (draftIds.length === 0) {
      notify(t('common.no_draft_invoices_selected'), 'warning');
      return;
    }

    if (!confirm(t('invoices.post_confirm'))) return;

    let postedCount = 0;
    draftIds.forEach((id) => {
      try {
        postInvoice(id);
        postedCount += 1;
      } catch {
        // Continue posting remaining drafts.
      }
    });

    clearSelection();
    if (postedCount > 0) {
      notify(t('common.bulk_post_success').replace('{count}', String(postedCount)), 'success');
    } else {
      notify(t('common.bulk_post_none'), 'warning');
    }
  };

  const executePrint = () => {
    window.print();
  };

  const getStatusStyle = (status: string) => {
    switch (status) {
      case 'DRAFT': return 'bg-[color:rgba(119,128,160,0.14)] text-[var(--text-2)]';
      case 'POSTED': return 'bg-[color:rgba(91,107,255,0.14)] text-[var(--iris)]';
      case 'PAID': return 'bg-[color:rgba(50,178,130,0.14)] text-[var(--mint)]';
      case 'VOID': return 'bg-[color:rgba(255,89,116,0.14)] text-[var(--coral)] line-through';
      default: return 'bg-[color:rgba(119,128,160,0.14)] text-[var(--text-2)]';
    }
  };


  // --- Workspace Layout ---
  return (
    <AppShell
      navRail={<NavRail isOpen={true} setIsOpen={() => {}} currentPage="/invoices" onNavigate={() => {}} onOpenHelp={() => {}} />}
      headerRail={<HeaderRail currentPath="/invoices" onOpenNav={() => {}} onOpenCopilot={() => {}} isCopilotOpen={false} />}
      tasksDock={<TasksDock />}
    >
      <div className="flex h-full">
        {/* Entity List */}
        <EntityList
          title={t('invoices.title')}
          count={filteredInvoices.length}
          onCreate={() => setIsModalOpen(true)}
          searchQuery={searchQuery}
          onSearch={setSearchQuery}
          filters={null}
        >
          {filteredInvoices.length === 0 ? (
            <div className="p-8 text-center text-[var(--text-3)]">{t('invoices.empty')}</div>
          ) : (
            <ul>
              {filteredInvoices.map(inv => (
                <li
                  key={inv.id}
                  className={`flex items-center justify-between px-4 py-3 cursor-pointer rounded transition-colors ${selectedId === inv.id ? 'bg-[var(--bg-sunken)]' : 'hover:bg-[var(--bg-sunken)]'}`}
                  onClick={() => setSelectedId(inv.id)}
                >
                  <div className="flex flex-col min-w-0">
                    <span className="font-mono text-sm font-medium text-[var(--text-1)] truncate">{inv.number}</span>
                    <span className="text-xs text-[var(--text-2)] truncate">{inv.customerName}</span>
                  </div>
                  <span className={`ml-2 px-2 py-1 rounded text-xs font-bold ${getStatusStyle(inv.status)}`}>{t(`invoices.status.${inv.status.toLowerCase()}` as any)}</span>
                </li>
              ))}
            </ul>
          )}
        </EntityList>

        {/* Detail Canvas + Inspector */}
        <DetailCanvas
          breadcrumb={selectedId && (
            <div className="flex items-center gap-2 text-xs text-[var(--text-2)]">
              <span>{t('invoices.title')}</span>
              <span className="text-[var(--text-3)]">/</span>
              <span className="font-mono text-[var(--text-1)]">{filteredInvoices.find(i => i.id === selectedId)?.number}</span>
            </div>
          )}
          toolbar={selectedId && (
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" icon="document-text" onClick={() => { setSelectedInvoice(filteredInvoices.find(i => i.id === selectedId) || null); setIsPrintModalOpen(true); }}>{t('common.print')}</Button>
              {filteredInvoices.find(i => i.id === selectedId)?.status === 'POSTED' && (
                <Button size="sm" variant="ghost" icon="wallet" onClick={() => { setSelectedInvoice(filteredInvoices.find(i => i.id === selectedId) || null); setIsPaymentModalOpen(true); }}>{t('invoices.action.pay')}</Button>
              )}
              {filteredInvoices.find(i => i.id === selectedId)?.status === 'DRAFT' && (
                <Button size="sm" variant="ghost" icon="arrowRight" onClick={() => handlePost(selectedId)}>{t('invoices.action.post')}</Button>
              )}
              {filteredInvoices.find(i => i.id === selectedId) && !['VOID', 'PAID'].includes(filteredInvoices.find(i => i.id === selectedId)!.status) && (
                <Button size="sm" variant="ghost" icon="close" onClick={() => voidInvoice(selectedId)}>{t('invoices.action.void')}</Button>
              )}
            </div>
          )}
        >
          {selectedId ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-[var(--border-hair)] bg-[var(--bg-surface)] p-4">
                <InvoicePaper invoice={filteredInvoices.find(i => i.id === selectedId)!} settings={settings} />
              </div>
            </div>
          ) : (
            <div className="flex h-full items-center justify-center text-[var(--text-3)]">{t('common.select_document')}</div>
          )}
        </DetailCanvas>

        {/* InspectorPanel (optional, can be toggled) */}
        <InspectorPanel open={inspectorOpen} onClose={() => setInspectorOpen(false)}>
          {selectedId ? (
            <div>
              <div className="mb-2 text-xs font-semibold text-[var(--text-2)]">ID: <span className="font-mono text-[var(--text-1)]">{selectedId}</span></div>
              {/* Здесь можно добавить метаданные, вложения, историю изменений и т.д. */}
            </div>
          ) : (
            <div className="text-[var(--text-3)]">{t('common.no_selection')}</div>
          )}
        </InspectorPanel>
      </div>

      {/* Sheets for create, payment, print */}
      <Sheet isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title={t('invoices.new')}>
        <InvoiceForm onSave={handleSaveInvoice} onCancel={() => setIsModalOpen(false)} />
      </Sheet>
      <Sheet isOpen={isPaymentModalOpen} onClose={() => setIsPaymentModalOpen(false)} title={t('invoices.action.pay')}>
        {selectedInvoice && (
          <PaymentModal invoice={selectedInvoice} accounts={accounts} onConfirm={handlePaymentConfirm} onCancel={() => setIsPaymentModalOpen(false)} />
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
              <Button onClick={executePrint} icon="document-text" variant="primary">{t('common.print')}</Button>
            </div>
            <div className="overflow-auto rounded-2xl border border-[var(--border-hair)] bg-[var(--bg-surface)] p-4 shadow-glass">
              <div className="mx-auto w-fit shadow-lg">
                <InvoicePaper invoice={selectedInvoice} settings={settings} />
              </div>
            </div>
            <style>{`
              @media print {
                body * { visibility: hidden; }
                #invoice-print-area, #invoice-print-area * { visibility: visible; }
                #invoice-print-area { position: absolute; left: 0; top: 0; width: 100%; margin: 0; padding: 20px; background: white !important; color: black !important; box-shadow: none !important; }
                ::-webkit-scrollbar { display: none; }
              }
            `}</style>
          </div>
        )}
      </Sheet>
    </AppShell>
  );
};