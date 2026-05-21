import React, { useState, useEffect, useMemo } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { useAccounting } from '../../context/AccountingContext';
import { Employee, EmployeeStatus } from '../../types';
import { PieceRateModal } from './components/PieceRateModal';
import { Icon } from '../../components/Icons';
import { formatCurrency } from '../../utils/formatters';
import { Modal } from '../../components/Modal';
import { EmployeeForm } from './components/EmployeeForm';
import { EmployeeDetail } from './components/EmployeeDetail';
import { EmployeesDB } from '../../db/helpers';
import { TableSkeleton } from '../../components/Skeletons';

export const Payroll: React.FC = () => {
  const { t } = useLanguage();
  const { addTransaction, accounts, settings, transactions } = useAccounting();
  
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null);
  const [isPieceRateModalOpen, setIsPieceRateModalOpen] = useState(false);
  const [pendingPayrollAccounts, setPendingPayrollAccounts] = useState<{ expenseAcc: any; assetAcc: any } | null>(null);

  // Load from Dexie
  useEffect(() => {
    const loadEmployees = async () => {
      try {
        const dbEmployees = await EmployeesDB.getAll();
        setEmployees(dbEmployees);
      } catch (error) {
        console.error('[Payroll] Failed to load employees:', error);
      } finally {
        setIsLoading(false);
      }
    };

    loadEmployees();
  }, []);

  // Statistics
  const activeEmployees = employees.filter(e => e.status === 'ACTIVE');
  const totalMonthlyPayroll = activeEmployees.reduce((sum, e) => sum + e.salary, 0);

  // Filter
  const filteredEmployees = employees.filter(e => 
    e.firstName.toLowerCase().includes(searchQuery.toLowerCase()) ||
    e.lastName.toLowerCase().includes(searchQuery.toLowerCase()) ||
    e.position.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleAddEmployee = async (data: Omit<Employee, 'id'>) => {
    try {
      const newEmployee: Employee = {
        id: `emp_${Date.now()}_${Math.random().toString(36).slice(2)}`,
        ...data
      };
      
      await EmployeesDB.add(newEmployee);
      setEmployees([newEmployee, ...employees]);
      setIsModalOpen(false);
    } catch (error) {
      console.error('[Payroll] Failed to add employee:', error);
      alert('Ошибка добавления сотрудника');
    }
  };

  const processPayroll = (units: Record<string, number>, expenseAcc: any, assetAcc: any) => {
    const today = new Date().toISOString().split('T')[0];
    const month = new Date().getMonth() + 1;
    let count = 0;

    activeEmployees.forEach(emp => {
      let baseSalary: number;
      if (emp.payType === 'PIECE_RATE') {
        const qty = units[emp.id] ?? 0;
        const earned = qty * (emp.pieceRate ?? 0);
        baseSalary = Math.max(earned, emp.salary);
      } else {
        baseSalary = emp.salary;
      }
      if (baseSalary <= 0) return;

      // Compute gross (base + bonus)
      const bonusRate = emp.bonusRate ?? 0;
      const bonus = emp.payType === 'FIXED' ? baseSalary * bonusRate / 100 : 0;
      const grossSalary = baseSalary + bonus;

      // Deductions
      const incomeTax = grossSalary * (emp.incomeTaxRate ?? 0) / 100;
      const social = grossSalary * (emp.socialRate ?? 0) / 100;
      const netSalary = grossSalary - incomeTax - social;

      const pieceInfo = emp.payType === 'PIECE_RATE' ? ` (сдельная, ${units[emp.id] ?? 0} ед.)` : '';
      const taxInfo = (incomeTax + social) > 0
        ? ` | брутто ${grossSalary.toFixed(2)}, налоги ${(incomeTax + social).toFixed(2)}, нетто ${netSalary.toFixed(2)}`
        : '';

      addTransaction({
        date: today,
        description: `Payroll: ${emp.firstName} ${emp.lastName}${pieceInfo}${taxInfo}`,
        amount: netSalary,
        debitAccountId: expenseAcc.id,
        creditAccountId: assetAcc.id,
        reference: `PAY-${month}-${emp.id.slice(-4)}`,
        employeeId: emp.id
      });
      count++;
    });

    alert(`${t('payroll.pay.success')} (${count} записей)`);
  };

  const handleRunPayroll = () => {
    if (!confirm(t('payroll.pay.confirm'))) return;

    let expenseAcc = accounts.find(a => a.id === settings.accountMapping.defaultPayrollExpense);
    let assetAcc = accounts.find(a => a.id === settings.accountMapping.defaultCash);

    if (!expenseAcc) {
      expenseAcc = accounts.find(a => a.type === 'EXPENSE' && a.name.toLowerCase().includes('зарплата')) || accounts.find(a => a.id === '8');
    }
    if (!assetAcc) {
      assetAcc = accounts.find(a => a.type === 'ASSET' && a.name.toLowerCase().includes('касса')) || accounts.find(a => a.id === '1');
    }

    if (!expenseAcc || !assetAcc) {
      alert('Error: Payroll accounts not configured.');
      return;
    }

    const pieceRateEmployees = activeEmployees.filter(e => e.payType === 'PIECE_RATE');

    if (pieceRateEmployees.length > 0) {
      // Store accounts and open piece-rate modal
      setPendingPayrollAccounts({ expenseAcc, assetAcc });
      setIsPieceRateModalOpen(true);
    } else {
      // All fixed — process immediately
      processPayroll({}, expenseAcc, assetAcc);
    }
  };

  const handlePieceRateConfirm = (units: Record<string, number>) => {
    if (!pendingPayrollAccounts) return;
    setIsPieceRateModalOpen(false);
    processPayroll(units, pendingPayrollAccounts.expenseAcc, pendingPayrollAccounts.assetAcc);
    setPendingPayrollAccounts(null);
  };

  const getStatusColor = (status: EmployeeStatus) => {
    switch (status) {
      case 'ACTIVE': return 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300';
      case 'ON_LEAVE': return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300';
      case 'TERMINATED': return 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  if (selectedEmployee) {
    return (
      <div className="p-4 md:p-6">
        <EmployeeDetail 
          employee={selectedEmployee} 
          onBack={() => setSelectedEmployee(null)} 
          transactions={transactions}
        />
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="p-4 md:p-6 space-y-6">
        <div className="flex justify-between items-center">
          <div className="space-y-2">
            <div className="h-8 w-48 bg-gray-200 dark:bg-gray-700 rounded animate-pulse" />
            <div className="h-4 w-64 bg-gray-200 dark:bg-gray-700 rounded animate-pulse" />
          </div>
        </div>
        <TableSkeleton rows={6} columns={5} />
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-light-text dark:text-dark-text">{t('payroll.title')}</h1>
          <p className="text-light-textSec dark:text-dark-textSec text-sm">{t('payroll.subtitle')}</p>
        </div>
        <div className="flex gap-2">
          <div className="relative">
              <input
                type="text"
                placeholder={t('common.search')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 pr-4 py-2 bg-light-card dark:bg-dark-card border border-light-border dark:border-dark-border rounded-lg text-sm text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary w-full sm:w-64"
              />
              <div className="absolute left-3 top-2.5 text-gray-400">
                <Icon name="search" className="w-4 h-4" />
              </div>
          </div>
          <button 
            onClick={handleRunPayroll}
            className="flex items-center px-4 py-2 rounded-lg font-medium transition-colors shadow-sm text-white bg-green-600 hover:bg-green-700 whitespace-nowrap"
          >
            <Icon name="calculator" className="w-5 h-5 mr-2" />
            <span className="hidden sm:inline">{t('payroll.pay_run')}</span>
          </button>
          <button 
            onClick={() => setIsModalOpen(true)}
            className="flex items-center px-4 py-2 rounded-lg font-medium transition-colors shadow-sm text-white bg-primary-500 hover:bg-primary-600 whitespace-nowrap"
          >
            <Icon name="plus" className="w-5 h-5 mr-2" />
            <span className="hidden sm:inline">{t('payroll.add')}</span>
          </button>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-light-card dark:bg-dark-card p-4 rounded-xl border border-light-border dark:border-dark-border shadow-sm">
          <div className="text-light-textSec dark:text-dark-textSec text-xs uppercase font-bold mb-1">{t('payroll.employees')}</div>
          <div className="text-2xl font-bold text-light-text dark:text-dark-text">{employees.length}</div>
          <div className="text-sm text-green-600">{activeEmployees.length} {t('payroll.status.active').toLowerCase()}</div>
        </div>
        <div className="bg-light-card dark:bg-dark-card p-4 rounded-xl border border-light-border dark:border-dark-border shadow-sm">
          <div className="text-light-textSec dark:text-dark-textSec text-xs uppercase font-bold mb-1">{t('payroll.total_monthly')}</div>
          <div className="text-2xl font-bold text-light-text dark:text-dark-text">{formatCurrency(totalMonthlyPayroll)}</div>
          <div className="text-sm text-light-textSec dark:text-dark-textSec">TMT</div>
        </div>
      </div>

      {/* Employee Table */}
      <div className="bg-light-card dark:bg-dark-card rounded-xl border border-light-border dark:border-dark-border shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 dark:bg-gray-800/50 border-b border-light-border dark:border-dark-border text-light-textSec dark:text-dark-textSec text-xs uppercase">
                <th className="py-3 px-4 font-semibold">{t('payroll.table.name')}</th>
                <th className="py-3 px-4 font-semibold">{t('payroll.table.position')}</th>
                <th className="py-3 px-4 font-semibold text-right">{t('payroll.table.salary')}</th>
                <th className="py-3 px-4 font-semibold text-center">{t('payroll.table.status')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-border dark:divide-dark-border">
              {filteredEmployees.map((emp) => (
                <tr 
                  key={emp.id} 
                  className="hover:bg-gray-50 dark:hover:bg-gray-800/30 transition-colors cursor-pointer group"
                  onClick={() => setSelectedEmployee(emp)}
                >
                  <td className="py-3 px-4">
                    <div className="font-medium text-light-text dark:text-dark-text group-hover:text-primary transition-colors">{emp.firstName} {emp.lastName}</div>
                    <div className="text-xs text-light-textSec dark:text-dark-textSec">{emp.department}</div>
                  </td>
                  <td className="py-3 px-4 text-light-text dark:text-dark-text text-sm">
                    {emp.position}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-light-text dark:text-dark-text">
                    {emp.payType === 'PIECE_RATE'
                      ? <span className="text-xs text-purple-600 dark:text-purple-400 font-medium">Сдельная<br/><span className="font-mono">{formatCurrency(emp.pieceRate ?? 0)}/ед</span></span>
                      : formatCurrency(emp.salary)
                    }
                  </td>
                  <td className="py-3 px-4 text-center">
                    <span className={`inline-flex px-2 py-1 rounded-full text-xs font-medium ${getStatusColor(emp.status)}`}>
                      {t(`payroll.status.${emp.status.toLowerCase().replace('_', '')}` as any) || emp.status}
                    </span>
                  </td>
                </tr>
              ))}
               {filteredEmployees.length === 0 && (
                <tr><td colSpan={4} className="py-8 text-center text-gray-500">{t('payroll.empty')}</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={t('payroll.add')}
      >
        <EmployeeForm 
          onSave={handleAddEmployee} 
          onCancel={() => setIsModalOpen(false)}
        />
      </Modal>

      {isPieceRateModalOpen && pendingPayrollAccounts && (
        <PieceRateModal
          employees={activeEmployees.filter(e => e.payType === 'PIECE_RATE')}
          onConfirm={handlePieceRateConfirm}
          onCancel={() => { setIsPieceRateModalOpen(false); setPendingPayrollAccounts(null); }}
        />
      )}
    </div>
  );
};