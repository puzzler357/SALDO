import React, { useState, useEffect, useMemo } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { useAccounting } from '../../context/AccountingContext';
import { Employee, EmployeeStatus } from '../../types';
import { PieceRateModal } from './components/PieceRateModal';
import { Icon } from '../../components/Icons';
import { formatCurrency } from '../../utils/formatters';
import { Sheet } from '../../components/Sheet';
import { EmployeeForm } from './components/EmployeeForm';
import { EmployeeDetail } from './components/EmployeeDetail';
import { EmployeesDB } from '../../db/helpers';
import { TableSkeleton } from '../../components/Skeletons';
import { BulkSelectionToolbar } from '../../components/BulkSelectionToolbar';
import { useSelectableIds } from '../../hooks/useSelectableIds';
import { AppShell } from '../../components/layout/AppShell';
import { EntityList } from '../../components/layout/EntityList';
import { DetailCanvas } from '../../components/layout/DetailCanvas';
import { InspectorPanel } from '../../components/layout/InspectorPanel';
import { NavRail } from '../../components/layout/NavRail';
import { HeaderRail } from '../../components/layout/HeaderRail';
import { TasksDock } from '../../components/layout/TasksDock';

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
  const {
    selectedIds: selectedEmployeeIds,
    selectedCount,
    clearSelection,
    selectAll,
    toggleSelection,
    isSelected,
    areAllSelected,
  } = useSelectableIds();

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

  const handleBulkDeleteEmployees = async () => {
    if (selectedEmployeeIds.length === 0) return;
    if (!confirm(t('common.delete_confirm'))) return;

    try {
      await Promise.all(selectedEmployeeIds.map((id) => EmployeesDB.delete(id)));
      setEmployees((current) => current.filter((employee) => !selectedEmployeeIds.includes(employee.id)));
      clearSelection();
    } catch (error) {
      console.error('[Payroll] Failed to bulk delete employees:', error);
      alert('Ошибка удаления сотрудников');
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
      case 'ACTIVE': return 'bg-[color:var(--mint)]/15 text-[var(--mint)] dark:bg-[color:var(--mint)]/30 dark:text-[var(--mint)]';
      case 'ON_LEAVE': return 'bg-[color:var(--amber)]/15 text-[var(--amber)] dark:bg-[color:var(--amber)]/30 dark:text-[var(--amber)]';
      case 'TERMINATED': return 'bg-[color:var(--coral)]/15 text-[var(--coral)] dark:bg-[color:var(--coral)]/30 dark:text-[var(--coral)]';
      default: return 'bg-light-hover dark:bg-dark-hover text-light-text dark:text-dark-text';
    }
  };

  return (
    <AppShell
      navRail={<NavRail isOpen={true} setIsOpen={() => {}} currentPage="payroll" onNavigate={() => {}} onOpenHelp={() => {}} />}
      headerRail={<HeaderRail currentPath="/payroll" onOpenNav={() => {}} onOpenCopilot={() => {}} isCopilotOpen={false} />}
      tasksDock={<TasksDock />}
    >
      <div className="flex flex-1 min-h-0">
        <EntityList
          title={t('payroll.title')}
          count={filteredEmployees.length}
          onCreate={() => setIsModalOpen(true)}
          searchQuery={searchQuery}
          onSearch={setSearchQuery}
          filters={null}
        >
          {isLoading ? (
            <div className="p-4"><TableSkeleton rows={6} columns={5} /></div>
          ) : filteredEmployees.length === 0 ? (
            <div className="py-12 text-center text-[var(--text-2)]">{t('payroll.empty')}</div>
          ) : (
            filteredEmployees.map(emp => (
              <div
                key={emp.id}
                onClick={() => setSelectedEmployee(emp)}
                className="flex flex-col gap-2 p-4 border-b border-[var(--border-hair)] cursor-pointer group hover:bg-[var(--bg-sunken)]"
              >
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={isSelected(emp.id)}
                    onChange={e => { e.stopPropagation(); toggleSelection(emp.id, e.target.checked); }}
                    className="h-4 w-4 rounded border-[var(--border-hair)] text-[var(--iris)] focus:ring-[var(--iris)]"
                  />
                  <span className="font-bold text-[var(--text-1)]">{emp.firstName} {emp.lastName}</span>
                  <span className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold tracking-wide ${getStatusColor(emp.status)}`}>{t(`payroll.status.${emp.status.toLowerCase().replace('_', '')}` as any) || emp.status}</span>
                </div>
                <div className="flex gap-4 text-sm text-[var(--text-2)]">
                  <span>{emp.position}</span>
                  {emp.department && <span>{emp.department}</span>}
                </div>
                <div className="flex gap-4 text-sm text-[var(--text-2)]">
                  {emp.payType === 'PIECE_RATE'
                    ? <span className="text-xs text-[var(--iris)] font-medium">Сдельная <span className="font-mono">{formatCurrency(emp.pieceRate ?? 0)}/ед</span></span>
                    : <span className="font-mono">{formatCurrency(emp.salary)}</span>
                  }
                </div>
              </div>
            ))
          )}
        </EntityList>
        <DetailCanvas>
          {selectedEmployee ? (
            <EmployeeDetail 
              employee={selectedEmployee} 
              onBack={() => setSelectedEmployee(null)} 
              transactions={transactions}
            />
          ) : (
            <div className="flex flex-col items-center justify-center h-full text-[var(--text-2)]">{t('payroll.select_employee')}</div>
          )}
        </DetailCanvas>
        <InspectorPanel>
          {/* Метаданные, вложения, история изменений, CoPilotCard — TODO */}
        </InspectorPanel>
      </div>
      <Sheet
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={t('payroll.add')}
        size="lg"
      >
        <EmployeeForm 
          onSave={handleAddEmployee} 
          onCancel={() => setIsModalOpen(false)}
        />
      </Sheet>
      {isPieceRateModalOpen && pendingPayrollAccounts && (
        <PieceRateModal
          employees={activeEmployees.filter(e => e.payType === 'PIECE_RATE')}
          onConfirm={handlePieceRateConfirm}
          onCancel={() => { setIsPieceRateModalOpen(false); setPendingPayrollAccounts(null); }}
        />
      )}
    </AppShell>
  );
};