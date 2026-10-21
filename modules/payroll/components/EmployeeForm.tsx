import React, { useState } from 'react';
import { Employee, EmployeeStatus, EmployeePayType } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';
import { Input } from '../../../components/Input';
import { Field } from '../../../components/Field';
import { Select } from '../../../components/primitives';
import { todayISO } from '../../../utils/dates';

interface EmployeeFormProps {
  onSave: (data: Omit<Employee, 'id'>) => void;
  onCancel: () => void;
  initialData?: Employee;
}

export const EmployeeForm: React.FC<EmployeeFormProps> = ({ onSave, onCancel, initialData }) => {
  const { t } = useLanguage();
  const [formData, setFormData] = useState({
    firstName: initialData?.firstName ?? '',
    lastName: initialData?.lastName ?? '',
    middleName: initialData?.middleName ?? '',
    position: initialData?.position ?? '',
    department: initialData?.department ?? '',
    salary: initialData?.salary?.toString() ?? '',
    status: (initialData?.status ?? 'ACTIVE') as EmployeeStatus,
    joinedDate: initialData?.joinedDate ?? todayISO(),
    payType: (initialData?.payType ?? 'FIXED') as EmployeePayType,
    pieceRate: initialData?.pieceRate?.toString() ?? '',
    bonusRate: initialData?.bonusRate?.toString() ?? '0',
    incomeTaxRate: initialData?.incomeTaxRate?.toString() ?? '10',
    socialRate: initialData?.socialRate?.toString() ?? '2',
  });

  const handleArrowNav = (e: React.KeyboardEvent<HTMLFormElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const active = document.activeElement as HTMLElement;
    if (active.tagName !== 'INPUT') return;
    const inputs = Array.from(
      e.currentTarget.querySelectorAll<HTMLInputElement>('input:not([disabled]):not([type="hidden"])')
    );
    const idx = inputs.indexOf(active as HTMLInputElement);
    if (idx === -1) return;
    e.preventDefault();
    const next = e.key === 'ArrowDown' ? inputs[idx + 1] : inputs[idx - 1];
    next?.focus();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      ...formData,
      salary: Number(formData.salary),
      pieceRate: formData.payType === 'PIECE_RATE' ? Number(formData.pieceRate) : undefined,
      bonusRate: Number(formData.bonusRate),
      incomeTaxRate: Number(formData.incomeTaxRate),
      socialRate: Number(formData.socialRate),
    });
  };

  const baseSalary = Number(formData.salary) || 0;
  const pieceRate = Number(formData.pieceRate) || 0;
  const bonusRate = Number(formData.bonusRate) || 0;
  const incomeTaxRate = Number(formData.incomeTaxRate) || 0;
  const socialRate = Number(formData.socialRate) || 0;
  const grossSalary = formData.payType === 'PIECE_RATE' ? pieceRate : baseSalary * (1 + bonusRate / 100);
  const bonus = formData.payType === 'FIXED' ? baseSalary * bonusRate / 100 : 0;
  const incomeTax = grossSalary * incomeTaxRate / 100;
  const social = grossSalary * socialRate / 100;
  const netSalary = grossSalary - incomeTax - social;

  return (
    <form onSubmit={handleSubmit} onKeyDown={handleArrowNav} className="space-y-5">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label={t('payroll.form.firstname')} required>
          <Input
            type="text"
            required
            value={formData.firstName}
            onChange={e => setFormData({ ...formData, firstName: e.target.value })}
            variant="toolbar"
          />
        </Field>
        <Field label={t('payroll.form.lastname')} required>
          <Input
            type="text"
            required
            value={formData.lastName}
            onChange={e => setFormData({ ...formData, lastName: e.target.value })}
            variant="toolbar"
          />
        </Field>
      </div>

      <Field label="Отчество">
        <Input
          type="text"
          value={formData.middleName}
          onChange={e => setFormData({ ...formData, middleName: e.target.value })}
          variant="toolbar"
          placeholder="Байрамович"
        />
      </Field>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label={t('payroll.form.position')} required>
          <Input
            type="text"
            required
            value={formData.position}
            onChange={e => setFormData({ ...formData, position: e.target.value })}
            variant="toolbar"
          />
        </Field>
        <Field label={t('payroll.form.department')} required>
          <Input
            type="text"
            required
            value={formData.department}
            onChange={e => setFormData({ ...formData, department: e.target.value })}
            variant="toolbar"
          />
        </Field>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label={t('payroll.form.salary')} required>
          <Input
            type="number"
            required
            min="0"
            value={formData.salary}
            onChange={e => setFormData({ ...formData, salary: e.target.value })}
            variant="toolbar"
            inputMode="decimal"
          />
        </Field>
        <Field label={t('payroll.form.joined_date')} required>
          <Input
            type="date"
            required
            value={formData.joinedDate}
            onChange={e => setFormData({ ...formData, joinedDate: e.target.value })}
            variant="toolbar"
          />
        </Field>
      </div>

      <Field label="Тип оплаты">
        <Select
          value={formData.payType}
          onValueChange={value => setFormData({ ...formData, payType: value as EmployeePayType })}
          options={[
            { value: 'FIXED', label: 'Повременная (оклад)' },
            { value: 'PIECE_RATE', label: 'Сдельная (расценка за единицу)' },
          ]}
          triggerClassName="w-full rounded-xl bg-[var(--bg-sunken)] border-[var(--border-hair)] text-[var(--text-1)]"
        />
      </Field>

      {formData.payType === 'PIECE_RATE' && (
        <Field
          label="Расценка за единицу (ТМТ)"
          hint="Поле «Оклад» используется как минимальная гарантированная сумма (можно оставить 0)"
        >
          <Input
            type="number"
            required
            min="0"
            step="0.01"
            value={formData.pieceRate}
            onChange={e => setFormData({ ...formData, pieceRate: e.target.value })}
            variant="toolbar"
            inputMode="decimal"
            placeholder="Например: 15.00"
          />
        </Field>
      )}

      <div className="rounded-[20px] border border-[var(--border-hair)] bg-[var(--bg-surface)] p-4 space-y-3">
        <p className="text-sm font-semibold text-[var(--text-1)]">Налоги и премия</p>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <Field label="Премия (%)">
            <Input
              type="number"
              min="0"
              max="100"
              step="0.1"
              value={formData.bonusRate}
              onChange={e => setFormData({ ...formData, bonusRate: e.target.value })}
              variant="toolbar"
              inputMode="decimal"
            />
          </Field>
          <Field label="НДФЛ (%)">
            <Input
              type="number"
              min="0"
              max="100"
              step="0.1"
              value={formData.incomeTaxRate}
              onChange={e => setFormData({ ...formData, incomeTaxRate: e.target.value })}
              variant="toolbar"
              inputMode="decimal"
            />
          </Field>
          <Field label="Соцотчисления (%)">
            <Input
              type="number"
              min="0"
              max="100"
              step="0.1"
              value={formData.socialRate}
              onChange={e => setFormData({ ...formData, socialRate: e.target.value })}
              variant="toolbar"
              inputMode="decimal"
            />
          </Field>
        </div>

        {grossSalary > 0 && (
          <div className="rounded-xl bg-[var(--bg-sunken)] p-3 text-xs space-y-1">
            <div className="flex justify-between text-[var(--text-2)]">
              <span>Базовый оклад</span>
              <span className="font-mono">{baseSalary.toLocaleString('ru-RU', { minimumFractionDigits: 2 })} ТМТ</span>
            </div>
            {formData.payType === 'FIXED' && bonus > 0 && (
              <div className="flex justify-between text-[var(--mint)]">
                <span>Премия ({bonusRate}%)</span>
                <span className="font-mono">+{bonus.toLocaleString('ru-RU', { minimumFractionDigits: 2 })} ТМТ</span>
              </div>
            )}
            <div className="flex justify-between text-[var(--amber)]">
              <span>НДФЛ ({incomeTaxRate}%)</span>
              <span className="font-mono">&minus;{incomeTax.toLocaleString('ru-RU', { minimumFractionDigits: 2 })} ТМТ</span>
            </div>
            <div className="flex justify-between text-[var(--amber)]">
              <span>Соцотчисления ({socialRate}%)</span>
              <span className="font-mono">&minus;{social.toLocaleString('ru-RU', { minimumFractionDigits: 2 })} ТМТ</span>
            </div>
            <div className="flex justify-between border-t border-[var(--border-hair)] pt-1 font-bold text-[var(--text-1)]">
              <span>На руки (netSalary)</span>
              <span className="font-mono text-[var(--mint)]">{netSalary.toLocaleString('ru-RU', { minimumFractionDigits: 2 })} ТМТ</span>
            </div>
          </div>
        )}
      </div>

      <Field label={t('common.status')}>
        <Select
          value={formData.status}
          onValueChange={value => setFormData({ ...formData, status: value as EmployeeStatus })}
          options={[
            { value: 'ACTIVE', label: t('payroll.status.active') },
            { value: 'ON_LEAVE', label: t('payroll.status.on_leave') },
            { value: 'TERMINATED', label: t('payroll.status.terminated') },
          ]}
          triggerClassName="w-full rounded-xl bg-[var(--bg-sunken)] border-[var(--border-hair)] text-[var(--text-1)]"
        />
      </Field>

      <div className="flex justify-end space-x-3 pt-4 mt-6 border-t border-[var(--border-hair)]">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg px-4 py-2 text-sm font-medium text-[var(--text-2)] transition-colors hover:bg-[var(--bg-sunken)] hover:text-[var(--text-1)]"
        >
          {t('common.cancel')}
        </button>
        <button
          type="submit"
          className="rounded-lg bg-[var(--iris)] px-4 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:brightness-105"
        >
          {t('common.save')}
        </button>
      </div>
    </form>
  );
};