import React, { useState } from 'react';
import { Employee, EmployeeStatus, EmployeePayType } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';

interface EmployeeFormProps {
  onSave: (data: Omit<Employee, 'id'>) => void;
  onCancel: () => void;
}

export const EmployeeForm: React.FC<EmployeeFormProps> = ({ onSave, onCancel }) => {
  const { t } = useLanguage();
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    position: '',
    department: '',
    salary: '',
    status: 'ACTIVE' as EmployeeStatus,
    joinedDate: new Date().toISOString().split('T')[0],
    payType: 'FIXED' as EmployeePayType,
    pieceRate: '',
    bonusRate: '0',
    incomeTaxRate: '10',
    socialRate: '2',
  });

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

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
            {t('payroll.form.firstname')}
          </label>
          <input
            type="text"
            required
            value={formData.firstName}
            onChange={e => setFormData({...formData, firstName: e.target.value})}
            className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
            {t('payroll.form.lastname')}
          </label>
          <input
            type="text"
            required
            value={formData.lastName}
            onChange={e => setFormData({...formData, lastName: e.target.value})}
            className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
            {t('payroll.form.position')}
          </label>
          <input
            type="text"
            required
            value={formData.position}
            onChange={e => setFormData({...formData, position: e.target.value})}
            className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
            {t('payroll.form.department')}
          </label>
          <input
            type="text"
            required
            value={formData.department}
            onChange={e => setFormData({...formData, department: e.target.value})}
            className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
            {t('payroll.form.salary')}
          </label>
          <input
            type="number"
            required
            min="0"
            value={formData.salary}
            onChange={e => setFormData({...formData, salary: e.target.value})}
            className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary font-mono"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
            {t('payroll.form.joined_date')}
          </label>
          <input
            type="date"
            required
            value={formData.joinedDate}
            onChange={e => setFormData({...formData, joinedDate: e.target.value})}
            className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
          Тип оплаты
        </label>
        <select
          value={formData.payType}
          onChange={e => setFormData({...formData, payType: e.target.value as EmployeePayType})}
          className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary"
        >
          <option value="FIXED">Повременная (оклад)</option>
          <option value="PIECE_RATE">Сдельная (расценка за единицу)</option>
        </select>
      </div>

      {formData.payType === 'PIECE_RATE' && (
        <div>
          <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
            Расценка за единицу (ТМТ)
          </label>
          <input
            type="number"
            required
            min="0"
            step="0.01"
            value={formData.pieceRate}
            onChange={e => setFormData({...formData, pieceRate: e.target.value})}
            className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary font-mono"
            placeholder="Например: 15.00"
          />
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
            Поле «Оклад» используется как минимальная гарантированная сумма (можно оставить 0)
          </p>
        </div>
      )}

      {/* Rates */}
      <div className="border border-light-border dark:border-dark-border rounded-lg p-4 space-y-3">
        <p className="text-sm font-semibold text-light-text dark:text-dark-text">Налоги и премия</p>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-light-textSec dark:text-dark-textSec mb-1">
              Премия (%)
            </label>
            <input
              type="number"
              min="0"
              max="100"
              step="0.1"
              value={formData.bonusRate}
              onChange={e => setFormData({...formData, bonusRate: e.target.value})}
              className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-light-textSec dark:text-dark-textSec mb-1">
              НДФЛ (%)
            </label>
            <input
              type="number"
              min="0"
              max="100"
              step="0.1"
              value={formData.incomeTaxRate}
              onChange={e => setFormData({...formData, incomeTaxRate: e.target.value})}
              className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-light-textSec dark:text-dark-textSec mb-1">
              Соцотчисления (%)
            </label>
            <input
              type="number"
              min="0"
              max="100"
              step="0.1"
              value={formData.socialRate}
              onChange={e => setFormData({...formData, socialRate: e.target.value})}
              className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary font-mono text-sm"
            />
          </div>
        </div>
        {/* Live net salary preview */}
        {(() => {
          const base = Number(formData.salary) || 0;
          const rate = formData.payType === 'PIECE_RATE' ? Number(formData.pieceRate) || 0 : base;
          const gross = formData.payType === 'PIECE_RATE' ? rate : base * (1 + Number(formData.bonusRate) / 100);
          const bonus = formData.payType === 'FIXED' ? base * Number(formData.bonusRate) / 100 : 0;
          const incomeTax = gross * Number(formData.incomeTaxRate) / 100;
          const social = gross * Number(formData.socialRate) / 100;
          const net = gross - incomeTax - social;
          if (gross <= 0) return null;
          return (
            <div className="mt-2 bg-gray-50 dark:bg-gray-800 rounded-lg p-3 text-xs space-y-1">
              <div className="flex justify-between text-light-textSec dark:text-dark-textSec">
                <span>Базовый оклад</span>
                <span className="font-mono">{base.toLocaleString('ru-RU', {minimumFractionDigits: 2})} ТМТ</span>
              </div>
              {formData.payType === 'FIXED' && Number(formData.bonusRate) > 0 && (
                <div className="flex justify-between text-green-600 dark:text-green-400">
                  <span>Премия ({formData.bonusRate}%)</span>
                  <span className="font-mono">+{bonus.toLocaleString('ru-RU', {minimumFractionDigits: 2})} ТМТ</span>
                </div>
              )}
              <div className="flex justify-between text-orange-600 dark:text-orange-400">
                <span>НДФЛ ({formData.incomeTaxRate}%)</span>
                <span className="font-mono">&minus;{incomeTax.toLocaleString('ru-RU', {minimumFractionDigits: 2})} ТМТ</span>
              </div>
              <div className="flex justify-between text-orange-600 dark:text-orange-400">
                <span>Соцотчисления ({formData.socialRate}%)</span>
                <span className="font-mono">&minus;{social.toLocaleString('ru-RU', {minimumFractionDigits: 2})} ТМТ</span>
              </div>
              <div className="flex justify-between font-bold text-light-text dark:text-dark-text border-t border-light-border dark:border-dark-border pt-1">
                <span>На руки (netSalary)</span>
                <span className="font-mono text-green-600 dark:text-green-400">{net.toLocaleString('ru-RU', {minimumFractionDigits: 2})} ТМТ</span>
              </div>
            </div>
          );
        })()}
      </div>

      <div>
        <label className="block text-sm font-medium text-light-textSec dark:text-dark-textSec mb-1">
          {t('common.status')}
        </label>
        <select
          value={formData.status}
          onChange={e => setFormData({...formData, status: e.target.value as EmployeeStatus})}
          className="w-full bg-light-bg dark:bg-dark-bg border border-light-border dark:border-dark-border rounded-lg px-3 py-2 text-light-text dark:text-dark-text outline-none focus:ring-2 focus:ring-primary"
        >
          <option value="ACTIVE">{t('payroll.status.active')}</option>
          <option value="ON_LEAVE">{t('payroll.status.on_leave')}</option>
          <option value="TERMINATED">{t('payroll.status.terminated')}</option>
        </select>
      </div>

      <div className="flex justify-end space-x-3 pt-4 border-t border-light-border dark:border-dark-border mt-6">
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 rounded-lg text-sm font-medium text-light-textSec dark:text-dark-textSec hover:text-light-text dark:hover:text-dark-text hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
        >
          {t('common.cancel')}
        </button>
        <button
          type="submit"
          className="px-4 py-2 rounded-lg text-sm font-medium bg-primary-500 text-white hover:bg-primary-600 transition-colors shadow-sm"
        >
          {t('common.save')}
        </button>
      </div>
    </form>
  );
};