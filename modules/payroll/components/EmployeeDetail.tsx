import React, { useState, useMemo } from 'react';
import { Employee, Transaction, Account } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';
import { Icon } from '../../../components/Icons';
import { formatCurrency } from '../../../utils/formatters';
import { useAccounting } from '../../../context/AccountingContext';
import { Modal } from '../../../components/Modal';
import { PayslipPaper } from './PayslipPaper';
import { formatISODate } from '../../../utils/dates';

interface EmployeeDetailProps {
  employee: Employee;
  onBack: () => void;
  onEdit: () => void;
  transactions: Transaction[];
}

export const EmployeeDetail: React.FC<EmployeeDetailProps> = ({ employee, onBack, onEdit, transactions }) => {
  const { t } = useLanguage();
  const { settings } = useAccounting();
  const [printTx, setPrintTx] = useState<Transaction | null>(null);

  // Filter Salary Payments for this employee
  const payments = useMemo(() => {
    return transactions
      .filter(t =>
        (t.employeeId === employee.id || (t.reference?.startsWith('PAYROLL') && t.description.includes(employee.firstName))) &&
        t.status !== 'VOIDED' &&
        t.status !== 'VOID'
      )
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [transactions, employee]);

  const totalPaid = payments.reduce((sum, p) => sum + p.amount, 0);

  const handlePrint = (tx: Transaction) => {
    setPrintTx(tx);
    // Delay print to allow modal to render
    setTimeout(() => window.print(), 100);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-[var(--bg-surface)] p-6 rounded-xl border border-[var(--border-hair)] shadow-sm flex justify-between items-center">
        <div className="flex items-center gap-4">
          <button onClick={onBack} className="p-2 hover:bg-[var(--bg-sunken)] rounded-lg text-[var(--text-2)]">
            <Icon name="arrowRight" className="w-5 h-5 transform rotate-180" />
          </button>
          <div>
            <h1 className="text-2xl font-bold text-[var(--text-1)]">{employee.firstName} {employee.lastName}</h1>
            <div className="text-sm text-[var(--text-2)]">{employee.position} • {employee.department}</div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right">
            <div className="text-xs text-[var(--text-2)] uppercase">Оклад</div>
            <div className="text-xl font-bold text-[var(--text-1)]">{formatCurrency(employee.salary)}</div>
          </div>
          <button
            onClick={onEdit}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium bg-[var(--iris)]/15 text-[var(--iris)] hover:bg-[var(--iris)]/25 transition-colors"
          >
            <Icon name="pencil" className="w-4 h-4" />
            Редактировать
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-[var(--bg-surface)] p-4 rounded-xl border border-[var(--border-hair)]">
          <div className="text-xs text-[var(--text-2)] uppercase font-bold mb-1">Всего выплачено (YTD)</div>
          <div className="text-2xl font-bold text-[var(--mint)]">{formatCurrency(totalPaid)}</div>
        </div>
        <div className="bg-[var(--bg-surface)] p-4 rounded-xl border border-[var(--border-hair)]">
          <div className="text-xs text-[var(--text-2)] uppercase font-bold mb-1">Статус</div>
          <div className={`text-lg font-bold ${employee.status === 'ACTIVE' ? 'text-[var(--mint)]' : 'text-[var(--coral)]'}`}>
            {t(`payroll.status.${employee.status.toLowerCase().replace('_', '')}` as any) || employee.status}
          </div>
        </div>
        <div className="bg-[var(--bg-surface)] p-4 rounded-xl border border-[var(--border-hair)]">
          <div className="text-xs text-[var(--text-2)] uppercase font-bold mb-1">Дата найма</div>
          <div className="text-lg font-bold text-[var(--text-1)]">{formatISODate(employee.joinedDate)}</div>
        </div>
      </div>

      {/* History */}
      <div className="bg-[var(--bg-surface)] rounded-xl border border-[var(--border-hair)] shadow-sm overflow-hidden">
        <div className="p-4 border-b border-[var(--border-hair)]">
          <h3 className="font-bold text-[var(--text-1)]">{t('payroll.history')}</h3>
        </div>
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="bg-[var(--bg-sunken)] text-[var(--text-2)] font-medium">
              <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">Дата</th>
              <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">Описание</th>
              <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] text-right">Сумма</th>
              <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] text-center">Действия</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-hair)]">
            {payments.map(tx => (
              <tr key={tx.id} className="hover:bg-[var(--bg-sunken)]">
                <td className="py-3 px-4 text-[var(--text-1)]">{formatISODate(tx.date)}</td>
                <td className="py-3 px-4 text-[var(--text-1)]">{tx.description}</td>
                <td className="py-3 px-4 text-right font-mono font-bold text-[var(--text-1)]">
                  {formatCurrency(tx.amount)}
                </td>
                <td className="py-3 px-4 text-center">
                  <button 
                    onClick={() => handlePrint(tx)}
                    className="p-1.5 text-[var(--iris)] hover:bg-[color:var(--iris)]/12 dark:hover:bg-[color:var(--iris)]/20 rounded transition-colors"
                    title={t('payroll.print_payslip')}
                  >
                    <Icon name="document-text" className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            ))}
            {payments.length === 0 && (
              <tr><td colSpan={4} className="py-8 text-center text-[var(--text-2)]">Нет выплат</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Payslip Modal (Hidden but printable) */}
      {printTx && (
        <Modal isOpen={true} onClose={() => setPrintTx(null)} title="Просмотр Расчетного Листа" size="lg">
          <div className="flex justify-end mb-4 print:hidden">
            <button 
              onClick={() => window.print()} 
              className="bg-[var(--iris)] text-white px-4 py-2 rounded flex items-center hover:bg-[var(--iris-hover,#4a5ae8)]"
            >
              <Icon name="document-text" className="w-4 h-4 mr-2" /> Печать
            </button>
          </div>
          <div className="border shadow-lg">
            <PayslipPaper employee={employee} transaction={printTx} settings={settings} />
          </div>
          {/* Print Styles */}
          <style>{`
            @media print {
              body * { visibility: hidden; }
              #payslip-print-area, #payslip-print-area * { visibility: visible; }
              #payslip-print-area {
                position: absolute;
                left: 0; top: 0; width: 100%; margin: 0; padding: 20px;
                background: white !important; color: black !important;
                box-shadow: none !important; border: none !important;
              }
            }
          `}</style>
        </Modal>
      )}
    </div>
  );
};