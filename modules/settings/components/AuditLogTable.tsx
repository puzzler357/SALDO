import React, { useMemo } from 'react';
import { AuditLogEntry, AuditAction } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';

interface AuditLogTableProps {
  logs: AuditLogEntry[];
}

export const AuditLogTable: React.FC<AuditLogTableProps> = ({ logs }) => {
  const { t } = useLanguage();
  
  const getActionColor = (action: AuditAction) => {
    switch (action) {
      case 'CREATE_TRANSACTION': return 'text-[var(--mint)] bg-[color:var(--mint)]/15';
      case 'VOID_TRANSACTION':
      case 'DELETE_INVOICE':
      case 'DELETE_BILL':
      case 'DELETE_INVENTORY_ITEM':
        return 'text-[var(--coral)] bg-[color:var(--coral)]/15';
      case 'RESET_DATA': return 'text-[var(--coral)] bg-[color:var(--coral)]/25 font-bold';
      case 'IMPORT_DATA': return 'text-[var(--iris)] bg-[color:var(--iris)]/15';
      case 'UPDATE_SETTINGS': return 'text-[var(--amber)] bg-[color:var(--amber)]/15';
      case 'BACKUP_RESTORE': return 'text-[var(--iris)] bg-[color:var(--iris)]/15';
      default: return 'text-[var(--text-2)] bg-[var(--bg-sunken)] ';
    }
  };

  const getActionLabel = (action: AuditAction) => {
    // Dynamically fetch translation or fallback
    return t(`audit.act.${action}`) || action.replace(/_/g, ' ');
  };

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="bg-[var(--bg-sunken)]/50 text-xs uppercase text-[var(--text-2)] border-b border-[var(--border-hair)]">
            <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] w-40">{t('audit.time')}</th>
            <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] w-32">{t('audit.user')}</th>
            <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)] w-48">{t('audit.action')}</th>
            <th className="py-3 px-4 text-xs font-semibold uppercase tracking-wide text-[var(--text-3)]">{t('audit.details')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border-hair)] text-sm">
          {logs.length === 0 ? (
            <tr>
              <td colSpan={4} className="py-8 text-center text-[var(--text-2)]">{t('audit.empty')}</td>
            </tr>
          ) : (
            logs.map((entry) => (
              <tr key={entry.id} className="hover:bg-[var(--bg-sunken)]/30 transition-colors">
                <td className="py-2 px-4 text-[var(--text-2)] whitespace-nowrap">
                  {new Date(entry.timestamp).toLocaleString()}
                </td>
                <td className="py-2 px-4 font-medium text-[var(--text-1)]">
                  {entry.user}
                </td>
                <td className="py-2 px-4">
                  <span className={`inline-flex px-2 py-1 rounded text-xs font-semibold ${getActionColor(entry.action)}`}>
                    {getActionLabel(entry.action)}
                  </span>
                </td>
                <td className="py-2 px-4 text-[var(--text-1)] break-words max-w-md">
                  {entry.details}
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
};