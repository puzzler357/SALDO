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
import { useNotification } from '../../context/NotificationContext';
import { Dialog } from '../../components/primitives/Dialog';

type StatusFilter = 'ALL' | 'ACTIVE' | 'ON_LEAVE' | 'TERMINATED';

export const Payroll: React.FC = () => {
  const { t } = useLanguage();
  const { addTransaction, accounts, settings, transactions } = useAccounting();
  const { notify } = useNotification();

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{ open: boolean; title: string; description: string; confirmLabel: string; confirmClass: string; action: (() => void) | null }>({ open: false, title: '', description: '', confirmLabel: '', confirmClass: '', action: null });
  const openConfirm = (action: () => void, opts?: { title?: string; description?: string; confirmLabel?: string; confirmClass?: string }) =>
    setConfirmDialog({ open: true, title: opts?.title || t('common.delete'), description: opts?.description || t('common.delete_confirm'), confirmLabel: opts?.confirmLabel || t('common.delete'), confirmClass: opts?.confirmClass || 'bg-[var(--red,#e53935)]', action });
  const handleConfirm = () => { confirmDialog.action?.(); setConfirmDialog({ open: false, title: '', description: '', confirmLabel: '', confirmClass: '', action: null }); };
  const [isPieceRateModalOpen, setIsPieceRateModalOpen] = useState(false);
  const [pendingPayrollAccounts, setPendingPayrollAccounts] = useState<{ expenseAcc: any; assetAcc: any } | null>(null);
  type PayrollRow = { name: string; gross: number; income: number; social: number; net: number };
  const [payrollSummary, setPayrollSummary] = useState<PayrollRow[] | null>(null);

  const {
    selectedIds: selectedEmployeeIds,
    selectedCount,
    clearSelection,
    toggleSelection,
    isSelected,
    areAllSelected,
    selectAll,
  } = useSelectableIds();

  useEffect(() => {
    const load = async () => {
      try {
        const dbEmployees = await EmployeesDB.getAll();
        setEmployees(dbEmployees);
      } catch (error) {
        console.error('[Payroll] Failed to load employees:', error);
      } finally {
        setIsLoading(false);
      }
    };
    load();
  }, []);

  const activeEmployees = employees.filter(e => e.status === 'ACTIVE');
  const totalMonthlyPayroll = activeEmployees.reduce((sum, e) => sum + e.salary, 0);

  const filteredEmployees = useMemo(() => {
    return employees.filter(e => {
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        e.firstName.toLowerCase().includes(q) ||
        e.lastName.toLowerCase().includes(q) ||
        e.position.toLowerCase().includes(q);
      const matchesStatus = statusFilter === 'ALL' || e.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [employees, searchQuery, statusFilter]);

  const handleAddEmployee = async (data: Omit<Employee, 'id'>) => {
    const fullNew = `${data.lastName} ${data.firstName} ${data.middleName || ''}`.trim().toLowerCase();
    const duplicate = employees.find(e => {
      const fullExist = `${e.lastName} ${e.firstName} ${e.middleName || ''}`.trim().toLowerCase();
      return fullExist === fullNew;
    });
    if (duplicate) {
      notify(`Сотрудник «${duplicate.lastName} ${duplicate.firstName}» уже существует`, 'warning');
      return;
    }
    try {
      const newEmployee: Employee = {
        id: `emp_${Date.now()}_${Math.random().toString(36).slice(2)}`,
        ...data,
      };
      await EmployeesDB.add(newEmployee);
      setEmployees([newEmployee, ...employees]);
      setIsModalOpen(false);
    } catch (error) {
      console.error('[Payroll] Failed to add employee:', error);
      notify('Ошибка добавления сотрудника', 'error');
    }
  };

  const handleUpdateEmployee = async (data: Omit<Employee, 'id'>) => {
    if (!editingEmployee) return;
    try {
      const updated: Employee = { ...editingEmployee, ...data };
      await EmployeesDB.update(editingEmployee.id, data);
      setEmployees(current => current.map(e => e.id === editingEmployee.id ? updated : e));
      if (selectedEmployee?.id === editingEmployee.id) setSelectedEmployee(updated);
      setEditingEmployee(null);
      notify('Данные сотрудника обновлены', 'success');
    } catch (error) {
      console.error('[Payroll] Failed to update employee:', error);
      notify('Ошибка обновления сотрудника', 'error');
    }
  };

  const handleBulkDeleteEmployees = () => {
    if (selectedEmployeeIds.length === 0) return;
    openConfirm(async () => {
      try {
        await Promise.all(selectedEmployeeIds.map((id) => EmployeesDB.delete(id)));
        setEmployees((current) => current.filter((e) => !selectedEmployeeIds.includes(e.id)));
        clearSelection();
      } catch (error) {
        console.error('[Payroll] Failed to bulk delete:', error);
        notify('Ошибка удаления сотрудников', 'error');
      }
    });
  };

  const processPayroll = (units: Record<string, number>, expenseAcc: any, assetAcc: any) => {
    const today = new Date().toISOString().split('T')[0];
    const month = new Date().getMonth() + 1;
    const rows: PayrollRow[] = [];

    activeEmployees.forEach(emp => {
      let baseSalary: number;
      if (emp.payType === 'PIECE_RATE') {
        const qty = units[emp.id] ?? 0;
        baseSalary = Math.max(qty * (emp.pieceRate ?? 0), emp.salary);
      } else {
        baseSalary = emp.salary;
      }
      if (baseSalary <= 0) return;

      const bonusRate = emp.bonusRate ?? 0;
      const bonus = emp.payType === 'FIXED' ? baseSalary * bonusRate / 100 : 0;
      const grossSalary = baseSalary + bonus;
      const incomeTax = grossSalary * (emp.incomeTaxRate ?? 0) / 100;
      const social = grossSalary * (emp.socialRate ?? 0) / 100;
      const netSalary = grossSalary - incomeTax - social;

      const pieceInfo = emp.payType === 'PIECE_RATE' ? ` (сдельная, ${units[emp.id] ?? 0} ед.)` : '';

      addTransaction({
        date: today,
        description: `Зарплата: ${emp.firstName} ${emp.lastName}${pieceInfo}`,
        amount: netSalary,
        debitAccountId: expenseAcc.id,
        creditAccountId: assetAcc.id,
        reference: `PAY-${month}-${emp.id.slice(-4)}`,
        employeeId: emp.id,
      });

      rows.push({ name: `${emp.lastName} ${emp.firstName[0]}.`, gross: grossSalary, income: incomeTax, social, net: netSalary });
    });

    setPayrollSummary(rows);
  };

  const handleRunPayroll = () => {
    let expenseAcc = accounts.find(a => a.id === settings.accountMapping.defaultPayrollExpense);
    let assetAcc = accounts.find(a => a.id === settings.accountMapping.defaultCash);

    if (!expenseAcc) expenseAcc = accounts.find(a => a.type === 'EXPENSE' && a.name.toLowerCase().includes('зарплата')) || accounts.find(a => a.id === '8');
    if (!assetAcc)   assetAcc   = accounts.find(a => a.type === 'ASSET'   && a.name.toLowerCase().includes('касса'))    || accounts.find(a => a.id === '1');

    if (!expenseAcc || !assetAcc) { notify('Ошибка: счета зарплаты не настроены', 'error'); return; }

    const pieceRateEmployees = activeEmployees.filter(e => e.payType === 'PIECE_RATE');
    if (pieceRateEmployees.length > 0) {
      setPendingPayrollAccounts({ expenseAcc, assetAcc });
      setIsPieceRateModalOpen(true);
    } else {
      openConfirm(() => processPayroll({}, expenseAcc!, assetAcc!), { title: 'Начисление зарплаты', description: t('payroll.pay.confirm'), confirmLabel: 'Начислить', confirmClass: 'bg-[var(--mint)]' });
    }
  };

  const handlePieceRateConfirm = (units: Record<string, number>) => {
    if (!pendingPayrollAccounts) return;
    setIsPieceRateModalOpen(false);
    openConfirm(() => {
      processPayroll(units, pendingPayrollAccounts!.expenseAcc, pendingPayrollAccounts!.assetAcc);
      setPendingPayrollAccounts(null);
    }, { title: 'Начисление зарплаты', description: t('payroll.pay.confirm'), confirmLabel: 'Начислить', confirmClass: 'bg-[var(--mint)]' });
  };

  const getStatusStyle = (status: EmployeeStatus) => {
    switch (status) {
      case 'ACTIVE':     return 'bg-[color:rgba(50,178,130,0.14)] text-[var(--mint)]';
      case 'ON_LEAVE':   return 'bg-[color:rgba(255,159,67,0.14)] text-[var(--amber)]';
      case 'TERMINATED': return 'bg-[color:rgba(255,75,75,0.12)] text-[var(--coral)]';
      default:           return 'bg-[color:rgba(119,128,160,0.14)] text-[var(--text-2)]';
    }
  };

  const getStatusLabel = (status: EmployeeStatus) => {
    switch (status) {
      case 'ACTIVE':     return t('payroll.status.active')     || 'Активный';
      case 'ON_LEAVE':   return t('payroll.status.on_leave')   || 'В отпуске';
      case 'TERMINATED': return t('payroll.status.terminated') || 'Уволен';
      default: return status;
    }
  };

  const statusTabs: { key: StatusFilter; label: string }[] = [
    { key: 'ALL',        label: t('common.all') },
    { key: 'ACTIVE',     label: t('payroll.status.active')     || 'Активные' },
    { key: 'ON_LEAVE',   label: t('payroll.status.on_leave')   || 'В отпуске' },
    { key: 'TERMINATED', label: t('payroll.status.terminated') || 'Уволены' },
  ];

  const statusCounts: Record<StatusFilter, number> = {
    ALL:        employees.length,
    ACTIVE:     employees.filter(e => e.status === 'ACTIVE').length,
    ON_LEAVE:   employees.filter(e => e.status === 'ON_LEAVE').length,
    TERMINATED: employees.filter(e => e.status === 'TERMINATED').length,
  };

  return (
    <>
      <div className="p-4 md:p-6 space-y-6">
        {/* Заголовок + KPI */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[var(--text-1)]">{t('payroll.title')}</h1>
            <p className="mt-1 text-sm text-[var(--text-2)]">
              {t('payroll.subtitle') || `${activeEmployees.length} активных · ФОТ ${formatCurrency(totalMonthlyPayroll)}/мес`}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={handleRunPayroll}
              className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white bg-[var(--mint)] hover:opacity-90 transition-opacity shadow-sm"
            >
              <Icon name="currency-dollar" className="w-4 h-4" />
              <span className="hidden sm:inline">{t('payroll.pay_run')}</span>
            </button>
            <button
              onClick={() => setIsModalOpen(true)}
              className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white bg-[var(--iris)] hover:bg-[var(--iris-hover,#4a5ae8)] transition-colors shadow-sm"
            >
              <Icon name="plus" className="w-4 h-4" />
              <span className="hidden sm:inline">{t('payroll.add')}</span>
            </button>
          </div>
        </div>

        {/* KPI карточки */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            { label: t('payroll.kpi.active')     || 'Активных',    value: String(activeEmployees.length),         accent: 'var(--mint)' },
            { label: t('payroll.kpi.on_leave')   || 'В отпуске',   value: String(statusCounts.ON_LEAVE),          accent: 'var(--amber)' },
            { label: t('payroll.kpi.terminated') || 'Уволенных',   value: String(statusCounts.TERMINATED),        accent: 'var(--coral)' },
            { label: t('payroll.kpi.payroll')    || 'ФОТ/месяц',   value: formatCurrency(totalMonthlyPayroll),    accent: 'var(--iris)' },
          ].map(({ label, value, accent }) => (
            <div key={label} className="bg-[var(--bg-surface)] rounded-xl border border-[var(--border-hair)] p-4">
              <p className="text-xs text-[var(--text-3)] mb-1">{label}</p>
              <p className="text-xl font-bold" style={{ color: accent }}>{value}</p>
            </div>
          ))}
        </div>

        {/* Фильтры + поиск */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="flex border-b border-[var(--border-hair)]">
            {statusTabs.map(({ key, label }) => (
              <button
                key={key}
                onClick={() => setStatusFilter(key)}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold border-b-2 transition-colors ${
                  statusFilter === key
                    ? 'border-[var(--iris)] text-[var(--iris)]'
                    : 'border-transparent text-[var(--text-2)] hover:text-[var(--text-1)]'
                }`}
              >
                {label}
                <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                  statusFilter === key ? 'bg-[var(--iris)] text-white' : 'bg-[var(--bg-sunken)] text-[var(--text-3)]'
                }`}>{statusCounts[key]}</span>
              </button>
            ))}
          </div>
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

        {/* BulkSelectionToolbar */}
        <BulkSelectionToolbar
          selectedCount={selectedCount}
          primaryActionLabel={t('common.delete_selected')}
          onPrimaryAction={handleBulkDeleteEmployees}
          secondaryActionLabel={t('common.clear')}
          onSecondaryAction={clearSelection}
          selectedLabel={t('common.selected')}
          showInput={false}
        />

        {/* Таблица */}
        <div className="bg-[var(--bg-surface)] rounded-xl border border-[var(--border-hair)] shadow-sm overflow-hidden">
          {isLoading ? (
            <div className="p-6"><TableSkeleton rows={8} columns={6} /></div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--border-hair)]">
                  <th className="py-3 px-4 w-8">
                    <input
                      type="checkbox"
                      checked={areAllSelected(filteredEmployees.map(e => e.id))}
                      onChange={ev => {
                        if (ev.target.checked) selectAll(filteredEmployees.map(e => e.id));
                        else clearSelection();
                      }}
                      className="h-3.5 w-3.5 rounded"
                    />
                  </th>
                  <th className="py-3 px-4 text-left text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('payroll.employee') || 'Сотрудник'}</th>
                  <th className="py-3 px-4 text-left text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] hidden sm:table-cell">{t('payroll.position') || 'Должность'}</th>
                  <th className="py-3 px-4 text-left text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] hidden md:table-cell">{t('payroll.department') || 'Отдел'}</th>
                  <th className="py-3 px-4 text-left text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] hidden lg:table-cell">{t('payroll.pay_type') || 'Тип оплаты'}</th>
                  <th className="py-3 px-4 text-right text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('payroll.salary') || 'Оклад'}</th>
                  <th className="py-3 px-4 text-center text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('invoices.table.status')}</th>
                  <th className="py-3 px-4 text-right text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('invoices.table.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredEmployees.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-16 text-center text-sm text-[var(--text-3)]">{t('payroll.empty')}</td>
                  </tr>
                ) : filteredEmployees.map(emp => (
                  <tr
                    key={emp.id}
                    onClick={() => { setSelectedEmployee(emp); }}
                    className="border-b border-[var(--border-hair)] last:border-0 hover:bg-[var(--bg-sunken)]/30 transition-colors group cursor-pointer"
                  >
                    <td className="py-3 px-4" onClick={e => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={isSelected(emp.id)}
                        onChange={e => toggleSelection(emp.id, e.target.checked)}
                        className="h-3.5 w-3.5 rounded"
                      />
                    </td>
                    <td className="py-3 px-4 font-medium text-[var(--text-1)]">
                      {emp.firstName} {emp.lastName}
                    </td>
                    <td className="py-3 px-4 text-[var(--text-2)] hidden sm:table-cell">{emp.position}</td>
                    <td className="py-3 px-4 text-[var(--text-2)] hidden md:table-cell">{emp.department || '—'}</td>
                    <td className="py-3 px-4 hidden lg:table-cell">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                        emp.payType === 'PIECE_RATE'
                          ? 'bg-[color:rgba(91,107,255,0.12)] text-[var(--iris)]'
                          : 'bg-[var(--bg-sunken)] text-[var(--text-2)]'
                      }`}>
                        {emp.payType === 'PIECE_RATE' ? (t('payroll.pay_type.piece') || 'Сдельная') : (t('payroll.pay_type.fixed') || 'Фиксированная')}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-[var(--text-1)]">
                      {emp.payType === 'PIECE_RATE'
                        ? <span className="text-xs">{formatCurrency(emp.pieceRate ?? 0)}/ед</span>
                        : formatCurrency(emp.salary)
                      }
                    </td>
                    <td className="py-3 px-4 text-center">
                      <span className={`px-2 py-1 rounded text-xs font-bold ${getStatusStyle(emp.status)}`}>
                        {getStatusLabel(emp.status)}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end opacity-0 group-hover:opacity-100 transition-opacity" onClick={e => e.stopPropagation()}>
                        <button
                          onClick={() => setSelectedEmployee(emp)}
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
          )}
        </div>
      </div>

      {/* Sheet: детали сотрудника */}
      <Sheet
        isOpen={!!selectedEmployee}
        onClose={() => setSelectedEmployee(null)}
        title={selectedEmployee ? `${selectedEmployee.firstName} ${selectedEmployee.lastName}` : ''}
        size="lg"
      >
        {selectedEmployee && (
          <EmployeeDetail
            employee={selectedEmployee}
            onBack={() => setSelectedEmployee(null)}
            onEdit={() => setEditingEmployee(selectedEmployee)}
            transactions={transactions}
          />
        )}
      </Sheet>

      {/* Sheet: добавить сотрудника */}
      <Sheet isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title={t('payroll.add')} size="lg">
        <EmployeeForm
          onSave={handleAddEmployee}
          onCancel={() => setIsModalOpen(false)}
        />
      </Sheet>

      {/* Sheet: редактировать сотрудника */}
      <Sheet
        isOpen={!!editingEmployee}
        onClose={() => setEditingEmployee(null)}
        title={editingEmployee ? `Редактировать: ${editingEmployee.lastName} ${editingEmployee.firstName}` : ''}
        size="lg"
      >
        {editingEmployee && (
          <EmployeeForm
            initialData={editingEmployee}
            onSave={handleUpdateEmployee}
            onCancel={() => setEditingEmployee(null)}
          />
        )}
      </Sheet>

      {/* Сдельный расчёт */}
      {isPieceRateModalOpen && pendingPayrollAccounts && (
        <PieceRateModal
          employees={activeEmployees.filter(e => e.payType === 'PIECE_RATE')}
          onConfirm={handlePieceRateConfirm}
          onCancel={() => { setIsPieceRateModalOpen(false); setPendingPayrollAccounts(null); }}
        />
      )}

      <Dialog
        open={confirmDialog.open}
        onOpenChange={(open) => !open && setConfirmDialog({ open: false, title: '', description: '', confirmLabel: '', confirmClass: '', action: null })}
        title={confirmDialog.title}
        description={confirmDialog.description}
      >
        <div className="flex justify-end gap-3 mt-2">
          <button
            onClick={() => setConfirmDialog({ open: false, title: '', description: '', confirmLabel: '', confirmClass: '', action: null })}
            className="px-4 py-2 rounded-lg text-sm font-medium text-[var(--text-2)] hover:bg-[var(--bg-sunken)] transition-colors"
          >
            {t('common.cancel')}
          </button>
          <button
            onClick={handleConfirm}
            className={`px-4 py-2 rounded-lg text-sm font-medium text-white hover:opacity-90 transition-opacity ${confirmDialog.confirmClass}`}
          >
            {confirmDialog.confirmLabel}
          </button>
        </div>
      </Dialog>

      {/* Сводная ведомость начисления зарплаты */}
      <Dialog
        open={!!payrollSummary}
        onOpenChange={(open) => !open && setPayrollSummary(null)}
        title="Ведомость начисления зарплаты"
      >
        {payrollSummary && (
          <div className="space-y-4">
            <div className="overflow-x-auto rounded-lg border border-[var(--border-hair)]">
              <table className="w-full text-sm">
                <thead className="bg-[var(--bg-sunken)] text-xs uppercase text-[var(--text-3)]">
                  <tr>
                    <th className="px-3 py-2 text-left">Сотрудник</th>
                    <th className="px-3 py-2 text-right">Брутто</th>
                    <th className="px-3 py-2 text-right">НДФЛ</th>
                    <th className="px-3 py-2 text-right">Соц.</th>
                    <th className="px-3 py-2 text-right font-bold">Нетто</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hair)]">
                  {payrollSummary.map((row, i) => (
                    <tr key={i} className="hover:bg-[var(--bg-sunken)]/40">
                      <td className="px-3 py-2 text-[var(--text-1)]">{row.name}</td>
                      <td className="px-3 py-2 text-right font-mono text-[var(--text-2)]">{formatCurrency(row.gross)}</td>
                      <td className="px-3 py-2 text-right font-mono text-[var(--coral)]">{formatCurrency(row.income)}</td>
                      <td className="px-3 py-2 text-right font-mono text-[var(--coral)]">{formatCurrency(row.social)}</td>
                      <td className="px-3 py-2 text-right font-mono font-bold text-[var(--mint)]">{formatCurrency(row.net)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-[var(--bg-sunken)] font-bold text-xs">
                  <tr>
                    <td className="px-3 py-2 text-[var(--text-2)] uppercase tracking-wide">Итого</td>
                    <td className="px-3 py-2 text-right font-mono">{formatCurrency(payrollSummary.reduce((s, r) => s + r.gross, 0))}</td>
                    <td className="px-3 py-2 text-right font-mono text-[var(--coral)]">{formatCurrency(payrollSummary.reduce((s, r) => s + r.income, 0))}</td>
                    <td className="px-3 py-2 text-right font-mono text-[var(--coral)]">{formatCurrency(payrollSummary.reduce((s, r) => s + r.social, 0))}</td>
                    <td className="px-3 py-2 text-right font-mono text-[var(--mint)]">{formatCurrency(payrollSummary.reduce((s, r) => s + r.net, 0))}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <div className="flex justify-end">
              <button
                onClick={() => setPayrollSummary(null)}
                className="px-5 py-2 rounded-lg text-sm font-medium bg-[var(--iris)] text-white hover:opacity-90 transition-opacity"
              >
                {t('common.close') || 'Закрыть'}
              </button>
            </div>
          </div>
        )}
      </Dialog>
    </>
  );
};
