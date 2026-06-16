import React, { useState } from 'react';
import { Icon } from '../../../components/Icons';
import { getErrorStats, getStoredErrors, clearStoredErrors, downloadErrorLogs, ErrorLog } from '../../../utils/errorMonitoring';
import { useLanguage } from '../../../context/LanguageContext';

export const ErrorMonitoringSettings: React.FC = () => {
  const { t } = useLanguage();
  const [stats, setStats] = useState(getErrorStats());
  const [showDetails, setShowDetails] = useState(false);
  const [selectedError, setSelectedError] = useState<ErrorLog | null>(null);

  const refreshStats = () => {
    setStats(getErrorStats());
  };

  const handleClearErrors = () => {
    if (window.confirm(t('settings.errors.confirm_clear'))) {
      clearStoredErrors();
      refreshStats();
      setSelectedError(null);
    }
  };

  const formatDate = (isoString: string) => {
    const date = new Date(isoString);
    return date.toLocaleString();
  };

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case 'error': return 'text-[var(--coral)] bg-[color:var(--coral)]/12';
      case 'warning': return 'text-[var(--amber)] bg-[color:var(--amber)]/12';
      case 'info': return 'text-[var(--iris)] bg-[color:var(--iris)]/12';
      default: return 'text-[var(--text-2)] bg-[var(--bg-sunken)]/70';
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-[var(--text-1)] mb-2">
          {t('settings.errors.title')}
        </h3>
        <p className="text-sm text-[var(--text-2)]">
          {t('settings.errors.subtitle')}
        </p>
      </div>

      {/* Statistics Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-[var(--bg-surface)] rounded-lg p-4 border border-[var(--border-hair)]">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-[var(--text-2)]">{t('settings.errors.total')}</p>
              <p className="text-2xl font-bold text-[var(--text-1)] mt-1">
                {stats.totalErrors}
              </p>
            </div>
            <div className="w-10 h-10 bg-[color:var(--coral)]/15 rounded-full flex items-center justify-center">
              <Icon name="warning" className="w-5 h-5 text-[var(--coral)]" />
            </div>
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] rounded-lg p-4 border border-[var(--border-hair)]">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-[var(--text-2)]">{t('settings.errors.modules')}</p>
              <p className="text-2xl font-bold text-[var(--text-1)] mt-1">
                {Object.keys(stats.errorsByModule).length}
              </p>
            </div>
            <div className="w-10 h-10 bg-[color:var(--iris)]/15 rounded-full flex items-center justify-center">
              <Icon name="layers" className="w-5 h-5 text-[var(--iris)]" />
            </div>
          </div>
        </div>

        <div className="bg-[var(--bg-surface)] rounded-lg p-4 border border-[var(--border-hair)]">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-[var(--text-2)]">{t('settings.errors.types')}</p>
              <p className="text-2xl font-bold text-[var(--text-1)] mt-1">
                {Object.keys(stats.errorsByType).length}
              </p>
            </div>
            <div className="w-10 h-10 bg-[color:var(--iris)]/15 rounded-full flex items-center justify-center">
              <Icon name="code" className="w-5 h-5 text-[var(--iris)]" />
            </div>
          </div>
        </div>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap gap-3">
        <button
          onClick={refreshStats}
          className="px-4 py-2 bg-[var(--iris)] text-white rounded-lg hover:bg-[var(--iris-hover,#4a5ae8)] transition-colors flex items-center gap-2"
        >
          <Icon name="refresh" className="w-4 h-4" />
          {t('settings.errors.refresh')}
        </button>

        <button
          onClick={downloadErrorLogs}
          className="px-4 py-2 bg-[var(--bg-sunken)] text-[var(--text-2)] rounded-lg hover:bg-[var(--border-hair)] dark:hover:bg-dark-border transition-colors flex items-center gap-2"
          disabled={stats.totalErrors === 0}
        >
          <Icon name="download" className="w-4 h-4" />
          {t('settings.errors.export')}
        </button>

        <button
          onClick={handleClearErrors}
          className="px-4 py-2 bg-[color:var(--coral)]/12 text-[var(--coral)] rounded-lg hover:bg-[color:var(--coral)]/20 dark:hover:bg-[color:var(--coral)]/30 transition-colors flex items-center gap-2"
          disabled={stats.totalErrors === 0}
        >
          <Icon name="trash" className="w-4 h-4" />
          {t('settings.errors.clear')}
        </button>
      </div>

      {/* Errors by Module */}
      {Object.keys(stats.errorsByModule).length > 0 && (
        <div className="bg-[var(--bg-surface)] rounded-lg p-4 border border-[var(--border-hair)]">
          <h4 className="font-semibold text-[var(--text-1)] mb-3">{t('settings.errors.by_module')}</h4>
          <div className="space-y-2">
            {Object.entries(stats.errorsByModule)
              .sort(([, a], [, b]) => (b as number) - (a as number))
              .map(([module, count]) => (
                <div key={module} className="flex items-center justify-between">
                  <span className="text-sm text-[var(--text-2)]">{module}</span>
                  <span className="px-2 py-1 bg-[var(--bg-sunken)] rounded text-xs font-medium text-[var(--text-2)]">
                    {count}
                  </span>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Recent Errors */}
      {stats.recentErrors.length > 0 && (
        <div className="bg-[var(--bg-surface)] rounded-lg p-4 border border-[var(--border-hair)]">
          <div className="flex items-center justify-between mb-3">
            <h4 className="font-semibold text-[var(--text-1)]">{t('settings.errors.recent')}</h4>
            <button
              onClick={() => setShowDetails(!showDetails)}
              className="text-sm text-[var(--iris)] hover:underline"
            >
              {showDetails ? t('settings.errors.hide_details') : t('settings.errors.show_details')}
            </button>
          </div>

          <div className="space-y-2">
            {stats.recentErrors.map((error) => (
              <div
                key={error.id}
                className="border-l-4 border-[color:var(--coral)] bg-[var(--bg-sunken)]/70 p-3 rounded cursor-pointer hover:bg-[var(--border-hair)]  transition-colors"
                onClick={() => setSelectedError(error)}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${getSeverityColor(error.severity)}`}>
                        {error.severity}
                      </span>
                      <span className="text-xs text-[var(--text-2)]">
                        {error.module}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-[var(--text-1)] truncate">
                      {error.message}
                    </p>
                    <p className="text-xs text-[var(--text-2)] mt-1">
                      {formatDate(error.timestamp)}
                    </p>
                  </div>
                  <Icon name="chevronRight" className="w-4 h-4 text-[var(--text-2)] flex-shrink-0" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Error Details Modal */}
      {selectedError && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-[var(--bg-surface)] rounded-lg shadow-xl max-w-3xl w-full max-h-[90vh] overflow-auto border border-[var(--border-hair)]">
            <div className="p-6">
              <div className="flex items-start justify-between mb-4">
                <h3 className="text-xl font-bold text-[var(--text-1)]">
                  {t('settings.errors.details_title')}
                </h3>
                <button
                  onClick={() => setSelectedError(null)}
                  className="text-[var(--text-2)] hover:text-[var(--text-1)] transition-colors"
                >
                  <Icon name="close" className="w-6 h-6" />
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="text-sm font-medium text-[var(--text-2)]">{t('settings.errors.message')}</label>
                  <p className="mt-1 text-[var(--text-1)]">{selectedError.message}</p>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-sm font-medium text-[var(--text-2)]">{t('settings.errors.severity')}</label>
                    <p className="mt-1">
                      <span className={`px-2 py-1 rounded text-xs font-medium ${getSeverityColor(selectedError.severity)}`}>
                        {selectedError.severity}
                      </span>
                    </p>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-[var(--text-2)]">{t('settings.errors.module')}</label>
                    <p className="mt-1 text-[var(--text-1)]">{selectedError.module}</p>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-[var(--text-2)]">{t('settings.errors.timestamp')}</label>
                    <p className="mt-1 text-[var(--text-1)]">{formatDate(selectedError.timestamp)}</p>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-[var(--text-2)]">{t('settings.errors.url')}</label>
                    <p className="mt-1 text-[var(--text-1)] truncate">{selectedError.url}</p>
                  </div>
                </div>

                {selectedError.stack && (
                  <div>
                    <label className="text-sm font-medium text-[var(--text-2)]">{t('settings.errors.stack')}</label>
                    <pre className="mt-1 p-4 bg-[var(--bg-sunken)] rounded text-xs font-mono text-[var(--text-1)] overflow-auto max-h-64 border border-[var(--border-hair)]">
                      {selectedError.stack}
                    </pre>
                  </div>
                )}

                {selectedError.componentStack && (
                  <div>
                    <label className="text-sm font-medium text-[var(--text-2)]">{t('settings.errors.component_stack')}</label>
                    <pre className="mt-1 p-4 bg-[var(--bg-sunken)] rounded text-xs font-mono text-[var(--text-1)] overflow-auto max-h-64 border border-[var(--border-hair)]">
                      {selectedError.componentStack}
                    </pre>
                  </div>
                )}

                {selectedError.context && (
                  <div>
                    <label className="text-sm font-medium text-[var(--text-2)]">{t('settings.errors.context')}</label>
                    <pre className="mt-1 p-4 bg-[var(--bg-sunken)] rounded text-xs font-mono text-[var(--text-1)] overflow-auto max-h-64 border border-[var(--border-hair)]">
                      {JSON.stringify(selectedError.context, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Empty State */}
      {stats.totalErrors === 0 && (
        <div className="bg-[color:var(--mint)]/12 rounded-lg p-8 text-center border border-[color:var(--mint)]/35 dark:border-[color:var(--mint)]/35">
          <div className="w-16 h-16 bg-[color:var(--mint)]/15 rounded-full flex items-center justify-center mx-auto mb-4">
            <Icon name="check" className="w-8 h-8 text-[var(--mint)]" />
          </div>
          <h3 className="text-lg font-semibold text-[var(--text-1)] mb-2">
            {t('settings.errors.no_errors')}
          </h3>
          <p className="text-sm text-[var(--text-2)]">
            {t('settings.errors.no_errors_desc')}
          </p>
        </div>
      )}
    </div>
  );
};
