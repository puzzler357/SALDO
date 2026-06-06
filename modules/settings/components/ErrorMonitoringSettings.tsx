import React, { useState } from 'react';
import { Icon } from '../../../components/Icons';
import { getErrorStats, getStoredErrors, clearStoredErrors, downloadErrorLogs, ErrorLog } from '../../../utils/errorMonitoring';

export const ErrorMonitoringSettings: React.FC = () => {
  const [stats, setStats] = useState(getErrorStats());
  const [showDetails, setShowDetails] = useState(false);
  const [selectedError, setSelectedError] = useState<ErrorLog | null>(null);

  const refreshStats = () => {
    setStats(getErrorStats());
  };

  const handleClearErrors = () => {
    if (window.confirm('Are you sure you want to clear all error logs?')) {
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
      case 'error': return 'text-[var(--coral)] dark:text-[var(--coral)] bg-[color:var(--coral)]/12 dark:bg-[color:var(--coral)]/20';
      case 'warning': return 'text-[var(--amber)] dark:text-[var(--amber)] bg-[color:var(--amber)]/12 dark:bg-[color:var(--amber)]/20';
      case 'info': return 'text-[var(--iris)] dark:text-[var(--iris)] bg-[color:var(--iris)]/12 dark:bg-[color:var(--iris)]/20';
      default: return 'text-light-textSec dark:text-dark-textSec bg-light-bg dark:bg-dark-bg/70';
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-light-text dark:text-dark-text mb-2">
          Error Monitoring
        </h3>
        <p className="text-sm text-light-textSec dark:text-dark-textSec">
          Track and monitor application errors for debugging and quality assurance.
        </p>
      </div>

      {/* Statistics Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-light-card dark:bg-dark-card rounded-lg p-4 border border-light-border dark:border-dark-border">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-light-textSec dark:text-dark-textSec">Total Errors</p>
              <p className="text-2xl font-bold text-light-text dark:text-dark-text mt-1">
                {stats.totalErrors}
              </p>
            </div>
            <div className="w-10 h-10 bg-[color:var(--coral)]/15 dark:bg-[color:var(--coral)]/30 rounded-full flex items-center justify-center">
              <Icon name="warning" className="w-5 h-5 text-[var(--coral)] dark:text-[var(--coral)]" />
            </div>
          </div>
        </div>

        <div className="bg-light-card dark:bg-dark-card rounded-lg p-4 border border-light-border dark:border-dark-border">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-light-textSec dark:text-dark-textSec">Affected Modules</p>
              <p className="text-2xl font-bold text-light-text dark:text-dark-text mt-1">
                {Object.keys(stats.errorsByModule).length}
              </p>
            </div>
            <div className="w-10 h-10 bg-[color:var(--iris)]/15 dark:bg-[color:var(--iris)]/30 rounded-full flex items-center justify-center">
              <Icon name="layers" className="w-5 h-5 text-[var(--iris)] dark:text-[var(--iris)]" />
            </div>
          </div>
        </div>

        <div className="bg-light-card dark:bg-dark-card rounded-lg p-4 border border-light-border dark:border-dark-border">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-light-textSec dark:text-dark-textSec">Error Types</p>
              <p className="text-2xl font-bold text-light-text dark:text-dark-text mt-1">
                {Object.keys(stats.errorsByType).length}
              </p>
            </div>
            <div className="w-10 h-10 bg-[color:var(--iris)]/15 dark:bg-[color:var(--iris)]/25 rounded-full flex items-center justify-center">
              <Icon name="code" className="w-5 h-5 text-[var(--iris)] dark:text-[var(--iris)]" />
            </div>
          </div>
        </div>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap gap-3">
        <button
          onClick={refreshStats}
          className="px-4 py-2 bg-primary text-white rounded-lg hover:bg-[color:var(--iris)]/85 transition-colors flex items-center gap-2"
        >
          <Icon name="refresh" className="w-4 h-4" />
          Refresh
        </button>

        <button
          onClick={downloadErrorLogs}
          className="px-4 py-2 bg-light-bg dark:bg-dark-bg text-light-textSec dark:text-dark-textSec rounded-lg hover:bg-light-border dark:hover:bg-dark-border transition-colors flex items-center gap-2"
          disabled={stats.totalErrors === 0}
        >
          <Icon name="download" className="w-4 h-4" />
          Export Logs
        </button>

        <button
          onClick={handleClearErrors}
          className="px-4 py-2 bg-[color:var(--coral)]/12 dark:bg-[color:var(--coral)]/20 text-[var(--coral)] dark:text-[var(--coral)] rounded-lg hover:bg-[color:var(--coral)]/20 dark:hover:bg-[color:var(--coral)]/30 transition-colors flex items-center gap-2"
          disabled={stats.totalErrors === 0}
        >
          <Icon name="trash" className="w-4 h-4" />
          Clear All
        </button>
      </div>

      {/* Errors by Module */}
      {Object.keys(stats.errorsByModule).length > 0 && (
        <div className="bg-light-card dark:bg-dark-card rounded-lg p-4 border border-light-border dark:border-dark-border">
          <h4 className="font-semibold text-light-text dark:text-dark-text mb-3">Errors by Module</h4>
          <div className="space-y-2">
            {Object.entries(stats.errorsByModule)
              .sort(([, a], [, b]) => (b as number) - (a as number))
              .map(([module, count]) => (
                <div key={module} className="flex items-center justify-between">
                  <span className="text-sm text-light-textSec dark:text-dark-textSec">{module}</span>
                  <span className="px-2 py-1 bg-light-bg dark:bg-dark-bg rounded text-xs font-medium text-light-textSec dark:text-dark-textSec">
                    {count}
                  </span>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Recent Errors */}
      {stats.recentErrors.length > 0 && (
        <div className="bg-light-card dark:bg-dark-card rounded-lg p-4 border border-light-border dark:border-dark-border">
          <div className="flex items-center justify-between mb-3">
            <h4 className="font-semibold text-light-text dark:text-dark-text">Recent Errors</h4>
            <button
              onClick={() => setShowDetails(!showDetails)}
              className="text-sm text-primary hover:underline"
            >
              {showDetails ? 'Hide Details' : 'Show Details'}
            </button>
          </div>

          <div className="space-y-2">
            {stats.recentErrors.map((error) => (
              <div
                key={error.id}
                className="border-l-4 border-[color:var(--coral)] bg-light-bg dark:bg-dark-bg/70 p-3 rounded cursor-pointer hover:bg-light-border dark:hover:bg-dark-bg transition-colors"
                onClick={() => setSelectedError(error)}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${getSeverityColor(error.severity)}`}>
                        {error.severity}
                      </span>
                      <span className="text-xs text-light-textSec dark:text-dark-textSec">
                        {error.module}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-light-text dark:text-dark-text truncate">
                      {error.message}
                    </p>
                    <p className="text-xs text-light-textSec dark:text-dark-textSec mt-1">
                      {formatDate(error.timestamp)}
                    </p>
                  </div>
                  <Icon name="chevronRight" className="w-4 h-4 text-light-textSec dark:text-dark-textSec flex-shrink-0" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Error Details Modal */}
      {selectedError && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-light-card dark:bg-dark-card rounded-lg shadow-xl max-w-3xl w-full max-h-[90vh] overflow-auto border border-light-border dark:border-dark-border">
            <div className="p-6">
              <div className="flex items-start justify-between mb-4">
                <h3 className="text-xl font-bold text-light-text dark:text-dark-text">
                  Error Details
                </h3>
                <button
                  onClick={() => setSelectedError(null)}
                  className="text-light-textSec dark:text-dark-textSec hover:text-light-text dark:hover:text-dark-text transition-colors"
                >
                  <Icon name="close" className="w-6 h-6" />
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="text-sm font-medium text-light-textSec dark:text-dark-textSec">Message</label>
                  <p className="mt-1 text-light-text dark:text-dark-text">{selectedError.message}</p>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-sm font-medium text-light-textSec dark:text-dark-textSec">Severity</label>
                    <p className="mt-1">
                      <span className={`px-2 py-1 rounded text-xs font-medium ${getSeverityColor(selectedError.severity)}`}>
                        {selectedError.severity}
                      </span>
                    </p>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-light-textSec dark:text-dark-textSec">Module</label>
                    <p className="mt-1 text-light-text dark:text-dark-text">{selectedError.module}</p>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-light-textSec dark:text-dark-textSec">Timestamp</label>
                    <p className="mt-1 text-light-text dark:text-dark-text">{formatDate(selectedError.timestamp)}</p>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-light-textSec dark:text-dark-textSec">URL</label>
                    <p className="mt-1 text-light-text dark:text-dark-text truncate">{selectedError.url}</p>
                  </div>
                </div>

                {selectedError.stack && (
                  <div>
                    <label className="text-sm font-medium text-light-textSec dark:text-dark-textSec">Stack Trace</label>
                    <pre className="mt-1 p-4 bg-light-bg dark:bg-dark-bg rounded text-xs font-mono text-light-text dark:text-dark-text overflow-auto max-h-64 border border-light-border dark:border-dark-border">
                      {selectedError.stack}
                    </pre>
                  </div>
                )}

                {selectedError.componentStack && (
                  <div>
                    <label className="text-sm font-medium text-light-textSec dark:text-dark-textSec">Component Stack</label>
                    <pre className="mt-1 p-4 bg-light-bg dark:bg-dark-bg rounded text-xs font-mono text-light-text dark:text-dark-text overflow-auto max-h-64 border border-light-border dark:border-dark-border">
                      {selectedError.componentStack}
                    </pre>
                  </div>
                )}

                {selectedError.context && (
                  <div>
                    <label className="text-sm font-medium text-light-textSec dark:text-dark-textSec">Additional Context</label>
                    <pre className="mt-1 p-4 bg-light-bg dark:bg-dark-bg rounded text-xs font-mono text-light-text dark:text-dark-text overflow-auto max-h-64 border border-light-border dark:border-dark-border">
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
        <div className="bg-[color:var(--mint)]/12 dark:bg-[color:var(--mint)]/20 rounded-lg p-8 text-center border border-[color:var(--mint)]/35 dark:border-[color:var(--mint)]/35">
          <div className="w-16 h-16 bg-[color:var(--mint)]/15 dark:bg-[color:var(--mint)]/30 rounded-full flex items-center justify-center mx-auto mb-4">
            <Icon name="check" className="w-8 h-8 text-[var(--mint)] dark:text-[var(--mint)]" />
          </div>
          <h3 className="text-lg font-semibold text-light-text dark:text-dark-text mb-2">
            No Errors Logged
          </h3>
          <p className="text-sm text-light-textSec dark:text-dark-textSec">
            Your application is running smoothly with no errors detected.
          </p>
        </div>
      )}
    </div>
  );
};
