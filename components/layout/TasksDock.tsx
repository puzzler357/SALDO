import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../primitives/Button';
import { Badge } from '../primitives/Badge';
import { Icon } from '../Icons';
import { useLanguage } from '../../context/LanguageContext';
import { useAccounting } from '../../context/AccountingContext';
import { Language } from '../../types';
import {
  ALL_TASKS_INTENT,
  BILLS_TO_PAY_INTENT,
  INVOICE_DRAFTS_INTENT,
  PO_TO_CONVERT_INTENT,
  UNRECONCILED_TRANSACTIONS_INTENT,
  type DockTaskIntent,
} from '../../utils/taskIntents';

export function TasksDock() {
  const navigate = useNavigate();
  const { t, language } = useLanguage();
  const { invoices, bills, purchaseOrders, transactions } = useAccounting();

  const tasks = useMemo(() => {
    const invoicesToPost = invoices.filter(invoice => invoice.status === 'DRAFT').length;
    const unreconciledTx = transactions.filter(
      tx => tx.status !== 'VOID' && tx.status !== 'VOIDED' && !tx.isReconciled
    ).length;
    const billsToPay = bills.filter(bill => bill.status === 'POSTED').length;
    const purchaseOrdersToConvert = purchaseOrders.filter(po => po.status === 'SENT').length;

    return [
      {
        id: 'approve-invoices',
        label: t('dock.invoice_drafts'),
        count: invoicesToPost,
        path: '/invoices',
        intent: INVOICE_DRAFTS_INTENT,
      },
      {
        id: 'reconcile-bank',
        label: t('dock.unreconciled'),
        count: unreconciledTx,
        path: '/treasury',
        intent: UNRECONCILED_TRANSACTIONS_INTENT,
      },
      {
        id: 'pay-bills',
        label: t('dock.bills_to_pay'),
        count: billsToPay,
        path: '/purchases',
        intent: BILLS_TO_PAY_INTENT,
      },
      {
        id: 'convert-po',
        label: t('dock.po_to_convert'),
        count: purchaseOrdersToConvert,
        path: '/purchases',
        intent: PO_TO_CONVERT_INTENT,
      },
    ];
  }, [bills, invoices, purchaseOrders, t, transactions]);

  const visibleTasks = useMemo(() => tasks.filter(task => task.count > 0).slice(0, 4), [tasks]);
  const totalTasks = useMemo(
    () => tasks.reduce((sum, task) => sum + task.count, 0),
    [tasks]
  );

  const allTasksLabel = useMemo(() => {
    if (language === Language.RU) {
      const mod10 = totalTasks % 10;
      const mod100 = totalTasks % 100;
      const key =
        mod10 === 1 && mod100 !== 11
          ? 'dock.all_tasks_one'
          : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)
            ? 'dock.all_tasks_few'
            : 'dock.all_tasks_many';
      return t(key, { count: totalTasks });
    }

    if (language === Language.EN) {
      return t(totalTasks === 1 ? 'dock.all_tasks_one' : 'dock.all_tasks_other', {
        count: totalTasks,
      });
    }

    if (language === Language.TK) {
      return t(totalTasks === 1 ? 'dock.all_tasks_one' : 'dock.all_tasks_other', {
        count: totalTasks,
      });
    }

    return t('dock.all_tasks', { count: totalTasks });
  }, [language, t, totalTasks]);

  return (
    <div className="pointer-events-none fixed bottom-3 left-1/2 z-40 w-[min(94vw,900px)] -translate-x-1/2 px-1 pb-[max(env(safe-area-inset-bottom),0px)] no-print">
      <div className="pointer-events-auto rounded-[var(--radius-lg)] border border-[var(--border-hair)] bg-[var(--bg-elev)] px-2.5 py-1.5 shadow-glass backdrop-blur-xl">
        <div className="flex flex-wrap items-center gap-1.5">
          {visibleTasks.length ? (
            visibleTasks.map(task => (
              <button
                type="button"
                key={task.id}
                onClick={() => navigate(task.path, { state: { taskIntent: task.intent } })}
                aria-label={`${task.label}: ${task.count}`}
                className="inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] border border-[var(--border-hair)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-2)] transition-colors hover:text-[var(--text-1)]"
              >
                <Icon name="clock" className="h-3 w-3 shrink-0" />
                <span className="whitespace-nowrap">{task.label}</span>
                <Badge variant="info">{task.count}</Badge>
              </button>
            ))
          ) : (
            <span className="px-1 text-xs text-[var(--text-3)]">{t('dock.no_tasks')}</span>
          )}

          <Button
            variant="ghost"
            size="sm"
            className="ml-auto shrink-0 text-xs"
            onClick={() => navigate('/reports', { state: { taskIntent: ALL_TASKS_INTENT } })}
          >
            {allTasksLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
