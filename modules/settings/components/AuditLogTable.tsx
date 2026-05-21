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
      case 'CREATE_TRANSACTION': return 'text-green-600 bg-green-100 dark:bg-green-900/30 dark:text-green-400';
      case 'VOID_TRANSACTION': return 'text-red-600 bg-red-100 dark:bg-red-900/30 dark:text-red-400';
      case 'RESET_DATA': return 'text-red-800 bg-red-200 dark:bg-red-800 dark:text-white font-bold';
      case 'IMPORT_DATA': return 'text-blue-600 bg-blue-100 dark:bg-blue-900/30 dark:text-blue-400';
      case 'UPDATE_SETTINGS': return 'text-orange-600 bg-orange-100 dark:bg-orange-900/30 dark:text-orange-400';
      case 'BACKUP_RESTORE': return 'text-purple-600 bg-purple-100 dark:bg-purple-900/30 dark:text-purple-400';
      default: return 'text-gray-600 bg-gray-100 dark:bg-gray-800 dark:text-gray-400';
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
          <tr className="bg-gray-50 dark:bg-gray-800/50 text-xs uppercase text-light-textSec dark:text-dark-textSec border-b border-light-border dark:border-dark-border">
            <th className="py-3 px-4 w-40">{t('audit.time')}</th>
            <th className="py-3 px-4 w-32">{t('audit.user')}</th>
            <th className="py-3 px-4 w-48">{t('audit.action')}</th>
            <th className="py-3 px-4">{t('audit.details')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-light-border dark:divide-dark-border text-sm">
          {logs.length === 0 ? (
            <tr>
              <td colSpan={4} className="py-8 text-center text-gray-500">{t('audit.empty')}</td>
            </tr>
          ) : (
            logs.map((entry) => (
              <tr key={entry.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/30">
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