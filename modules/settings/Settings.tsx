import React, { useState, useEffect, useRef } from 'react';
import { useLanguage } from '../../context/LanguageContext';
import { Language, Account, Transaction, AccountType, AccountMapping } from '../../types';
import { useTheme } from '../../hooks/useTheme';
import { Icon } from '../../components/Icons';
import { readExcelFile } from '../../utils/excel';
import { createBackup, downloadBackup, restoreBackup } from '../../utils/backup';
import { useAccounting } from '../../context/AccountingContext';
import { useNotification } from '../../context/NotificationContext';
import { useAuth } from '../../context/AuthContext';
import { checkAndFixIntegrity } from '../../utils/integrity';
import { AuditLogTable } from './components/AuditLogTable';
import { ErrorMonitoringSettings } from './components/ErrorMonitoringSettings';
import { LicenseSettings } from './components/LicenseSettings';
import Dexie from 'dexie';
import { resetDatabase } from '../../db/sql/connection';
import { Dialog } from '../../components/primitives/Dialog';
import { Button } from '../../components/Button';
import { newId } from '../../utils/id';

export const Settings: React.FC = () => {
  const { language, setLanguage, t } = useLanguage();
  const { theme, changeTheme } = useTheme();
  const { importData, settings, updateSettings, accounts, transactions, logAction, auditLog, clearAuditLog, warehouses, addWarehouse, deleteWarehouse } = useAccounting();
  const { notify } = useNotification();
  const { isDevMode, isDevModeAvailable, setDevMode, changePin } = useAuth();

  const [localSettings, setLocalSettings] = useState(settings);
  const [importStatus, setImportStatus] = useState<string>('');
  const [newPin, setNewPin] = useState('');
  const [newWarehouseName, setNewWarehouseName] = useState('');
  const restoreInputRef = useRef<HTMLInputElement>(null);
  const pendingRestoreFile = useRef<File | null>(null);
  const pendingImportData = useRef<{ accounts: Account[]; transactions: Transaction[] } | null>(null);

  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean;
    title: string;
    message: string;
    confirmLabel: string;
    variant: 'destructive' | 'primary';
    action: (() => void) | null;
  }>({ open: false, title: '', message: '', confirmLabel: '', variant: 'destructive', action: null });

  const openConfirm = (
    title: string,
    message: string,
    confirmLabel: string,
    variant: 'destructive' | 'primary',
    action: () => void,
  ) => setConfirmDialog({ open: true, title, message, confirmLabel, variant, action });

  const handleConfirm = () => {
    confirmDialog.action?.();
    setConfirmDialog(prev => ({ ...prev, open: false, action: null }));
  };

  useEffect(() => {
    setLocalSettings(settings);
  }, [settings]);

  const handleSaveSettings = () => {
    updateSettings(localSettings);
    notify(t('settings.save') + '!', 'success');
  };

  const handleRateChange = (currency: string, value: string) => {
    setLocalSettings({
      ...localSettings,
      exchangeRates: {
        ...localSettings.exchangeRates,
        [currency]: Number(value)
      }
    });
  };

  const handleResetData = () => {
    openConfirm(
      t('settings.reset.btn'),
      t('settings.reset.desc'),
      t('settings.reset.btn'),
      'destructive',
      async () => {
        logAction('RESET_DATA', 'Factory Reset');
        const GAS_KEYS = [
          'gas_accounts', 'gas_transactions', 'gas_settings',
          'gas_employees', 'gas_inventory', 'gas_assets',
          'gas_recurring', 'gas_warehouses', 'gas_audit',
          'gas_invoices', 'gas_bills', 'gas_contacts',
          'gas_projects', 'gas_boms', 'gas_workorders',
          'gas_purchaseorders', 'gas_payroll',
        ];
        GAS_KEYS.forEach(k => localStorage.removeItem(k));
        // SQLite is the live store; without this the reload would simply read
        // all of the supposedly deleted data straight back in.
        try { await resetDatabase(); } catch (e) {
          console.warn('[Reset] SQLite reset failed:', e);
        }
        // The legacy stores are wiped too, so a reset cannot be undone by the
        // importer bringing the old rows back on the next start.
        try { await Dexie.delete('GAS_DB'); } catch (e) {
          console.warn('[Reset] IndexedDB delete failed:', e);
        }
        notify(t('settings.reset.desc'), 'warning');
        setTimeout(() => window.location.reload(), 800);
      },
    );
  };

  const handleBackupDownload = async () => {
    try {
      // Reading the database is asynchronous now, so a failure here is possible
      // and must not leave the user thinking a backup was written.
      const backup = await createBackup();
      downloadBackup(backup);
      logAction('BACKUP_RESTORE', 'Backup created');
      notify(t('settings.backup.success'), 'success');
    } catch (error) {
      console.error('[Backup] Failed to create backup', error);
      notify(t('settings.backup.error'), 'error');
    }
  };

  const handleBackupRestore = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    pendingRestoreFile.current = file;
    if (restoreInputRef.current) restoreInputRef.current.value = '';

    openConfirm(
      t('settings.backup.restore'),
      t('common.confirm_action'),
      t('settings.backup.restore'),
      'primary',
      async () => {
        const f = pendingRestoreFile.current;
        if (!f) return;
        try {
          await restoreBackup(f);
          notify(t('settings.backup.success'), 'success');
          setTimeout(() => window.location.reload(), 1000);
        } catch (error) {
          notify(t('settings.backup.error'), 'error');
          console.error(error);
        }
      },
    );
  };

  const handleChangePin = () => {
    if (newPin.length === 4 && /^\d+$/.test(newPin)) {
      changePin(newPin);
      setNewPin('');
      logAction('UPDATE_SETTINGS', 'PIN Changed');
      notify(t('settings.security.pin_updated'), 'success');
    } else {
      notify(t('auth.error'), 'error');
    }
  };

  const handleAddWarehouse = () => {
    if (newWarehouseName) {
      addWarehouse({ name: newWarehouseName, isDefault: false });
      setNewWarehouseName('');
      notify(t('common.save'), 'success');
    }
  };

  const handleIntegrityCheck = () => {
    const report = checkAndFixIntegrity(accounts, transactions);

    if (report.errors.length > 0) {
      console.warn('Integrity Report:', report.errors);
      const driftError = report.errors.find(e => e.includes('balance drift'));

      if (driftError) {
        openConfirm(
          t('settings.integrity.check'),
          t('common.confirm_action'),
          t('common.confirm'),
          'primary',
          () => {
            importData(report.recalculatedAccounts, transactions);
            logAction('UPDATE_SETTINGS', 'Integrity Fix');
            notify(t('settings.integrity.check'), 'success');
          },
        );
      } else {
        notify('Critical Errors Found', 'error');
      }
    } else {
      notify(t('compliance.no_issues'), 'success');
    }
  };

  const handleExcelImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImportStatus(t('common.loading'));

    try {
      const rawData = await readExcelFile(file);
      
      if (rawData.length === 0) {
        throw new Error('Empty file');
      }

      const firstRow = rawData[0];
      let importedAccounts: Account[] = [];
      let importedTransactions: Transaction[] = [];

      if ('code' in firstRow && 'type' in firstRow) {
        importedAccounts = rawData.map((row: any) => ({
          id: row.id || newId(),
          code: String(row.code),
          name: String(row.name),
          type: String(row.type).toUpperCase() as AccountType,
          balance: Number(row.balance) || 0,
          description: row.description
        }));
        setImportStatus(`Accounts: ${importedAccounts.length}`);
      } else if ('amount' in firstRow) {
        importedTransactions = rawData.map((row: any) => ({
          id: row.id || newId(),
          date: row.date || new Date().toISOString().split('T')[0],
          description: row.description,
          amount: Number(row.amount),
          debitAccountId: String(row.debitAccountId),
          creditAccountId: String(row.creditAccountId),
          debitAccountName: row.debitAccountName,
          creditAccountName: row.creditAccountName,
          reference: row.reference
        }));
        setImportStatus(`Transactions: ${importedTransactions.length}`);
      } else {
        throw new Error('Unknown format');
      }

      pendingImportData.current = { accounts: importedAccounts, transactions: importedTransactions };
      openConfirm(
        t('common.import_excel'),
        t('common.confirm_action'),
        t('common.confirm'),
        'primary',
        () => {
          const d = pendingImportData.current;
          if (!d) return;
          importData(d.accounts.length > 0 ? d.accounts : [], d.transactions.length > 0 ? d.transactions : []);
          notify(t('common.import_success'), 'success');
          setImportStatus('');
        },
      );

    } catch (err: any) {
      console.error(err);
      setImportStatus(`Error: ${err.message}`);
      notify(err.message, 'error');
    }
  };

  const renderAccountSelect = (label: string, field: keyof AccountMapping, filterType?: AccountType) => {
    const filteredAccounts = filterType ? accounts.filter(a => a.type === filterType) : accounts;
    
    return (
      <div>
        <label className="block text-sm font-medium text-[var(--text-2)] mb-1">
          {label}
        </label>
        <select
          value={localSettings.accountMapping[field] || ''}
          onChange={(e) => setLocalSettings({
            ...localSettings,
            accountMapping: { ...localSettings.accountMapping, [field]: e.target.value }
          })}
          className="w-full bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] outline-none focus:ring-2 focus:ring-[var(--iris)] text-sm"
        >
          <option value="">-- {t('common.add')} --</option>
          {filteredAccounts.map(acc => (
            <option key={acc.id} value={acc.id}>
              {acc.code} - {acc.name}
            </option>
          ))}
        </select>
      </div>
    );
  };

  return (
    <div className="p-4 md:p-6 max-w-4xl mx-auto space-y-8 pb-20">
      <div>
        <h1 className="text-2xl font-bold text-[var(--text-1)]">{t('settings.title')}</h1>
        <p className="text-[var(--text-2)] text-sm">{t('settings.subtitle')}</p>
      </div>

      {/* Exchange Rates */}
      <section className="bg-[var(--bg-surface)] rounded-xl border border-[var(--border-hair)] p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-[var(--text-1)] mb-4 flex items-center">
          <Icon name="wallet" className="w-5 h-5 mr-2 text-[var(--amber)]" />
          {t('settings.rates.title')}
        </h2>
        <p className="text-sm text-[var(--text-2)] mb-4">
          {t('settings.rates.desc')}
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {['USD', 'EUR', 'RUB', 'CNY'].map(curr => (
            <div key={curr}>
              <label className="block text-xs font-bold text-[var(--text-2)] uppercase mb-1">
                {curr}
              </label>
              <input
                type="number"
                step="0.0001"
                min="0"
                value={localSettings.exchangeRates?.[curr] || 1}
                onChange={(e) => handleRateChange(curr, e.target.value)}
                className="w-full bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] font-mono focus:ring-2 focus:ring-[var(--amber)] outline-none"
              />
            </div>
          ))}
        </div>
        <div className="mt-4 flex justify-end">
          <button
            onClick={handleSaveSettings}
            className="px-4 py-2 bg-[var(--iris)] text-white rounded-lg font-medium hover:bg-[var(--iris-hover,#4a5ae8)] transition-colors shadow-sm"
          >
            {t('settings.save')}
          </button>
        </div>
      </section>

      {/* Warehouse Settings */}
      <section className="bg-[var(--bg-surface)] rounded-xl border border-[var(--border-hair)] p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-[var(--text-1)] mb-4 flex items-center">
          <Icon name="cube" className="w-5 h-5 mr-2 text-[var(--mint)]" />
          {t('settings.warehouses')}
        </h2>
        
        <div className="space-y-4">
          <div className="flex gap-2">
            <input 
              type="text"
              value={newWarehouseName}
              onChange={(e) => setNewWarehouseName(e.target.value)}
              placeholder={t('inventory.table.name')}
              className="flex-1 bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] outline-none focus:ring-2 focus:ring-[var(--iris)]"
            />
            <button
              onClick={handleAddWarehouse}
              className="px-4 py-2 bg-[var(--iris)] text-white rounded-lg font-medium hover:bg-[var(--iris-hover,#4a5ae8)] transition-colors"
            >
              {t('settings.warehouses.add')}
            </button>
          </div>

          <div className="border border-[var(--border-hair)] rounded-lg overflow-hidden">
            <table className="w-full text-left text-sm">
              <thead className="bg-[var(--bg-sunken)]">
                <tr>
                  <th className="px-4 py-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('inventory.table.name')}</th>
                  <th className="px-4 py-2 w-20"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hair)]">
                {warehouses.map(w => (
                  <tr key={w.id}>
                    <td className="px-4 py-2 text-[var(--text-1)] flex items-center">
                      {w.name}
                      {w.isDefault && <span className="ml-2 px-2 py-0.5 bg-[color:var(--iris)]/15 text-[var(--iris)] rounded-full text-xs font-bold">{t('settings.warehouses.default')}</span>}
                    </td>
                    <td className="px-4 py-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] text-right">
                      {!w.isDefault && (
                        <button onClick={() => deleteWarehouse(w.id)} className="text-[var(--coral)] hover:text-[color:var(--coral)]/80">
                          <Icon name="trash" className="w-4 h-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Security Settings */}
      <section className="bg-[var(--bg-surface)] rounded-xl border border-[var(--border-hair)] p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-[var(--text-1)] mb-4 flex items-center">
          <div className="w-5 h-5 mr-2 flex items-center justify-center">
             <span className="text-lg">🔒</span>
          </div>
          {t('settings.security')}
        </h2>
        
        <div className="space-y-6">
          {/* Dev Mode Toggle. A release build has no developer bypass, so the
              switch is not offered there rather than left dead. */}
          {isDevModeAvailable && (
            <div className="flex items-center justify-between">
              <div>
                <div className="font-medium text-[var(--text-1)]">{t('settings.security.dev_mode')}</div>
                <div className="text-xs text-[var(--text-2)]">
                  {t('auth.dev_desc')}
                </div>
              </div>
              <button
                onClick={() => setDevMode(!isDevMode)}
                className={`w-12 h-6 rounded-full p-1 transition-colors duration-200 ease-in-out ${isDevMode ? 'bg-[color:var(--mint)]' : 'bg-[var(--border-hair)]'}`}
              >
                <div className={`w-4 h-4 bg-white rounded-full shadow-md transform transition-transform duration-200 ease-in-out ${isDevMode ? 'translate-x-6' : 'translate-x-0'}`} />
              </button>
            </div>
          )}

          <div className="border-t border-[var(--border-hair)] pt-4">
             <label className="block text-sm font-medium text-[var(--text-2)] mb-2">
               {t('settings.security.change_pin')}
             </label>
             <div className="flex gap-2">
               <input
                 type="text"
                 maxLength={4}
                 value={newPin}
                 onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                 placeholder={t('settings.security.new_pin')}
                 className="bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] outline-none focus:ring-2 focus:ring-[var(--iris)] w-48 font-mono tracking-widest text-center"
               />
               <button
                 onClick={handleChangePin}
                 disabled={newPin.length !== 4}
                 className="px-4 py-2 bg-[var(--iris)] text-white rounded-lg font-medium hover:bg-[var(--iris-hover,#4a5ae8)] disabled:opacity-50 transition-colors"
               >
                 OK
               </button>
             </div>
          </div>
        </div>
      </section>

      {/* Audit Log */}
      <section className="bg-[var(--bg-surface)] rounded-xl border border-[var(--border-hair)] p-6 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-[var(--text-1)] flex items-center">
            <div className="w-5 h-5 mr-2 flex items-center justify-center text-[var(--iris)]">
               <Icon name="document-text" className="w-5 h-5" />
            </div>
            {t('settings.audit')}
          </h2>
          <button 
            onClick={clearAuditLog}
            className="text-xs text-[var(--coral)] hover:underline"
          >
            {t('common.clear')}
          </button>
        </div>
        <p className="text-sm text-[var(--text-2)] mb-4">
          {t('settings.audit.desc')}
        </p>
        <div className="max-h-64 overflow-y-auto border border-[var(--border-hair)] rounded-lg">
          <AuditLogTable logs={auditLog} />
        </div>
      </section>

      {/* Diagnostics */}
      <section className="bg-[var(--bg-surface)] rounded-xl border border-[var(--border-hair)] p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-[var(--text-1)] mb-4 flex items-center">
          <Icon name="search" className="w-5 h-5 mr-2 text-[var(--iris)]" />
          {t('settings.integrity.check')}
        </h2>
        <div className="flex items-center justify-between">
          <div>
            <div className="font-medium text-[var(--text-1)]">{t('settings.integrity.check')}</div>
            <div className="text-xs text-[var(--text-2)]">
              {t('settings.integrity.desc')}
            </div>
          </div>
          <button
            onClick={handleIntegrityCheck}
            className="px-4 py-2 bg-[color:var(--iris)]/15 text-[var(--iris)] rounded-lg font-medium hover:bg-[color:var(--iris)]/25 dark:hover:bg-[color:var(--iris)]/45 transition-colors"
          >
            {t('settings.integrity.run')}
          </button>
        </div>
      </section>

      {/* Controls & Policy */}
      <section className="bg-[var(--bg-surface)] rounded-xl border border-[var(--border-hair)] p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-[var(--text-1)] mb-4 flex items-center">
          <Icon name="calculator" className="w-5 h-5 mr-2 text-[var(--iris)]" />
          {t('settings.controls')}
        </h2>
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {/* General Controls */}
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-[var(--text-2)] mb-2">
                {t('settings.lock_date')}
              </label>
              <input 
                type="date"
                value={localSettings.lockDate || ''}
                onChange={(e) => setLocalSettings({...localSettings, lockDate: e.target.value})}
                className="w-full bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] focus:ring-2 focus:ring-[var(--iris)] outline-none"
              />
              <p className="text-xs text-[var(--text-2)] mt-1">
                {t('settings.lock_desc')}
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-[var(--text-2)] mb-2">
                {t('settings.default_tax_rate')}
              </label>
              <input 
                type="number"
                min="0"
                max="100"
                value={localSettings.defaultTaxRate}
                onChange={(e) => setLocalSettings({...localSettings, defaultTaxRate: Number(e.target.value)})}
                className="w-full bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] focus:ring-2 focus:ring-[var(--iris)] outline-none"
              />
            </div>
          </div>

          {/* Account Mapping */}
          <div className="space-y-4">
            <h3 className="text-sm font-bold text-[var(--text-1)] border-b border-[var(--border-hair)] pb-1">
              {t('settings.mapping')}
            </h3>
            
            {renderAccountSelect(t('settings.map.cash'), 'defaultCash', 'ASSET')}
            {renderAccountSelect(t('settings.map.inventory'), 'defaultInventory', 'ASSET')}
            {renderAccountSelect(t('settings.map.revenue'), 'defaultSalesRevenue', 'REVENUE')}
            {renderAccountSelect(t('settings.map.cogs'), 'defaultCOGS', 'EXPENSE')}
            {renderAccountSelect(t('settings.map.payroll'), 'defaultPayrollExpense', 'EXPENSE')}
            {renderAccountSelect(t('settings.map.depr'), 'defaultDepreciationExpense', 'EXPENSE')}
            <div className="my-2 border-t border-dashed border-[var(--border-hair)]"></div>
            {renderAccountSelect('Tax Payable (Liability)', 'defaultTaxPayable', 'LIABILITY')}
            {renderAccountSelect(t('settings.map.tax_receivable'), 'defaultTaxReceivable', 'ASSET')}
          </div>
        </div>
        
        <div className="mt-6 flex justify-end">
          <button
            onClick={handleSaveSettings}
            className="px-4 py-2 bg-[color:var(--iris)] text-white rounded-lg font-medium hover:bg-[var(--iris-hover,#4a5ae8)] transition-colors shadow-sm"
          >
            {t('settings.save')}
          </button>
        </div>
      </section>

      {/* Interface Settings */}
      <section className="bg-[var(--bg-surface)] rounded-xl border border-[var(--border-hair)] p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-[var(--text-1)] mb-4 flex items-center">
          <Icon name="settings" className="w-5 h-5 mr-2 text-[var(--iris)]" />
          {t('settings.interface')}
        </h2>
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Language */}
          <div>
            <label className="block text-sm font-medium text-[var(--text-2)] mb-2">
              {t('settings.language')}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { code: Language.RU, label: 'Русский' },
                { code: Language.TK, label: 'Türkmen' },
                { code: Language.EN, label: 'English' }
              ].map((lang) => (
                <button
                  key={lang.code}
                  onClick={() => setLanguage(lang.code)}
                  className={`px-3 py-2 rounded-lg text-sm font-medium border transition-all ${
                    language === lang.code
                      ? 'bg-[var(--iris)] text-white border-[var(--iris)]'
                      : 'bg-transparent text-[var(--text-1)] border-[var(--border-hair)] hover:bg-[var(--bg-sunken)]'
                  }`}
                >
                  {lang.label}
                </button>
              ))}
            </div>
          </div>

          {/* Theme */}
          <div>
            <label className="block text-sm font-medium text-[var(--text-2)] mb-2">
              {t('settings.theme')}
            </label>
            <select
              value={theme}
              onChange={(e) => changeTheme(e.target.value as any)}
              className="w-full bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] focus:ring-2 focus:ring-[var(--iris)] focus:border-transparent outline-none"
            >
              <option value="light">{t('common.light')}</option>
              <option value="dark">{t('common.dark')}</option>
              <option value="auto">{t('common.auto')}</option>
            </select>
          </div>
        </div>
      </section>

      {/* Company Profile */}
      <section className="bg-[var(--bg-surface)] rounded-xl border border-[var(--border-hair)] p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-[var(--text-1)] mb-6 flex items-center">
          <Icon name="building" className="w-5 h-5 mr-2 text-[var(--mint)]" />
          {t('settings.company')}
        </h2>

        {/* General */}
        <div className="mb-6">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-3)] mb-3 pb-1 border-b border-[var(--border-hair)]">
            {t('settings.company.section.general')}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-[var(--text-2)] mb-1">{t('settings.company.name')}</label>
              <input
                type="text"
                value={localSettings.companyName}
                onChange={(e) => setLocalSettings({...localSettings, companyName: e.target.value})}
                placeholder="ООО Моя Компания"
                className="w-full bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] focus:ring-2 focus:ring-[var(--mint)] outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[var(--text-2)] mb-1">{t('settings.company.tax')}</label>
              <input
                type="text"
                value={localSettings.taxId}
                onChange={(e) => setLocalSettings({...localSettings, taxId: e.target.value})}
                placeholder="123456789"
                className="w-full bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] focus:ring-2 focus:ring-[var(--mint)] outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[var(--text-2)] mb-1">{t('settings.company.phone')}</label>
              <input
                type="tel"
                value={localSettings.phone || ''}
                onChange={(e) => setLocalSettings({...localSettings, phone: e.target.value})}
                placeholder="+993 12 45-67-89"
                className="w-full bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] focus:ring-2 focus:ring-[var(--mint)] outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[var(--text-2)] mb-1">{t('settings.company.email')}</label>
              <input
                type="email"
                value={localSettings.email || ''}
                onChange={(e) => setLocalSettings({...localSettings, email: e.target.value})}
                placeholder="info@company.tm"
                className="w-full bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] focus:ring-2 focus:ring-[var(--mint)] outline-none"
              />
            </div>
          </div>
        </div>

        {/* Addresses */}
        <div className="mb-6">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-3)] mb-3 pb-1 border-b border-[var(--border-hair)]">
            {t('settings.company.section.address')}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-[var(--text-2)] mb-1">{t('settings.company.legal_address')}</label>
              <input
                type="text"
                value={localSettings.legalAddress || ''}
                onChange={(e) => setLocalSettings({...localSettings, legalAddress: e.target.value})}
                placeholder="г. Ашхабад, ул. Пушкина, д. 1"
                className="w-full bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] focus:ring-2 focus:ring-[var(--mint)] outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[var(--text-2)] mb-1">{t('settings.company.physical_address')}</label>
              <input
                type="text"
                value={localSettings.physicalAddress || ''}
                onChange={(e) => setLocalSettings({...localSettings, physicalAddress: e.target.value})}
                placeholder="г. Ашхабад, ул. Ленина, д. 5"
                className="w-full bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] focus:ring-2 focus:ring-[var(--mint)] outline-none"
              />
            </div>
          </div>
        </div>

        {/* Bank Details */}
        <div className="mb-6">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--text-3)] mb-3 pb-1 border-b border-[var(--border-hair)]">
            {t('settings.company.section.bank')}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-[var(--text-2)] mb-1">{t('settings.company.bank')}</label>
              <input
                type="text"
                value={localSettings.bankName || ''}
                onChange={(e) => setLocalSettings({...localSettings, bankName: e.target.value})}
                placeholder="TDIB (Türkmenistan)"
                className="w-full bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] focus:ring-2 focus:ring-[var(--mint)] outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[var(--text-2)] mb-1">{t('settings.company.bank_address')}</label>
              <input
                type="text"
                value={localSettings.bankAddress || ''}
                onChange={(e) => setLocalSettings({...localSettings, bankAddress: e.target.value})}
                placeholder="г. Ашхабад, ул. Гоголя, д. 10"
                className="w-full bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] focus:ring-2 focus:ring-[var(--mint)] outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[var(--text-2)] mb-1">{t('settings.company.bank_code')}</label>
              <input
                type="text"
                value={localSettings.bankCode || ''}
                onChange={(e) => setLocalSettings({...localSettings, bankCode: e.target.value})}
                placeholder="220101"
                className="w-full bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] focus:ring-2 focus:ring-[var(--mint)] outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[var(--text-2)] mb-1">{t('settings.company.swift')}</label>
              <input
                type="text"
                value={localSettings.swift || ''}
                onChange={(e) => setLocalSettings({...localSettings, swift: e.target.value.toUpperCase()})}
                placeholder="TDIBTKM2XXX"
                className="w-full bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] font-mono focus:ring-2 focus:ring-[var(--mint)] outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[var(--text-2)] mb-1">{t('settings.company.account')}</label>
              <input
                type="text"
                value={localSettings.accountNumber || ''}
                onChange={(e) => setLocalSettings({...localSettings, accountNumber: e.target.value})}
                placeholder="40702810000000000001"
                className="w-full bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] font-mono focus:ring-2 focus:ring-[var(--mint)] outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-[var(--text-2)] mb-1">{t('settings.company.currency_account')}</label>
              <input
                type="text"
                value={localSettings.currencyAccountNumber || ''}
                onChange={(e) => setLocalSettings({...localSettings, currencyAccountNumber: e.target.value})}
                placeholder="40702840000000000001"
                className="w-full bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] font-mono focus:ring-2 focus:ring-[var(--mint)] outline-none"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-sm font-medium text-[var(--text-2)] mb-1">{t('settings.company.correspondent_account')}</label>
              <input
                type="text"
                value={localSettings.correspondentAccount || ''}
                onChange={(e) => setLocalSettings({...localSettings, correspondentAccount: e.target.value})}
                placeholder="30101810000000000001"
                className="w-full bg-[var(--bg-sunken)] border border-[var(--border-hair)] rounded-lg px-3 py-2 text-[var(--text-1)] font-mono focus:ring-2 focus:ring-[var(--mint)] outline-none"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            onClick={handleSaveSettings}
            className="px-4 py-2 bg-[var(--mint)] text-white rounded-lg font-medium hover:bg-[var(--mint-hover,#1a9e7a)] transition-colors shadow-sm"
          >
            {t('settings.save')}
          </button>
        </div>
      </section>

      <LicenseSettings />

      {/* Backup & Restore */}
      <section className="bg-[var(--bg-surface)] rounded-xl border border-[var(--border-hair)] p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-[var(--text-1)] mb-4 flex items-center">
          <Icon name="cube" className="w-5 h-5 mr-2 text-[var(--amber)]" />
          {t('settings.backup')}
        </h2>
        <p className="text-sm text-[var(--text-2)] mb-4">
          {t('settings.backup.desc')}
        </p>

        <div className="flex flex-col sm:flex-row gap-4">
           <button
             onClick={handleBackupDownload}
             className="px-4 py-2 bg-[var(--iris)] text-white rounded-lg font-medium hover:bg-[var(--iris-hover,#4a5ae8)] transition-colors shadow-sm flex items-center justify-center"
           >
             <Icon name="plus" className="w-4 h-4 mr-2" />
             {t('settings.backup.create')}
           </button>

           <label className="px-4 py-2 bg-[var(--bg-sunken)] text-[var(--text-1)] border border-[var(--border-hair)] rounded-lg font-medium hover:bg-[var(--bg-sunken)] transition-colors cursor-pointer flex items-center justify-center">
             <Icon name="document-text" className="w-4 h-4 mr-2" />
             {t('settings.backup.restore')}
             <input 
               type="file" 
               accept=".json" 
               ref={restoreInputRef}
               className="hidden" 
               onChange={handleBackupRestore} 
             />
           </label>
        </div>
      </section>

      {/* Error Monitoring */}
      <section className="bg-[var(--bg-surface)] rounded-xl border border-[var(--border-hair)] p-6 shadow-sm">
        <ErrorMonitoringSettings />
      </section>

      {/* Initial Excel Import */}
      <section className="bg-[var(--bg-surface)] rounded-xl border border-[var(--border-hair)] p-6 shadow-sm opacity-80">
        <h2 className="text-lg font-semibold text-[var(--text-1)] mb-4 flex items-center">
          <Icon name="document-text" className="w-5 h-5 mr-2 text-[var(--iris)]" />
          {t('common.import_excel')}
        </h2>
        <div className="flex flex-col sm:flex-row items-center gap-4">
          <label className="flex flex-col items-center justify-center w-full h-24 border-2 border-dashed border-[var(--border-hair)] rounded-lg cursor-pointer hover:bg-[var(--bg-sunken)] transition-colors">
            <div className="flex flex-col items-center justify-center pt-5 pb-6">
              <p className="text-sm text-[var(--text-2)]">Click to upload .xlsx</p>
            </div>
            <input type="file" accept=".xlsx, .xls" className="hidden" onChange={handleExcelImport} />
          </label>
        </div>
        {importStatus && (
          <div className="mt-4 p-3 bg-[var(--bg-sunken)] text-sm font-mono text-[var(--text-1)] rounded border border-[var(--border-hair)]">
            {importStatus}
          </div>
        )}
      </section>

      {/* Danger Zone */}
      <section className="bg-[color:var(--coral)]/10 rounded-xl border border-[color:var(--coral)]/35 dark:border-[color:var(--coral)]/30 p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-[var(--coral)] mb-2 flex items-center">
          <Icon name="trash" className="w-5 h-5 mr-2" />
          {t('settings.data')}
        </h2>
        <p className="text-sm text-[var(--coral)] mb-4">
          {t('settings.reset.desc')}
        </p>
        <button
          onClick={handleResetData}
          className="px-4 py-2 bg-[var(--bg-surface)] border border-[color:var(--coral)]/40 dark:border-[color:var(--coral)]/40 text-[var(--coral)] rounded-lg font-medium hover:bg-[color:var(--coral)]/10 dark:hover:bg-[color:var(--coral)]/30 transition-colors text-sm"
        >
          {t('settings.reset.btn')}
        </button>
      </section>

      <Dialog
        open={confirmDialog.open}
        onOpenChange={(open) => setConfirmDialog(prev => ({ ...prev, open }))}
        title={confirmDialog.title}
        description={confirmDialog.message}
      >
        <div className="flex justify-end gap-3">
          <Button variant="ghost" onClick={() => setConfirmDialog(prev => ({ ...prev, open: false }))}>
            {t('common.cancel')}
          </Button>
          <Button variant={confirmDialog.variant} onClick={handleConfirm}>
            {confirmDialog.confirmLabel}
          </Button>
        </div>
      </Dialog>
    </div>
  );
};