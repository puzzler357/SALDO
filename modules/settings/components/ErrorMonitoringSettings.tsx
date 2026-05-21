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
      case 'error': return 'text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20';
      case 'warning': return 'text-yellow-600 dark:text-yellow-400 bg-yellow-50 dark:bg-yellow-900/20';
      case 'info': return 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/20';
      default: return 'text-gray-600 dark:text-gray-400 bg-gray-50 dark:bg-gray-900/20';
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
          Error Monitoring
        </h3>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          Track and monitor application errors for debugging and quality assurance.
        </p>
      </div>

      {/* Statistics Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-gray-800 rounded-lg p-4 border border-gray-200 dark:border-gray-700">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-600 dark:text-gray-400">Total Errors</p>
              <p className="text-2xl font-bold text-gray-900 dark:text-white mt-1">
                {stats.totalErrors}
              </p>
            </div>
            <div className="w-10 h-10 bg-red-100 dark:bg-red-900/30 rounded-full flex items-center justify-center">
              <Icon name="warning" className="w-5 h-5 text-red-600 dark:text-red-400" />
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-gray-800 rounded-lg p-4 border border-gray-200 dark:border-gray-700">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-600 dark:text-gray-400">Affected Modules</p>
              <p className="text-2xl font-bold text-gray-900 dark:text-white mt-1">
                {Object.keys(stats.errorsByModule).length}
              </p>
            </div>
            <div className="w-10 h-10 bg-blue-100 dark:bg-blue-900/30 rounded-full flex items-center justify-center">
              <Icon name="layers" className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-gray-800 rounded-lg p-4 border border-gray-200 dark:border-gray-700">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-600 dark:text-gray-400">Error Types</p>
              <p className="text-2xl font-bold text-gray-900 dark:text-white mt-1">
                {Object.keys(stats.errorsByType).length}
              </p>
            </div>
            <div className="w-10 h-10 bg-purple-100 dark:bg-purple-900/30 rounded-full flex items-center justify-center">
              <Icon name="code" className="w-5 h-5 text-purple-600 dark:text-purple-400" />
            </div>
          </div>
        </div>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap gap-3">
        <button
          onClick={refreshStats}
          className="px-4 py-2 bg-primary-500 text-white rounded-lg hover:bg-primary-600 transition-colors flex items-center gap-2"
        >
          <Icon name="refresh" className="w-4 h-4" />
          Refresh
        </button>

        <button
          onClick={downloadErrorLogs}
          className="px-4 py-2 bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors flex items-center gap-2"
          disabled={stats.totalErrors === 0}
        >
          <Icon name="download" className="w-4 h-4" />
          Export Logs
        </button>

        <button
          onClick={handleClearErrors}
          className="px-4 py-2 bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 rounded-lg hover:bg-red-100 dark:hover:bg-red-900/30 transition-colors flex items-center gap-2"
          disabled={stats.totalErrors === 0}
        >
          <Icon name="trash" className="w-4 h-4" />
          Clear All
        </button>
      </div>

      {/* Errors by Module */}
      {Object.keys(stats.errorsByModule).length > 0 && (
        <div className="bg-white dark:bg-gray-800 rounded-lg p-4 border border-gray-200 dark:border-gray-700">
          <h4 className="font-semibold text-gray-900 dark:text-white mb-3">Errors by Module</h4>
          <div className="space-y-2">
            {Object.entries(stats.errorsByModule)
              .sort(([, a], [, b]) => (b as number) - (a as number))
              .map(([module, count]) => (
                <div key={module} className="flex items-center justify-between">
                  <span className="text-sm text-gray-700 dark:text-gray-300">{module}</span>
                  <span className="px-2 py-1 bg-gray-100 dark:bg-gray-700 rounded text-xs font-medium text-gray-700 dark:text-gray-300">
                    {count}
                  </span>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Recent Errors */}
      {stats.recentErrors.length > 0 && (
        <div className="bg-white dark:bg-gray-800 rounded-lg p-4 border border-gray-200 dark:border-gray-700">
          <div className="flex items-center justify-between mb-3">
            <h4 className="font-semibold text-gray-900 dark:text-white">Recent Errors</h4>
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
                className="border-l-4 border-red-500 bg-gray-50 dark:bg-gray-900/50 p-3 rounded cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-900 transition-colors"
                onClick={() => setSelectedError(error)}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${getSeverityColor(error.severity)}`}>
                        {error.severity}
                      </span>
                      <span className="text-xs text-gray-500 dark:text-gray-400">
                        {error.module}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
                      {error.message}
                    </p>
                    <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                      {formatDate(error.timestamp)}
                    </p>
                  </div>
                  <Icon name="chevronRight" className="w-4 h-4 text-gray-400 flex-shrink-0" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Error Details Modal */}
      {selectedError && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl max-w-3xl w-full max-h-[90vh] overflow-auto">
            <div className="p-6">
              <div className="flex items-start justify-between mb-4">
                <h3 className="text-xl font-bold text-gray-900 dark:text-white">
                  Error Details
                </h3>
                <button
                  onClick={() => setSelectedError(null)}
                  className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
                >
                  <Icon name="close" className="w-6 h-6" />
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Message</label>
                  <p className="mt-1 text-gray-900 dark:text-white">{selectedError.message}</p>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Severity</label>
                    <p className="mt-1">
                      <span className={`px-2 py-1 rounded text-xs font-medium ${getSeverityColor(selectedError.severity)}`}>
                        {selectedError.severity}
                      </span>
                    </p>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Module</label>
                    <p className="mt-1 text-gray-900 dark:text-white">{selectedError.module}</p>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Timestamp</label>
                    <p className="mt-1 text-gray-900 dark:text-white">{formatDate(selectedError.timestamp)}</p>
                  </div>
                  <div>
                    <label className="text-sm font-medium text-gray-700 dark:text-gray-300">URL</label>
                    <p className="mt-1 text-gray-900 dark:text-white truncate">{selectedError.url}</p>
                  </div>
                </div>

                {selectedError.stack && (
                  <div>
                    <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Stack Trace</label>
                    <pre className="mt-1 p-4 bg-gray-100 dark:bg-gray-900 rounded text-xs font-mono text-gray-900 dark:text-white overflow-auto max-h-64">
                      {selectedError.stack}
                    </pre>
                  </div>
                )}

                {selectedError.componentStack && (
                  <div>
                    <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Component Stack</label>
                    <pre className="mt-1 p-4 bg-gray-100 dark:bg-gray-900 rounded text-xs font-mono text-gray-900 dark:text-white overflow-auto max-h-64">
                      {selectedError.componentStack}
                    </pre>
                  </div>
                )}

                {selectedError.context && (
                  <div>
                    <label className="text-sm font-medium text-gray-700 dark:text-gray-300">Additional Context</label>
                    <pre className="mt-1 p-4 bg-gray-100 dark:bg-gray-900 rounded text-xs font-mono text-gray-900 dark:text-white overflow-auto max-h-64">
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
        <div className="bg-green-50 dark:bg-green-900/20 rounded-lg p-8 text-center border border-green-200 dark:border-green-800">
          <div className="w-16 h-16 bg-green-100 dark:bg-green-900/30 rounded-full flex items-center justify-center mx-auto mb-4">
            <Icon name="check" className="w-8 h-8 text-green-600 dark:text-green-400" />
          </div>
          <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-2">
            No Errors Logged
          </h3>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Your application is running smoothly with no errors detected.
          </p>
        </div>
      )}
    </div>
  );
};
