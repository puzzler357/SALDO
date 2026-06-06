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
      case 'CREATE_TRANSACTION': return 'text-[var(--mint)] bg-[color:var(--mint)]/15 dark:bg-[color:var(--mint)]/30 dark:text-[var(--mint)]';
      case 'VOID_TRANSACTION': return 'text-[var(--coral)] bg-[color:var(--coral)]/15 dark:bg-[color:var(--coral)]/30 dark:text-[var(--coral)]';
      case 'RESET_DATA': return 'text-[var(--coral)] bg-[color:var(--coral)]/25 dark:bg-[color:var(--coral)]/45 dark:text-white font-bold';
      case 'IMPORT_DATA': return 'text-[var(--iris)] bg-[color:var(--iris)]/15 dark:bg-[color:var(--iris)]/30 dark:text-[var(--iris)]';
      case 'UPDATE_SETTINGS': return 'text-[var(--amber)] bg-[color:var(--amber)]/15 dark:bg-[color:var(--amber)]/30 dark:text-[var(--amber)]';
      case 'BACKUP_RESTORE': return 'text-[var(--iris)] bg-[color:var(--iris)]/15 dark:bg-[color:var(--iris)]/25 dark:text-[var(--iris)]';
      default: return 'text-light-textSec bg-light-bg dark:bg-dark-bg dark:text-dark-textSec';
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
          <tr className="bg-light-bg dark:bg-dark-bg/50 text-xs uppercase text-light-textSec dark:text-dark-textSec border-b border-light-border dark:border-dark-border">
            <th className="py-3 px-4 w-40">{t('audit.time')}</th>
            <th className="py-3 px-4 w-32">{t('audit.user')}</th>
            <th className="py-3 px-4 w-48">{t('audit.action')}</th>
            <th className="py-3 px-4">{t('audit.details')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-light-border dark:divide-dark-border text-sm">
          {logs.length === 0 ? (
            <tr>
              <td colSpan={4} className="py-8 text-center text-light-textSec dark:text-dark-textSec">{t('audit.empty')}</td>
            </tr>
          ) : (
            logs.map((entry) => (
              <tr key={entry.id} className="hover:bg-light-bg dark:hover:bg-dark-bg/30 transition-colors">
                <td className="py-2 px-4 text-light-textSec dark:text-dark-textSec whitespace-nowrap">
                  {new Date(entry.timestamp).toLocaleString()}
                </td>
                <td className="py-2 px-4 font-medium text-light-text dark:text-dark-text">
                  {entry.user}
                </td>
                <td className="py-2 px-4">
                  <span className={`inline-flex px-2 py-1 rounded text-xs font-semibold ${getActionColor(entry.action)}`}>
                    {getActionLabel(entry.action)}
                  </span>
                </td>
                <td className="py-2 px-4 text-light-text dark:text-dark-text break-words max-w-md">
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