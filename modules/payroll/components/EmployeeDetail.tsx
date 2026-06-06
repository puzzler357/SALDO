import React, { useState, useMemo } from 'react';
import { Employee, Transaction, Account } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';
import { Icon } from '../../../components/Icons';
import { formatCurrency } from '../../../utils/formatters';
import { useAccounting } from '../../../context/AccountingContext';
import { Modal } from '../../../components/Modal';
import { PayslipPaper } from './PayslipPaper';

interface EmployeeDetailProps {
  employee: Employee;
  onBack: () => void;
  transactions: Transaction[];
}

export const EmployeeDetail: React.FC<EmployeeDetailProps> = ({ employee, onBack, transactions }) => {
  const { t } = useLanguage();
  const { settings } = useAccounting();
  const [printTx, setPrintTx] = useState<Transaction | null>(null);

  // Filter Salary Payments for this employee
  const payments = useMemo(() => {
    return transactions
      .filter(t => t.employeeId === employee.id || (t.reference?.startsWith('PAYROLL') && t.description.includes(employee.firstName))) 
      // Fallback to name match for old data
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
      <div className="bg-light-card dark:bg-dark-card p-6 rounded-xl border border-light-border dark:border-dark-border shadow-sm flex justify-between items-center">
        <div className="flex items-center gap-4">
          <button onClick={onBack} className="p-2 hover:bg-light-hover dark:hover:bg-dark-hover rounded-lg text-light-textSec dark:text-dark-textSec">
            <Icon name="arrowRight" className="w-5 h-5 transform rotate-180" />
          </button>
          <div>
            <h1 className="text-2xl font-bold text-light-text dark:text-dark-text">{employee.firstName} {employee.lastName}</h1>
            <div className="text-sm text-light-textSec dark:text-dark-textSec">{employee.position} • {employee.department}</div>
          </div>
        </div>
        <div className="text-right">
          <div className="text-xs text-light-textSec dark:text-dark-textSec uppercase">Оклад</div>
          <div className="text-xl font-bold text-light-text dark:text-dark-text">{formatCurrency(employee.salary)}</div>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-light-card dark:bg-dark-card p-4 rounded-xl border border-light-border dark:border-dark-border">
          <div className="text-xs text-light-textSec dark:text-dark-textSec uppercase font-bold mb-1">Всего выплачено (YTD)</div>
          <div className="text-2xl font-bold text-[var(--mint)]">{formatCurrency(totalPaid)}</div>
        </div>
        <div className="bg-light-card dark:bg-dark-card p-4 rounded-xl border border-light-border dark:border-dark-border">
          <div className="text-xs text-light-textSec dark:text-dark-textSec uppercase font-bold mb-1">Статус</div>
          <div className={`text-lg font-bold ${employee.status === 'ACTIVE' ? 'text-[var(--mint)]' : 'text-[var(--coral)]'}`}>
            {t(`payroll.status.${employee.status.toLowerCase().replace('_', '')}` as any) || employee.status}
          </div>
        </div>
        <div className="bg-light-card dark:bg-dark-card p-4 rounded-xl border border-light-border dark:border-dark-border">
          <div className="text-xs text-light-textSec dark:text-dark-textSec uppercase font-bold mb-1">Дата найма</div>
          <div className="text-lg font-bold text-light-text dark:text-dark-text">{new Date(employee.joinedDate).toLocaleDateString()}</div>
        </div>
      </div>

      {/* History */}
      <div className="bg-light-card dark:bg-dark-card rounded-xl border border-light-border dark:border-dark-border shadow-sm overflow-hidden">
        <div className="p-4 border-b border-light-border dark:border-dark-border">
          <h3 className="font-bold text-light-text dark:text-dark-text">{t('payroll.history')}</h3>
        </div>
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="bg-light-hover dark:bg-dark-hover text-light-textSec dark:text-dark-textSec font-medium">
              <th className="py-3 px-4">Дата</th>
              <th className="py-3 px-4">Описание</th>
              <th className="py-3 px-4 text-right">Сумма</th>
              <th className="py-3 px-4 text-center">Действия</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-border dark:divide-dark-border">
            {payments.map(tx => (
              <tr key={tx.id} className="hover:bg-light-hover dark:hover:bg-dark-hover">
                <td className="py-3 px-4 text-light-text dark:text-dark-text">{new Date(tx.date).toLocaleDateString()}</td>
                <td className="py-3 px-4 text-light-text dark:text-dark-text">{tx.description}</td>
                <td className="py-3 px-4 text-right font-mono font-bold text-light-text dark:text-dark-text">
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
              <tr><td colSpan={4} className="py-8 text-center text-light-textSec dark:text-dark-textSec">Нет выплат</td></tr>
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
              className="bg-primary text-white px-4 py-2 rounded flex items-center hover:bg-[color:var(--iris)]/85"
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