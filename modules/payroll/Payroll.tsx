import React, { useState, useEffect, useMemo } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { useAccounting } from '../../context/AccountingContext';
import { Employee, EmployeeStatus } from '../../types';
import { PieceRateModal } from './components/PieceRateModal';
import { PayrollRunsRepo } from '../../db/sql/repositories';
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
import { newId } from '../../utils/id';
import { currentMonthKey, monthEnd, monthLabel, todayISO } from '../../utils/dates';

type StatusFilter = 'ALL' | 'ACTIVE' | 'ON_LEAVE' | 'TERMINATED';
type PayrollRow = { empId: string; name: string; gross: number; income: number; social: number; net: number };
type PayrollRun = { id: string; date: string; period: string; rows: PayrollRow[]; refPrefix?: string };

export const Payroll: React.FC = () => {
  const { t } = useLanguage();
  const { addTransaction, voidTransaction, assertOpenPeriod, accounts, settings, transactions } = useAccounting();
  /**
   * Месяц ведомости, `YYYY-MM`. Раньше период и дата брались «сегодня», и
   * декабрьскую зарплату, начисленную 3 января, нельзя было отнести к декабрю.
   */
  const [payPeriod, setPayPeriod] = useState(currentMonthKey());
  /** Дата проводок ведомости: сегодня для текущего месяца, иначе последний день месяца. */
  const payrollDate = (period: string) => (period === currentMonthKey() ? todayISO() : monthEnd(period));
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
  const [payrollSummary, setPayrollSummary] = useState<PayrollRow[] | null>(null);
  // Runs come from the database, so the list starts empty and fills in.
  const [payrollRuns, setPayrollRuns] = useState<PayrollRun[]>([]);
  const [activeTab, setActiveTab] = useState<'employees' | 'ledger'>('employees');

  useEffect(() => {
    PayrollRunsRepo.getAll()
      .then(runs => setPayrollRuns(runs as unknown as PayrollRun[]))
      .catch(e => console.error('Failed to load payroll runs', e));
  }, []);
  const [printingRun, setPrintingRun] = useState<PayrollRun | null>(null);

  const handlePrintRun = (run: PayrollRun) => {
    setPrintingRun(run);
    setTimeout(() => window.print(), 150);
  };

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
        id: newId('emp'),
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
    const today = payrollDate(payPeriod);
    const runId = newId();
    const refPrefix = `PAY-${Date.now().toString().slice(-8)}`;
    const period = monthLabel(payPeriod);
    const rows: PayrollRow[] = [];

    // Find tax/social payable account (LIABILITY), fallback to assetAcc
    const taxAcc = accounts.find(a => a.type === 'LIABILITY' && (a.code?.startsWith('34') || a.name.toLowerCase().includes('налог') || a.name.toLowerCase().includes('бюджет')))
      || accounts.find(a => a.type === 'LIABILITY');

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
      const ref = `${refPrefix}-${emp.id.slice(-4)}`;
      const pieceInfo = emp.payType === 'PIECE_RATE' ? ` (сдельная, ${units[emp.id] ?? 0} ед.)` : '';
      const empName = `${emp.lastName} ${emp.firstName[0]}.`;

      // 1. Начисление зарплаты (брутто): Дт Расходы на ЗП / Кт Касса
      addTransaction({
        date: today,
        description: `Начисление ЗП: ${empName}${pieceInfo}`,
        amount: grossSalary,
        debitAccountId: expenseAcc.id,
        creditAccountId: assetAcc.id,
        reference: ref,
        employeeId: emp.id,
      });

      // 2. Удержание НДФЛ: Дт Касса / Кт Налоги (если > 0)
      if (incomeTax > 0) {
        addTransaction({
          date: today,
          description: `Удержание НДФЛ: ${empName}`,
          amount: incomeTax,
          debitAccountId: assetAcc.id,
          creditAccountId: taxAcc?.id || expenseAcc.id,
          reference: ref,
          employeeId: emp.id,
        });
      }

      // 3. Удержание соц. взносов: Дт Касса / Кт Налоги (если > 0)
      if (social > 0) {
        addTransaction({
          date: today,
          description: `Соц. взносы: ${empName}`,
          amount: social,
          debitAccountId: assetAcc.id,
          creditAccountId: taxAcc?.id || expenseAcc.id,
          reference: ref,
          employeeId: emp.id,
        });
      }

      rows.push({ empId: emp.id, name: empName, gross: grossSalary, income: incomeTax, social, net: netSalary });
    });

    // Сохранить ведомость в историю
    const newRun: PayrollRun = { id: runId, date: today, period, rows, refPrefix };
    const updatedRuns = [newRun, ...payrollRuns];
    setPayrollRuns(updatedRuns);
    PayrollRunsRepo.replaceAll(updatedRuns).catch(e =>
      console.error('Failed to save payroll run', e)
    );

    setPayrollSummary(rows);
  };

  const handleRunPayroll = () => {
    let expenseAcc = accounts.find(a => a.id === settings.accountMapping.defaultPayrollExpense);
    let assetAcc = accounts.find(a => a.id === settings.accountMapping.defaultCash);

    if (!expenseAcc) expenseAcc = accounts.find(a => a.type === 'EXPENSE' && a.name.toLowerCase().includes('зарплата')) || accounts.find(a => a.id === '8');
    if (!assetAcc)   assetAcc   = accounts.find(a => a.type === 'ASSET'   && a.name.toLowerCase().includes('касса'))    || accounts.find(a => a.id === '1');

    if (!expenseAcc || !assetAcc) { notify('Ошибка: счета зарплаты не настроены', 'error'); return; }

    if (!/^\d{4}-\d{2}$/.test(payPeriod)) { notify('Выберите месяц ведомости', 'warning'); return; }
    if (payPeriod > currentMonthKey()) { notify('Нельзя начислить зарплату за будущий месяц', 'warning'); return; }
    // Проверка до первой проводки: иначе ведомость оборвалась бы на середине.
    try {
      assertOpenPeriod(payrollDate(payPeriod));
    } catch (e: any) {
      notify(e.message, 'error');
      return;
    }

    const pieceRateEmployees = activeEmployees.filter(e => e.payType === 'PIECE_RATE');
    if (pieceRateEmployees.length > 0) {
      setPendingPayrollAccounts({ expenseAcc, assetAcc });
      setIsPieceRateModalOpen(true);
    } else {
      openConfirm(() => processPayroll({}, expenseAcc!, assetAcc!), { title: 'Начисление зарплаты', description: payrollConfirmText(), confirmLabel: 'Начислить', confirmClass: 'bg-[var(--mint)]' });
    }
  };

  /** Подтверждение называет месяц и дату проводок и предупреждает о повторе. */
  const payrollConfirmText = () => {
    const label = monthLabel(payPeriod);
    const date = payrollDate(payPeriod).split('-').reverse().join('.');
    const repeat = payrollRuns.some(run => run.period === label)
      ? ` Внимание: ведомость за ${label} уже есть — будет начислено повторно.`
      : '';
    return `${t('payroll.pay.confirm')} Период: ${label}, дата проводок: ${date}.${repeat}`;
  };

  const handlePieceRateConfirm = (units: Record<string, number>) => {
    if (!pendingPayrollAccounts) return;
    setIsPieceRateModalOpen(false);
    openConfirm(() => {
      processPayroll(units, pendingPayrollAccounts!.expenseAcc, pendingPayrollAccounts!.assetAcc);
      setPendingPayrollAccounts(null);
    }, { title: 'Начисление зарплаты', description: payrollConfirmText(), confirmLabel: 'Начислить', confirmClass: 'bg-[var(--mint)]' });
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
            <input
              type="month"
              value={payPeriod}
              max={currentMonthKey()}
              onChange={(e) => setPayPeriod(e.target.value)}
              title="Месяц ведомости"
              aria-label="Месяц ведомости"
              className="px-3 py-2 bg-[var(--bg-surface)] border border-[var(--border-hair)] rounded-lg text-sm text-[var(--text-1)] outline-none focus:ring-2 focus:ring-[var(--iris)]"
            />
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

        {/* Основные вкладки */}
        <div className="flex space-x-1 border-b border-[var(--border-hair)]">
          {([['employees', 'Сотрудники'], ['ledger', 'Ведомость']] as const).map(([tab, label]) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`px-5 py-2.5 text-sm font-semibold border-b-2 transition-colors ${
                activeTab === tab
                  ? 'border-[var(--iris)] text-[var(--iris)]'
                  : 'border-transparent text-[var(--text-2)] hover:text-[var(--text-1)]'
              }`}
            >
              {label}
              {tab === 'ledger' && payrollRuns.length > 0 && (
                <span className="ml-1.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-[var(--iris)] text-white">{payrollRuns.length}</span>
              )}
            </button>
          ))}
        </div>

        {/* Вкладка: Сотрудники */}
        {activeTab === 'employees' && <>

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

        </>}

        {/* Вкладка: Ведомость */}
        {activeTab === 'ledger' && (
          <div className="space-y-6">
            {payrollRuns.length === 0 ? (
              <div className="py-16 text-center text-[var(--text-2)]">
                Ведомости отсутствуют. Нажмите «Начислить ЗП» для создания первой ведомости.
              </div>
            ) : (
              payrollRuns.map(run => {
                const totals = run.rows.reduce((acc, r) => ({ gross: acc.gross + r.gross, income: acc.income + r.income, social: acc.social + r.social, net: acc.net + r.net }), { gross: 0, income: 0, social: 0, net: 0 });
                return (
                  <div key={run.id} className="bg-[var(--bg-surface)] rounded-xl border border-[var(--border-hair)] overflow-hidden">
                    <div className="px-4 py-3 bg-[var(--bg-sunken)] flex justify-between items-center gap-3">
                      <div>
                        <span className="font-semibold text-[var(--text-1)] capitalize">{run.period}</span>
                        <span className="ml-3 text-xs text-[var(--text-3)]">{run.date}</span>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="text-sm font-bold text-[var(--mint)]">К выплате: {formatCurrency(totals.net)}</div>
                        <button
                          onClick={() => handlePrintRun(run)}
                          className="p-1.5 rounded-lg text-[var(--text-3)] hover:text-[var(--iris)] hover:bg-[var(--bg-canvas)] transition-colors"
                          title="Распечатать ведомость"
                        >
                          <Icon name="printer" className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => openConfirm(() => {
                            // Аннулировать проводки этой ведомости
                            const toVoid = transactions.filter(tx => {
                              if (tx.status === 'VOIDED' || tx.status === 'VOID') return false;
                              if (run.refPrefix) return tx.reference?.startsWith(run.refPrefix);
                              // Fallback для старых ведомостей без refPrefix: по дате и сотруднику
                              return tx.date === run.date && run.rows.some(r => r.empId === (tx as any).employeeId);
                            });
                            toVoid.forEach(tx => { try { voidTransaction(tx.id); } catch {} });
                            // Удалить запись ведомости
                            const updated = payrollRuns.filter(r => r.id !== run.id);
                            setPayrollRuns(updated);
                            PayrollRunsRepo.delete(run.id).catch(e =>
                              console.error('Failed to delete payroll run', e)
                            );
                            notify(`Ведомость удалена, аннулировано проводок: ${toVoid.length}`, 'success');
                          }, { title: 'Удалить ведомость', description: `Удалить ведомость за ${run.period} и аннулировать все её проводки в журнале?`, confirmLabel: 'Удалить', confirmClass: 'bg-[var(--red,#e53935)]' })}
                          className="p-1.5 rounded-lg text-[var(--text-3)] hover:text-[var(--coral)] hover:bg-[var(--bg-canvas)] transition-colors"
                          title="Удалить ведомость"
                        >
                          <Icon name="trash" className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead className="text-xs uppercase text-[var(--text-3)] border-b border-[var(--border-hair)]">
                          <tr>
                            <th className="px-4 py-2.5 text-left">Сотрудник</th>
                            <th className="px-4 py-2.5 text-right">Начислено (брутто)</th>
                            <th className="px-4 py-2.5 text-right text-[var(--coral)]">НДФЛ</th>
                            <th className="px-4 py-2.5 text-right text-[var(--coral)]">Соц. взносы</th>
                            <th className="px-4 py-2.5 text-right font-bold">К выплате (нетто)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border-hair)]">
                          {run.rows.map(row => (
                            <tr key={row.empId} className="hover:bg-[var(--bg-sunken)]/40 transition-colors">
                              <td className="px-4 py-2.5 font-medium text-[var(--text-1)]">{row.name}</td>
                              <td className="px-4 py-2.5 text-right font-mono text-[var(--text-2)]">{formatCurrency(row.gross)}</td>
                              <td className="px-4 py-2.5 text-right font-mono text-[var(--coral)]">− {formatCurrency(row.income)}</td>
                              <td className="px-4 py-2.5 text-right font-mono text-[var(--coral)]">− {formatCurrency(row.social)}</td>
                              <td className="px-4 py-2.5 text-right font-mono font-bold text-[var(--mint)]">{formatCurrency(row.net)}</td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot className="border-t-2 border-[var(--border-hair)] bg-[var(--bg-sunken)] text-sm font-bold">
                          <tr>
                            <td className="px-4 py-2.5 text-[var(--text-2)] uppercase text-xs tracking-wide">Итого</td>
                            <td className="px-4 py-2.5 text-right font-mono">{formatCurrency(totals.gross)}</td>
                            <td className="px-4 py-2.5 text-right font-mono text-[var(--coral)]">− {formatCurrency(totals.income)}</td>
                            <td className="px-4 py-2.5 text-right font-mono text-[var(--coral)]">− {formatCurrency(totals.social)}</td>
                            <td className="px-4 py-2.5 text-right font-mono text-[var(--mint)] text-base">{formatCurrency(totals.net)}</td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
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
        className="w-[min(96vw,700px)]"
      >
        {payrollSummary && (
          <div className="space-y-4">
            <div className="rounded-lg border border-[var(--border-hair)] overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-[var(--bg-sunken)] text-xs uppercase text-[var(--text-3)]">
                  <tr>
                    <th className="px-3 py-2 text-left">Сотрудник</th>
                    <th className="px-3 py-2 text-right whitespace-nowrap">Брутто</th>
                    <th className="px-3 py-2 text-right whitespace-nowrap">НДФЛ</th>
                    <th className="px-3 py-2 text-right whitespace-nowrap">Соц.</th>
                    <th className="px-3 py-2 text-right font-bold whitespace-nowrap">Нетто</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hair)]">
                  {payrollSummary.map((row, i) => (
                    <tr key={i} className="hover:bg-[var(--bg-sunken)]/40">
                      <td className="px-3 py-2 text-[var(--text-1)]">{row.name}</td>
                      <td className="px-3 py-2 text-right font-mono text-[var(--text-2)] whitespace-nowrap">{formatCurrency(row.gross)}</td>
                      <td className="px-3 py-2 text-right font-mono text-[var(--coral)] whitespace-nowrap">{formatCurrency(row.income)}</td>
                      <td className="px-3 py-2 text-right font-mono text-[var(--coral)] whitespace-nowrap">{formatCurrency(row.social)}</td>
                      <td className="px-3 py-2 text-right font-mono font-bold text-[var(--mint)] whitespace-nowrap">{formatCurrency(row.net)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-[var(--bg-sunken)] font-bold text-xs">
                  <tr>
                    <td className="px-3 py-2 text-[var(--text-2)] uppercase tracking-wide">Итого</td>
                    <td className="px-3 py-2 text-right font-mono whitespace-nowrap">{formatCurrency(payrollSummary.reduce((s, r) => s + r.gross, 0))}</td>
                    <td className="px-3 py-2 text-right font-mono text-[var(--coral)] whitespace-nowrap">{formatCurrency(payrollSummary.reduce((s, r) => s + r.income, 0))}</td>
                    <td className="px-3 py-2 text-right font-mono text-[var(--coral)] whitespace-nowrap">{formatCurrency(payrollSummary.reduce((s, r) => s + r.social, 0))}</td>
                    <td className="px-3 py-2 text-right font-mono text-[var(--mint)] whitespace-nowrap">{formatCurrency(payrollSummary.reduce((s, r) => s + r.net, 0))}</td>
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

      {/* Скрытый блок для печати ведомости */}
      {printingRun && (() => {
        const totals = printingRun.rows.reduce((acc, r) => ({ gross: acc.gross + r.gross, income: acc.income + r.income, social: acc.social + r.social, net: acc.net + r.net }), { gross: 0, income: 0, social: 0, net: 0 });
        return (
          <div id="payroll-run-print-area" className="hidden print:block bg-white text-black p-8 text-sm">
            <div className="flex justify-between items-start mb-6">
              <div>
                <h1 className="text-lg font-bold uppercase">{settings.companyName}</h1>
                <p className="text-xs text-black/60">{settings.taxId}</p>
              </div>
              <div className="text-right">
                <h2 className="font-bold text-base">ВЕДОМОСТЬ НАЧИСЛЕНИЯ ЗАРПЛАТЫ</h2>
                <p className="text-xs text-black/60 capitalize">{printingRun.period} · {printingRun.date}</p>
              </div>
            </div>
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b-2 border-black/40 bg-black/[0.05]">
                  <th className="py-2 px-3 text-left">Сотрудник</th>
                  <th className="py-2 px-3 text-right">Начислено (брутто)</th>
                  <th className="py-2 px-3 text-right">НДФЛ</th>
                  <th className="py-2 px-3 text-right">Соц. взносы</th>
                  <th className="py-2 px-3 text-right font-bold">К выплате (нетто)</th>
                </tr>
              </thead>
              <tbody>
                {printingRun.rows.map(row => (
                  <tr key={row.empId} className="border-b border-black/15">
                    <td className="py-2 px-3 font-medium">{row.name}</td>
                    <td className="py-2 px-3 text-right">{formatCurrency(row.gross)}</td>
                    <td className="py-2 px-3 text-right">− {formatCurrency(row.income)}</td>
                    <td className="py-2 px-3 text-right">− {formatCurrency(row.social)}</td>
                    <td className="py-2 px-3 text-right font-bold">{formatCurrency(row.net)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-black/40 font-bold bg-black/[0.05]">
                  <td className="py-2 px-3 uppercase text-xs tracking-wide">Итого</td>
                  <td className="py-2 px-3 text-right">{formatCurrency(totals.gross)}</td>
                  <td className="py-2 px-3 text-right">− {formatCurrency(totals.income)}</td>
                  <td className="py-2 px-3 text-right">− {formatCurrency(totals.social)}</td>
                  <td className="py-2 px-3 text-right text-base">{formatCurrency(totals.net)}</td>
                </tr>
              </tfoot>
            </table>
            <div className="mt-10 flex justify-between text-xs text-black/40 border-t border-black/20 pt-4">
              <span>Подпись руководителя: ___________________</span>
              <span>Главный бухгалтер: ___________________</span>
            </div>
          </div>
        );
      })()}
      <style>{`
        @media print {
          body > * { display: none !important; }
          #payroll-run-print-area { display: block !important; }
        }
      `}</style>
    </>
  );
};
